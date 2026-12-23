"""Gemini-powered PDF quiz generation & personal practice runner for students.

Security guarantees:
- Reads ``GEMINI_API_KEY`` strictly from server settings (never exposed to clients).
- Sends the key via the ``x-goog-api-key`` HTTP header (never in URL query strings).
- Never logs API keys, passwords, student answers, or private document contents.
- Validates file signature, extension, size (<= 15 MB), page count (<= 20), and readability.
- Supports text-based, multi-page, table/diagram, and scanned/image PDFs via Gemini multimodal ``inline_data``.
- Uses ``gemini-3.5-flash-lite`` by default with automatic fallback on 404 model deprecation
  and limited retry on transient failures or truncated/malformed JSON.
- Enforces strict per-student isolation (``student_id == authenticated Supabase UUID``).
- Never exposes ``is_correct`` or ``explanation`` before an attempt is submitted.
- Never falls back to hardcoded/fake questions.
"""

from __future__ import annotations

import base64
import io
import json
import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any

import requests
from django.conf import settings
from django.db import transaction
from pypdf import PdfReader

from quizzes.exceptions import (
    ConflictError,
    ExternalServiceError,
    NotFoundError,
    ValidationDomainError,
)
from student.models import StudentPdfAttempt, StudentPdfQuiz

logger = logging.getLogger("student.pdf_service")

MAX_PDF_BYTES = 15 * 1024 * 1024  # 15 MB (safe under Gemini 20 MB inline limit)
MAX_PDF_PAGES = 20
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_GEMINI_MODELS = ("gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-lite-latest")
POINTS_BY_DIFFICULTY = {"facile": 1, "moyen": 2, "difficile": 3}

