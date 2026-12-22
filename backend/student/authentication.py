"""Supabase Bearer authentication & student role authorization for DRF."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import BasePermission

from quizzes.exceptions import ExternalServiceError, UnauthorizedError
from student.supabase_client import SupabaseClient

PROFILE_COLUMNS = (
    "id,email,full_name,role,account_status,subject,grade_level,"
    "total_earned_points,approved_by,approved_at,created_at,updated_at"
)


@dataclass(frozen=True)
class SupabaseUser:
    """Authenticated user object hydrated from Supabase Auth + public.profiles."""

    id: str
    email: str
    access_token: str
    profile: dict[str, Any] | None
    auth_user: dict[str, Any]

    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def is_anonymous(self) -> bool:
        return False

    @property
    def role(self) -> str | None:
        return self.profile.get("role") if self.profile else None

    @property
    def account_status(self) -> str | None:
        return self.profile.get("account_status") if self.profile else None

    def __str__(self) -> str:
        return self.email or self.id


class SupabaseBearerAuthentication(BaseAuthentication):
    """Authenticate requests carrying ``Authorization: Bearer <supabase_access_token>``.

    Raises DRF ``AuthenticationFailed`` (HTTP 401) for missing/malformed/invalid/
    expired tokens so the ``WWW-Authenticate: Bearer`` header is returned properly.
    """

    keyword = b"bearer"

    def authenticate_header(self, request) -> str:
        return 'Bearer realm="QuizArena"'

    def authenticate(self, request):
        auth_parts = get_authorization_header(request).split()
        if not auth_parts:
            return None

        if auth_parts[0].lower() != self.keyword:
            return None

        if len(auth_parts) == 1:
            raise AuthenticationFailed("En-tête Authorization invalide : jeton manquant.")
        if len(auth_parts) > 2:
            raise AuthenticationFailed("En-tête Authorization invalide : espaces inattendus.")

        try:
            access_token = auth_parts[1].decode("utf-8")
        except UnicodeError as exc:
            raise AuthenticationFailed("Jeton Bearer encodé invalide.") from exc

        try:
            auth_user = SupabaseClient.verify_user_token(access_token)
            user_id = str(auth_user["id"])
            profiles = SupabaseClient.select(
                "profiles",
                access_token,
                params={"id": f"eq.{user_id}", "select": PROFILE_COLUMNS, "limit": "1"},
            )
        except UnauthorizedError as exc:
            raise AuthenticationFailed(exc.message) from exc
        except ExternalServiceError:
            # Propagate 502/503 as a clean domain error instead of masking as 401
            raise

        profile = profiles[0] if profiles else None
        user = SupabaseUser(
            id=user_id,
            email=str(auth_user.get("email") or (profile or {}).get("email") or ""),
            access_token=access_token,
            profile=profile,
            auth_user=auth_user,
        )
        return (user, access_token)


class IsApprovedStudent(BasePermission):
    """Allow access strictly to authenticated, approved student profiles."""

    message = "Accès réservé aux comptes élèves approuvés."

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not isinstance(user, SupabaseUser) or not user.profile:
            self.message = "Profil utilisateur introuvable."
            return False
        if user.role != "student":
            self.message = "Accès refusé : ce point de terminaison est réservé aux élèves."
            return False
        if user.account_status != "approved":
            self.message = "Accès refusé : votre compte élève n’est pas approuvé."
            return False
        return True


class SupabaseBearerScheme(OpenApiAuthenticationExtension):
    """Expose Bearer token authentication in Swagger UI (/docs)."""

    target_class = "student.authentication.SupabaseBearerAuthentication"
    name = "SupabaseBearerAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
            "description": "Jeton d’accès Supabase Auth (access_token).",
        }
