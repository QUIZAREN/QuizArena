"""Stateless Supabase Auth & PostgREST RPC client.

Forwards the authenticated student's Bearer access token alongside the public
anon/publishable API key so PostgreSQL executes every query and RPC with
``auth.uid()`` bound to the student and all RLS policies intact.

Never reads or requires ``SUPABASE_SERVICE_ROLE_KEY``.
"""

from __future__ import annotations

from typing import Any

import requests
from django.conf import settings

from quizzes.exceptions import (
    ConflictError,
    ExternalServiceError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationDomainError,
)


def _get_supabase_config() -> tuple[str, str, int]:
    url = (getattr(settings, "SUPABASE_URL", "") or "").rstrip("/")
    anon_key = getattr(settings, "SUPABASE_ANON_KEY", "") or ""
    timeout = int(getattr(settings, "SUPABASE_REQUEST_TIMEOUT", 10))
    if not url or not anon_key or "YOUR_PROJECT_REF" in url or "YOUR_SUPABASE_ANON_KEY" in anon_key:
        raise ExternalServiceError(
            "Supabase n’est pas configuré côté serveur. Renseignez SUPABASE_URL et SUPABASE_ANON_KEY.",
            code="supabase_not_configured",
        )
    return url, anon_key, timeout


def _extract_error_message(response: requests.Response) -> tuple[str, str | None]:
    try:
        payload = response.json()
    except ValueError:
        return (response.text or f"Erreur Supabase HTTP {response.status_code}", None)

    if isinstance(payload, dict):
        message = (
            payload.get("message")
            or payload.get("msg")
            or payload.get("error_description")
            or payload.get("error")
            or f"Erreur Supabase HTTP {response.status_code}"
        )
        pg_code = payload.get("code")
        return (str(message), str(pg_code) if pg_code is not None else None)
    return (str(payload), None)


def _raise_for_supabase_error(response: requests.Response, *, context: str = "rest") -> None:
    message, pg_code = _extract_error_message(response)
    lower = message.lower()

    if context == "auth":
        if response.status_code in (401, 403):
            raise UnauthorizedError(
                "Jeton d’authentification Supabase invalide ou expiré.",
                code="invalid_token",
            )
        raise ExternalServiceError(
            f"Échec de vérification du jeton auprès de Supabase Auth ({response.status_code}).",
            code="supabase_auth_error",
        )

    if response.status_code == 401 or pg_code == "PGRST301":
        raise UnauthorizedError("Session expirée ou non authentifiée.", code="invalid_token")

    if "forbidden" in lower or "not authorized" in lower or pg_code == "42501":
        raise ForbiddenError(message, code="forbidden")

    if "not found" in lower or response.status_code == 404:
        raise NotFoundError(message, code="not_found")

    conflict_markers = (
        "maximum number of attempts",
        "not open yet",
        "deadline for this devoir has passed",
        "waiting room opens",
        "already finished",
        "has no questions",
    )
    if any(marker in lower for marker in conflict_markers) or response.status_code == 409:
        raise ConflictError(message, code="conflict")

    validation_markers = (
        "does not belong to this",
        "invalid input syntax",
        "violates check constraint",
        "violates foreign key",
    )
    if any(marker in lower for marker in validation_markers) or pg_code in ("22P02", "23514", "23503"):
        raise ValidationDomainError(message, code="validation_error")

    if response.status_code >= 500:
        raise ExternalServiceError(
            "Le service de base de données Supabase est momentanément indisponible.",
            code="supabase_unavailable",
        )

    if response.status_code == 403:
        raise ForbiddenError(message, code="forbidden")

    raise ValidationDomainError(message, code=pg_code or "supabase_error")


class SupabaseClient:
    """Thin HTTP adapter for Supabase Auth & PostgREST using the caller's token."""

    @staticmethod
    def _headers(access_token: str, anon_key: str) -> dict[str, str]:
        return {
            "apikey": anon_key,
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        }

    @classmethod
    def verify_user_token(cls, access_token: str) -> dict[str, Any]:
        """Verify a Supabase access token via ``GET /auth/v1/user``.

        Server-side verification validates signature, expiry, and revocation,
        and works with HS256, ES256/RS256, and ``sb_publishable_*`` keys alike.
        """
        url, anon_key, timeout = _get_supabase_config()
        try:
            response = requests.get(
                f"{url}/auth/v1/user",
                headers=cls._headers(access_token, anon_key),
                timeout=timeout,
            )
        except requests.RequestException as exc:
            raise ExternalServiceError(
                "Impossible de contacter Supabase Auth pour vérifier le jeton.",
                code="supabase_auth_unreachable",
            ) from exc

        if not response.ok:
            _raise_for_supabase_error(response, context="auth")

        data = response.json()
        if not isinstance(data, dict) or not data.get("id"):
            raise UnauthorizedError(
                "Réponse d’authentification Supabase invalide.",
                code="invalid_token",
            )
        return data

    @classmethod
    def rpc(cls, function_name: str, access_token: str, params: dict[str, Any] | None = None) -> Any:
        """Invoke a PostgreSQL RPC function in the authenticated student's context."""
        url, anon_key, timeout = _get_supabase_config()
        try:
            response = requests.post(
                f"{url}/rest/v1/rpc/{function_name}",
                headers=cls._headers(access_token, anon_key),
                json=params if params is not None else {},
                timeout=timeout,
            )
        except requests.RequestException as exc:
            raise ExternalServiceError(
                f"Impossible de contacter Supabase RPC ({function_name}).",
                code="supabase_rpc_unreachable",
            ) from exc

        if not response.ok:
            _raise_for_supabase_error(response, context="rpc")

        if not response.content:
            return None
        return response.json()

    @classmethod
    def select(
        cls,
        table: str,
        access_token: str,
        *,
        params: dict[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        """Read rows from an RLS-protected Supabase table as the authenticated student."""
        url, anon_key, timeout = _get_supabase_config()
        try:
            response = requests.get(
                f"{url}/rest/v1/{table}",
                headers=cls._headers(access_token, anon_key),
                params=params or {},
                timeout=timeout,
            )
        except requests.RequestException as exc:
            raise ExternalServiceError(
                f"Impossible de contacter Supabase ({table}).",
                code="supabase_rest_unreachable",
            ) from exc

        if not response.ok:
            _raise_for_supabase_error(response, context="rest")

        data = response.json()
        return data if isinstance(data, list) else []