GEMINI_RESPONSE_SCHEMA = {
    "type": "ARRAY",
    "items": {
        "type": "OBJECT",
        "properties": {
            "prompt": {"type": "STRING"},
            "question_type": {"type": "STRING", "enum": ["mcq", "true_false"]},
            "options": {
                "type": "ARRAY",
                "items": {"type": "STRING"},
            },
            "correct_index": {"type": "INTEGER"},
            "explanation": {"type": "STRING"},
            "difficulty": {"type": "STRING", "enum": ["facile", "moyen", "difficile"]},
            "source_reference": {"type": "STRING"},
        },
        "required": [
            "prompt",
            "question_type",
            "options",
            "correct_index",
            "difficulty",
        ],
    },
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _messages(language: str) -> dict[str, str]:
    if language == "en":
        return {
            "missing_key": "Gemini API key is not configured on the server.",
            "invalid_file": "Please upload a valid PDF file.",
            "too_large": "This PDF exceeds the 15 MB maximum file size.",
            "encrypted": "This PDF is password-protected or encrypted. Please upload an unlocked copy.",
            "corrupted": "This PDF could not be read or appears corrupted.",
            "too_many_pages": f"This PDF has {{pages}} pages. The maximum allowed is {MAX_PDF_PAGES} pages.",
            "empty_pdf": "This PDF appears to have no pages.",
            "gemini_quota": "Gemini API quota or rate limit was reached. Please try again shortly.",
            "gemini_auth": "Gemini API rejected the server API key. Please check GEMINI_API_KEY.",
            "gemini_model_not_found": "The configured Gemini model is unavailable. Please contact an administrator.",
            "gemini_truncated": "The AI response was incomplete. Try requesting fewer questions.",
            "gemini_failed": "Gemini could not generate questions from this PDF. Please try another document.",
            "gemini_unreachable": "Unable to reach the Google Gemini API right now.",
            "no_questions": "No valid questions could be extracted from this document. Try a clearer course PDF.",
            "quiz_not_found": "Generated quiz not found.",
            "attempt_not_found": "Quiz attempt not found.",
            "invalid_question": "This question does not belong to this quiz.",
            "invalid_choice": "This answer choice does not belong to this question.",
            "already_submitted": "This attempt has already been submitted.",
            "not_submitted": "Correction is only available after submission.",
        }
    return {
        "missing_key": "La clé API Gemini n’est pas configurée sur le serveur.",
        "invalid_file": "Veuillez téléverser un fichier PDF valide.",
        "too_large": "Ce PDF dépasse la taille maximale autorisée de 15 Mo.",
        "encrypted": "Ce PDF est protégé par mot de passe ou chiffré. Importez une version déverrouillée.",
        "corrupted": "Impossible de lire ce PDF : le fichier semble corrompu ou invalide.",
        "too_many_pages": f"Ce PDF contient {{pages}} pages. Le maximum autorisé est de {MAX_PDF_PAGES} pages.",
        "empty_pdf": "Ce PDF ne contient aucune page exploitable.",
        "gemini_quota": "Le quota de l’API Gemini a été atteint. Veuillez réessayer dans quelques instants.",
        "gemini_auth": "L’API Gemini a refusé la clé serveur. Vérifiez GEMINI_API_KEY.",
        "gemini_model_not_found": "Le modèle Gemini configuré est indisponible. Contactez un administrateur.",
        "gemini_truncated": "La réponse de l’IA a été tronquée. Essayez avec moins de questions.",
        "gemini_failed": "Gemini n’a pas pu générer de questions depuis ce PDF. Essayez avec un autre document.",
        "gemini_unreachable": "Impossible de contacter l’API Google Gemini pour le moment.",
        "no_questions": "Aucune question valide n’a pu être extraite de ce document. Essayez un cours plus lisible.",
        "quiz_not_found": "Quiz généré introuvable.",
        "attempt_not_found": "Tentative introuvable.",
        "invalid_question": "Cette question n’appartient pas à ce quiz.",
        "invalid_choice": "Ce choix de réponse n’appartient pas à cette question.",
        "already_submitted": "Cette tentative a déjà été remise.",
        "not_submitted": "La correction est disponible uniquement après remise.",
    }


def _candidate_models() -> list[str]:
    configured = (getattr(settings, "GEMINI_MODEL", "") or DEFAULT_GEMINI_MODEL).strip()
    ordered = [configured, *FALLBACK_GEMINI_MODELS]
    deduped: list[str] = []
    for name in ordered:
        if name and name not in deduped:
            deduped.append(name)
    return deduped


def _extract_gemini_error_message(response: requests.Response) -> str:
    try:
        body = response.json()
        if isinstance(body, dict):
            err = body.get("error")
            if isinstance(err, dict):
                status_text = err.get("status") or ""
                msg = err.get("message") or ""
                return f"{status_text}: {msg}".strip(": ")[:400]
            return str(body)[:400]
    except ValueError:
        pass
    return (response.text or "")[:400]


def _parse_json_array(raw_text: str) -> list[Any]:
    cleaned = (raw_text or "").strip()
    # Strip optional markdown code fences if a model ever returns them
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    parsed = json.loads(cleaned)
    if not isinstance(parsed, list):
        raise ValueError(f"Expected JSON array, got {type(parsed).__name__}")
    return parsed


def _validate_and_inspect_pdf(
    file_bytes: bytes,
    filename: str,
    mime_type: str,
    language: str,
) -> tuple[int, bool]:
    msgs = _messages(language)
    file_size = len(file_bytes or b"")
    logger.info(
        "PDF inspection started filename=%s mime_type=%s size_bytes=%d",
        filename,
        mime_type,
        file_size,
    )
    if not file_bytes or not filename.lower().endswith(".pdf") or not file_bytes.startswith(b"%PDF-"):
        logger.warning(
            "PDF validation failed filename=%s mime_type=%s size_bytes=%d reason=invalid_pdf_signature_or_ext",
            filename,
            mime_type,
            file_size,
        )
        raise ValidationDomainError(msgs["invalid_file"], code="invalid_pdf")

    if file_size > MAX_PDF_BYTES:
        logger.warning(
            "PDF validation failed filename=%s size_bytes=%d reason=too_large max_bytes=%d",
            filename,
            file_size,
            MAX_PDF_BYTES,
        )
        raise ValidationDomainError(msgs["too_large"], code="pdf_too_large")

    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")
            except Exception:
                decrypted = 0
            if not decrypted:
                logger.warning("PDF validation failed filename=%s reason=encrypted", filename)
                raise ValidationDomainError(msgs["encrypted"], code="pdf_encrypted")

        page_count = len(reader.pages)
        if page_count <= 0:
            logger.warning("PDF validation failed filename=%s reason=empty_pdf", filename)
            raise ValidationDomainError(msgs["empty_pdf"], code="pdf_empty")
        if page_count > MAX_PDF_PAGES:
            logger.warning(
                "PDF validation failed filename=%s page_count=%d reason=too_many_pages",
                filename,
                page_count,
            )
            raise ValidationDomainError(
                msgs["too_many_pages"].format(pages=page_count),
                code="pdf_too_many_pages",
            )

        extracted_chars = 0
        for page in reader.pages:
            try:
                extracted_chars += len((page.extract_text() or "").strip())
            except Exception:
                continue
        is_scanned = extracted_chars < 50
        logger.info(
            "PDF inspection succeeded filename=%s page_count=%d extracted_chars=%d is_scanned=%s",
            filename,
            page_count,
            extracted_chars,
            is_scanned,
        )
        return page_count, is_scanned
    except ValidationDomainError:
        raise
    except Exception as exc:
        logger.warning(
            "PDF inspection failed filename=%s error_type=%s error=%s",
            filename,
            type(exc).__name__,
            str(exc)[:250],
        )
        raise ValidationDomainError(msgs["corrupted"], code="pdf_corrupted") from exc


def _build_gemini_prompt(
    *,
    filename: str,
    subject: str,
    question_count: int,
    difficulty: str,
    question_style: str,
    language: str,
    is_scanned: bool,
) -> str:
    diff_map_en = {"facile": "easy", "moyen": "medium", "difficile": "hard"}
    diff_map_fr = {"facile": "facile", "moyen": "moyen", "difficile": "difficile"}

    style_instruction_en = {
        "mcq": "Generate multiple-choice questions (question_type = 'mcq') with exactly 4 distinct options and 1 correct option.",
        "true_false": "Generate true/false questions (question_type = 'true_false') with exactly 2 options: ['True', 'False'].",
        "mixed": "Generate a mix of multiple-choice questions ('mcq', 4 distinct options) and true/false questions ('true_false', options ['True', 'False']).",
    }.get(question_style, "Generate a mix of MCQ and true/false questions.")

    style_instruction_fr = {
        "mcq": "Génère uniquement des QCM (question_type = 'mcq') avec exactement 4 choix distincts et 1 seule bonne réponse.",
        "true_false": "Génère uniquement des questions Vrai/Faux (question_type = 'true_false') avec exactement 2 choix : ['Vrai', 'Faux'].",
        "mixed": "Génère un mélange de QCM ('mcq', 4 choix distincts) et de questions Vrai/Faux ('true_false', choix ['Vrai', 'Faux']).",
    }.get(question_style, "Génère un mélange de QCM et Vrai/Faux.")

    scan_note_en = (
        " Note: This PDF may contain scanned images, tables, or diagrams; carefully read the visual pages."
        if is_scanned
        else ""
    )
    scan_note_fr = (
        " Note : ce PDF semble scanné ou contient des images, tableaux ou schémas ; lis attentivement chaque page visuelle."
        if is_scanned
        else ""
    )

    if language == "en":
        subject_line = f" Subject hint: {subject}." if subject else ""
        return (
            f"You are an expert educational assessment author. Carefully read the attached PDF document ({filename}).{subject_line}{scan_note_en}\n"
            f"Generate EXACTLY {question_count} high-quality study questions in English based strictly on the document content.\n"
            f"Target difficulty: {diff_map_en.get(difficulty, 'medium')} (use JSON enum value '{difficulty}' in the difficulty field).\n"
            f"{style_instruction_en}\n"
            "Requirements:\n"
            "- Every question must be grounded in actual facts, concepts, tables, diagrams, or definitions from the PDF.\n"
            "- Do not invent content not supported by the PDF.\n"
            "- Provide a clear, concise educational explanation citing why the correct answer is right.\n"
            "- Provide source_reference with the chapter, section, or page number (e.g. 'Page 2' or 'Chapter 1, p. 4') whenever identifiable; otherwise empty string.\n"
            "- Make distractors plausible and unambiguous.\n"
            "- Set correct_index to the 0-based index of the single correct option.\n"
            "Return strictly the JSON array matching the response schema."
        )

    subject_line = f" Matière indiquée : {subject}." if subject else ""
    return (
        f"Tu es un professeur expert en conception d’évaluations pédagogiques. Lis attentivement le PDF joint ({filename}).{subject_line}{scan_note_fr}\n"
        f"Génère EXACTEMENT {question_count} questions de révision en français, fondées strictement sur le contenu du document.\n"
        f"Niveau de difficulté cible : {diff_map_fr.get(difficulty, 'moyen')} (utilise la valeur JSON '{difficulty}' dans le champ difficulty).\n"
        f"{style_instruction_fr}\n"
        "Exigences :\n"
        "- Chaque question doit reposer sur des faits, définitions, tableaux, schémas ou notions réellement présents dans le PDF.\n"
        "- N’invente aucun contenu absent du document.\n"
        "- Fournis une explication pédagogique claire et concise justifiant la bonne réponse.\n"
        "- Renseigne source_reference avec le chapitre, la section ou la page (ex. « Page 2 » ou « Chapitre 1, p. 4 ») lorsque identifiable, sinon une chaîne vide.\n"
        "- Les distracteurs doivent être plausibles et sans ambiguïté.\n"
        "- Indique correct_index (indice 0-based de l’unique bonne réponse).\n"
        "Retourne uniquement le tableau JSON conforme au schéma demandé."
    )


def _normalize_questions(
    parsed: list[Any],
    *,
    question_count: int,
    difficulty: str,
    language: str,
) -> tuple[list[dict[str, Any]], list[str]]:
    normalized: list[dict[str, Any]] = []
    validation_errors: list[str] = []

    for idx, item in enumerate(parsed[:question_count]):
        if not isinstance(item, dict):
            validation_errors.append(f"item[{idx}]: expected object, got {type(item).__name__}")
            continue
        q_prompt = str(item.get("prompt", "")).strip()
        if not q_prompt:
            validation_errors.append(f"item[{idx}]: empty prompt")
            continue

        q_type = str(item.get("question_type", "mcq")).strip().lower()
        if q_type not in ("mcq", "true_false"):
            q_type = "mcq"

        raw_options = [str(o).strip() for o in (item.get("options") or []) if str(o).strip()]
        if q_type == "true_false":
            if len(raw_options) < 2:
                raw_options = ["True", "False"] if language == "en" else ["Vrai", "Faux"]
            raw_options = raw_options[:2]
        else:
            raw_options = raw_options[:4]
            if len(raw_options) < 2:
                validation_errors.append(f"item[{idx}]: fewer than 2 options ({len(raw_options)})")
                continue

        try:
            correct_idx = int(item.get("correct_index", 0))
        except (TypeError, ValueError):
            correct_idx = 0
        correct_idx = max(0, min(len(raw_options) - 1, correct_idx))

        item_diff = str(item.get("difficulty", difficulty)).strip().lower()
        if item_diff not in POINTS_BY_DIFFICULTY:
            item_diff = difficulty

        q_id = str(uuid.uuid4())
        choices = [
            {
                "id": str(uuid.uuid4()),
                "position": pos,
                "label": label,
                "is_correct": pos == correct_idx,
            }
            for pos, label in enumerate(raw_options)
        ]

        normalized.append(
            {
                "id": q_id,
                "position": len(normalized),
                "prompt": q_prompt,
                "question_type": q_type,
                "difficulty": item_diff,
                "points": POINTS_BY_DIFFICULTY[item_diff],
                "explanation": str(item.get("explanation") or "").strip(),
                "source_reference": str(item.get("source_reference") or "").strip(),
                "choices": choices,
            }
        )

    return normalized, validation_errors


def _call_gemini_for_pdf(
    *,
    file_bytes: bytes,
    filename: str,
    mime_type: str,
    subject: str,
    question_count: int,
    difficulty: str,
    question_style: str,
    language: str,
    is_scanned: bool,
) -> tuple[list[dict[str, Any]], str]:
    msgs = _messages(language)
    api_key = (getattr(settings, "GEMINI_API_KEY", "") or "").strip()
    if not api_key:
        logger.error("Gemini request aborted filename=%s reason=missing_api_key", filename)
        raise ExternalServiceError(msgs["missing_key"], code="gemini_not_configured")

    prompt = _build_gemini_prompt(
        filename=filename,
        subject=subject,
        question_count=question_count,
        difficulty=difficulty,
        question_style=question_style,
        language=language,
        is_scanned=is_scanned,
    )

    encoded_pdf = base64.b64encode(file_bytes).decode("ascii")
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "inline_data": {
                            "mime_type": "application/pdf",
                            "data": encoded_pdf,
                        }
                    },
                    {"text": prompt},
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.3,
            "maxOutputTokens": 8192,
            "responseMimeType": "application/json",
            "responseSchema": GEMINI_RESPONSE_SCHEMA,
        },
    }

    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }

    models_to_try = _candidate_models()
    last_error: ExternalServiceError | None = None

    for model in models_to_try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        for attempt in (1, 2):
            logger.info(
                "Gemini request sending model=%s attempt=%d filename=%s mime_type=%s size_bytes=%d pdf_transmitted=true",
                model,
                attempt,
                filename,
                mime_type,
                len(file_bytes),
            )
            try:
                response = requests.post(url, headers=headers, json=payload, timeout=90)
            except requests.RequestException as exc:
                logger.error(
                    "Gemini request exception model=%s attempt=%d filename=%s error_type=%s error=%s",
                    model,
                    attempt,
                    filename,
                    type(exc).__name__,
                    str(exc)[:250],
                )
                last_error = ExternalServiceError(msgs["gemini_unreachable"], code="gemini_unreachable")
                if attempt == 1:
                    continue
                break

            logger.info(
                "Gemini response received model=%s attempt=%d http_status=%d response_bytes=%d",
                model,
                attempt,
                response.status_code,
                len(response.content or b""),
            )

            if response.status_code == 429:
                err_detail = _extract_gemini_error_message(response)
                logger.warning(
                    "Gemini rate limited model=%s http_status=429 error=%s",
                    model,
                    err_detail,
                )
                raise ExternalServiceError(msgs["gemini_quota"], code="gemini_quota")

            if response.status_code in (401, 403):
                err_detail = _extract_gemini_error_message(response)
                logger.error(
                    "Gemini auth rejected model=%s http_status=%d error=%s",
                    model,
                    response.status_code,
                    err_detail,
                )
                raise ExternalServiceError(msgs["gemini_auth"], code="gemini_auth_error")

            if response.status_code == 404:
                err_detail = _extract_gemini_error_message(response)
                logger.warning(
                    "Gemini model unavailable model=%s http_status=404 error=%s (trying fallback if available)",
                    model,
                    err_detail,
                )
                last_error = ExternalServiceError(
                    msgs["gemini_model_not_found"], code="gemini_model_not_found"
                )
                break  # Move immediately to the next fallback model

            if response.status_code >= 500:
                err_detail = _extract_gemini_error_message(response)
                logger.warning(
                    "Gemini server error model=%s attempt=%d http_status=%d error=%s",
                    model,
                    attempt,
                    response.status_code,
                    err_detail,
                )
                last_error = ExternalServiceError(msgs["gemini_failed"], code="gemini_error")
                if attempt == 1:
                    continue
                break

            if not response.ok:
                err_detail = _extract_gemini_error_message(response)
                logger.error(
                    "Gemini request failed model=%s http_status=%d filename=%s error=%s",
                    model,
                    response.status_code,
                    filename,
                    err_detail,
                )
                raise ExternalServiceError(msgs["gemini_failed"], code="gemini_error")

            # Parse response payload & finishReason
            try:
                body = response.json()
                candidates = body.get("candidates") or []
                if not candidates:
                    prompt_feedback = body.get("promptFeedback") or {}
                    logger.warning(
                        "Gemini returned no candidates model=%s finish_reason=NONE block_reason=%s",
                        model,
                        prompt_feedback.get("blockReason"),
                    )
                    raise ExternalServiceError(msgs["gemini_failed"], code="gemini_empty_response")

                cand = candidates[0]
                finish_reason = str(cand.get("finishReason") or "UNKNOWN")
                logger.info(
                    "Gemini candidate received model=%s attempt=%d finish_reason=%s",
                    model,
                    attempt,
                    finish_reason,
                )
                if finish_reason == "MAX_TOKENS":
                    logger.warning(
                        "Gemini response truncated model=%s attempt=%d finish_reason=MAX_TOKENS",
                        model,
                        attempt,
                    )
                    last_error = ExternalServiceError(
                        msgs["gemini_truncated"], code="gemini_truncated"
                    )
                    if attempt == 1:
                        continue
                    break

                parts = (cand.get("content") or {}).get("parts") or []
                raw_text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))
                parsed = _parse_json_array(raw_text)
            except ExternalServiceError:
                raise
            except (KeyError, IndexError, TypeError, ValueError) as exc:
                logger.error(
                    "Gemini JSON parse error model=%s attempt=%d error_type=%s error=%s",
                    model,
                    attempt,
                    type(exc).__name__,
                    str(exc)[:250],
                )
                last_error = ExternalServiceError(
                    msgs["gemini_failed"], code="gemini_invalid_response"
                )
                if attempt == 1:
                    continue
                break

            normalized, validation_errors = _normalize_questions(
                parsed,
                question_count=question_count,
                difficulty=difficulty,
                language=language,
            )
            if validation_errors:
                logger.warning(
                    "Gemini question validation skipped %d item(s) model=%s errors=%s",
                    len(validation_errors),
                    model,
                    "; ".join(validation_errors[:5]),
                )

            if not normalized:
                logger.warning(
                    "Gemini produced zero valid questions model=%s raw_count=%d",
                    model,
                    len(parsed),
                )
                raise ValidationDomainError(msgs["no_questions"], code="no_questions_generated")

            logger.info(
                "Gemini generation succeeded model=%s filename=%s generated_count=%d",
                model,
                filename,
                len(normalized),
            )
            return normalized, model

    raise last_error or ExternalServiceError(msgs["gemini_failed"], code="gemini_error")


def _public_question(q: dict[str, Any]) -> dict[str, Any]:
    """Strip ``is_correct`` and ``explanation`` so answers are never revealed early."""
    return {
        "id": q["id"],
        "position": q["position"],
        "prompt": q["prompt"],
        "question_type": q.get("question_type", "mcq"),
        "difficulty": q.get("difficulty", "moyen"),
        "points": q.get("points", 2),
        "source_reference": q.get("source_reference", ""),
        "choices": [
            {"id": c["id"], "position": c["position"], "label": c["label"]}
            for c in q.get("choices", [])
        ],
    }


def _serialize_quiz_summary(quiz: StudentPdfQuiz) -> dict[str, Any]:
    latest = quiz.attempts.first()
    total_points = sum(int(q.get("points", 2)) for q in (quiz.questions_data or []))
    return {
        "id": str(quiz.id),
        "title": quiz.title,
        "filename": quiz.filename,
        "subject": quiz.subject,
        "page_count": quiz.page_count,
        "is_scanned": quiz.is_scanned,
        "difficulty": quiz.difficulty,
        "language": quiz.language,
        "model_used": quiz.model_used,
        "question_count": len(quiz.questions_data or []),
        "total_points": total_points,
        "created_at": quiz.created_at.isoformat(),
        "latest_attempt": (
            {
                "id": str(latest.id),
                "status": latest.status,
                "score_percent": latest.score_percent,
                "earned_points": latest.earned_points,
                "total_points": latest.total_points,
                "submitted_at": latest.submitted_at.isoformat() if latest.submitted_at else None,
            }
            if latest
            else None
        ),
    }


def _serialize_quiz_preview(quiz: StudentPdfQuiz) -> dict[str, Any]:
    data = _serialize_quiz_summary(quiz)
    data["questions"] = [_public_question(q) for q in (quiz.questions_data or [])]
    return data


def _build_correction(attempt: StudentPdfAttempt) -> dict[str, Any]:
    quiz = attempt.quiz
    answers = attempt.answers or {}
    items = []
    for q in quiz.questions_data or []:
        qid = q["id"]
        selected_id = answers.get(qid)
        choices = q.get("choices", [])
        correct_choice = next((c for c in choices if c.get("is_correct")), None)
        is_unanswered = not selected_id
        is_correct = bool(
            selected_id and correct_choice and str(selected_id) == str(correct_choice["id"])
        )
        pts = int(q.get("points", 2))
        items.append(
            {
                "question_id": qid,
                "position": q["position"],
                "prompt": q["prompt"],
                "question_type": q.get("question_type", "mcq"),
                "source_reference": q.get("source_reference", ""),
                "explanation": q.get("explanation") or None,
                "points": pts,
                "earned_points": pts if is_correct else 0,
                "selected_choice_id": selected_id,
                "is_correct": is_correct,
                "is_unanswered": is_unanswered,
                "smartguard_violation_count": 0,
                "smartguard_status": "valid",
                "smartguard_reason": None,
                "smartguard_events": [],
                "choices": [
                    {
                        "id": c["id"],
                        "position": c["position"],
                        "label": c["label"],
                        "is_correct": bool(c.get("is_correct", False)),
                    }
                    for c in choices
                ],
            }
        )
    return {
        "allowed": True,
        "has_fraud_suspicion": False,
        "smartguard_violation_count": 0,
        "smartguard_penalized_count": 0,
        "smartguard_invalidated_count": 0,
        "smartguard_events": [],
        "items": items,
    }


def _serialize_attempt_state(attempt: StudentPdfAttempt) -> dict[str, Any]:
    quiz = attempt.quiz
    total_points = sum(int(q.get("points", 2)) for q in (quiz.questions_data or []))
    return {
        "server_now": _now_iso(),
        "status": attempt.status,
        "attempt": {
            "id": str(attempt.id),
            "quiz_id": str(quiz.id),
            "status": attempt.status,
            "started_at": attempt.started_at.isoformat(),
            "submitted_at": attempt.submitted_at.isoformat() if attempt.submitted_at else None,
            "correct_count": attempt.correct_count,
            "incorrect_count": attempt.incorrect_count,
            "unanswered_count": attempt.unanswered_count,
            "earned_points": attempt.earned_points,
            "total_points": attempt.total_points if attempt.total_points is not None else total_points,
            "score_percent": attempt.score_percent,
        },
        "quiz": _serialize_quiz_summary(quiz),
        "questions": [_public_question(q) for q in (quiz.questions_data or [])],
        "answers": attempt.answers or {},
        "correction": _build_correction(attempt) if attempt.status == StudentPdfAttempt.Status.SUBMITTED else None,
    }


class StudentPdfQuizService:
    """Strictly isolated per-student PDF quiz generation & practice workflow."""

    @staticmethod
    def list_quizzes(student_id: str) -> list[dict[str, Any]]:
        quizzes = StudentPdfQuiz.objects.filter(student_id=student_id).prefetch_related("attempts")
        return [_serialize_quiz_summary(q) for q in quizzes]

    @staticmethod
    def generate_quiz(
        *,
        student_id: str,
        file_bytes: bytes,
        filename: str,
        mime_type: str = "application/pdf",
        title: str = "",
        subject: str = "",
        question_count: int = 5,
        difficulty: str = "moyen",
        question_style: str = "mixed",
        language: str = "fr",
    ) -> dict[str, Any]:
        safe_lang = "en" if language == "en" else "fr"
        safe_count = max(3, min(15, int(question_count or 5)))
        safe_diff = difficulty if difficulty in POINTS_BY_DIFFICULTY else "moyen"
        safe_style = question_style if question_style in ("mcq", "true_false", "mixed") else "mixed"
        safe_filename = (filename or "course.pdf").strip()[:255]
        safe_mime = (mime_type or "application/pdf").strip()[:100]

        page_count, is_scanned = _validate_and_inspect_pdf(
            file_bytes, safe_filename, safe_mime, safe_lang
        )
        questions_data, model_used = _call_gemini_for_pdf(
            file_bytes=file_bytes,
            filename=safe_filename,
            mime_type=safe_mime,
            subject=subject.strip()[:100],
            question_count=safe_count,
            difficulty=safe_diff,
            question_style=safe_style,
            language=safe_lang,
            is_scanned=is_scanned,
        )

        default_title = safe_filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip()
        resolved_title = (title.strip() or default_title or safe_filename)[:200]

        quiz = StudentPdfQuiz.objects.create(
            student_id=student_id,
            title=resolved_title,
            filename=safe_filename,
            subject=subject.strip()[:100],
            page_count=page_count,
            is_scanned=is_scanned,
            difficulty=safe_diff,
            language=safe_lang,
            model_used=model_used,
            questions_data=questions_data,
        )
        return _serialize_quiz_preview(quiz)

    @staticmethod
    def get_quiz(student_id: str, quiz_id: str) -> dict[str, Any]:
        quiz = StudentPdfQuiz.objects.filter(id=quiz_id, student_id=student_id).first()
        if not quiz:
            raise NotFoundError(_messages("fr")["quiz_not_found"], code="not_found")
        return _serialize_quiz_preview(quiz)

    @staticmethod
    def delete_quiz(student_id: str, quiz_id: str) -> None:
        quiz = StudentPdfQuiz.objects.filter(id=quiz_id, student_id=student_id).first()
        if not quiz:
            raise NotFoundError(_messages("fr")["quiz_not_found"], code="not_found")
        quiz.delete()

    @staticmethod
    def start_or_resume_attempt(student_id: str, quiz_id: str) -> dict[str, Any]:
        quiz = StudentPdfQuiz.objects.filter(id=quiz_id, student_id=student_id).first()
        if not quiz:
            raise NotFoundError(_messages("fr")["quiz_not_found"], code="not_found")
        existing = StudentPdfAttempt.objects.filter(
            quiz=quiz,
            student_id=student_id,
            status=StudentPdfAttempt.Status.IN_PROGRESS,
        ).first()
        if existing:
            return _serialize_attempt_state(existing)
        attempt = StudentPdfAttempt.objects.create(
            quiz=quiz,
            student_id=student_id,
            status=StudentPdfAttempt.Status.IN_PROGRESS,
            answers={},
        )
        return _serialize_attempt_state(attempt)

    @staticmethod
    def save_answer(
        student_id: str,
        attempt_id: str,
        *,
        question_id: str,
        choice_id: str | None,
    ) -> dict[str, Any]:
        attempt = (
            StudentPdfAttempt.objects.select_related("quiz")
            .filter(id=attempt_id, student_id=student_id)
            .first()
        )
        if not attempt:
            raise NotFoundError(_messages("fr")["attempt_not_found"], code="not_found")
        msgs = _messages(attempt.quiz.language)
        if attempt.status != StudentPdfAttempt.Status.IN_PROGRESS:
            return {"saved": False, "reason": "submitted"}

        question = next(
            (q for q in (attempt.quiz.questions_data or []) if str(q["id"]) == str(question_id)),
            None,
        )
        if not question:
            raise ValidationDomainError(msgs["invalid_question"], code="invalid_question")

        if choice_id is not None:
            valid_choice = any(str(c["id"]) == str(choice_id) for c in question.get("choices", []))
            if not valid_choice:
                raise ValidationDomainError(msgs["invalid_choice"], code="invalid_choice")

        answers = dict(attempt.answers or {})
        if choice_id is None:
            answers.pop(str(question_id), None)
        else:
            answers[str(question_id)] = str(choice_id)
        attempt.answers = answers
        attempt.save(update_fields=["answers"])
        return {"saved": True, "server_now": _now_iso()}

    @staticmethod
    def submit_attempt(student_id: str, attempt_id: str) -> dict[str, Any]:
        with transaction.atomic():
            attempt = (
                StudentPdfAttempt.objects.select_for_update()
                .select_related("quiz")
                .filter(id=attempt_id, student_id=student_id)
                .first()
            )
            if not attempt:
                raise NotFoundError(_messages("fr")["attempt_not_found"], code="not_found")
            if attempt.status == StudentPdfAttempt.Status.SUBMITTED:
                return _serialize_attempt_state(attempt)

            answers = attempt.answers or {}
            total_points = 0
            earned_points = 0
            correct_count = 0
            incorrect_count = 0
            unanswered_count = 0

            for q in attempt.quiz.questions_data or []:
                pts = int(q.get("points", 2))
                total_points += pts
                selected_id = answers.get(str(q["id"]))
                correct_choice = next((c for c in q.get("choices", []) if c.get("is_correct")), None)
                if not selected_id:
                    unanswered_count += 1
                elif correct_choice and str(selected_id) == str(correct_choice["id"]):
                    correct_count += 1
                    earned_points += pts
                else:
                    incorrect_count += 1

            score_percent = round((earned_points / total_points) * 100) if total_points > 0 else 0
            attempt.status = StudentPdfAttempt.Status.SUBMITTED
            attempt.correct_count = correct_count
            attempt.incorrect_count = incorrect_count
            attempt.unanswered_count = unanswered_count
            attempt.earned_points = earned_points
            attempt.total_points = total_points
            attempt.score_percent = score_percent
            attempt.submitted_at = datetime.now(timezone.utc)
            attempt.save()
            return _serialize_attempt_state(attempt)

    @staticmethod
    def get_correction(student_id: str, attempt_id: str) -> dict[str, Any]:
        attempt = (
            StudentPdfAttempt.objects.select_related("quiz")
            .filter(id=attempt_id, student_id=student_id)
            .first()
        )
        if not attempt:
            raise NotFoundError(_messages("fr")["attempt_not_found"], code="not_found")
        if attempt.status != StudentPdfAttempt.Status.SUBMITTED:
            raise ConflictError(_messages(attempt.quiz.language)["not_submitted"], code="attempt_not_submitted")
        return _build_correction(attempt)
