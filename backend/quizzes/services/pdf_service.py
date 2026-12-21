import io
import json
import re

import requests
from django.conf import settings
from django.db import transaction
from pypdf import PdfReader

from quizzes.exceptions import NotFoundError, ValidationDomainError
from quizzes.models import PdfDraft, Question
from quizzes.repositories.pdf_repository import PdfDraftRepository
from quizzes.repositories.quiz_repository import QuizRepository
from quizzes.services.question_service import QuestionService

STOP_WORDS = {
    "dans", "pour", "avec", "sans", "plus", "moins", "comme", "cette", "leurs", "entre",
    "elles", "avant", "après", "tout", "tous", "toute", "toutes", "être", "avoir", "faire",
    "mais", "donc", "ainsi", "alors", "selon", "sous", "vers", "chez", "dont", "sont",
    "était", "peut", "font", "that", "this", "with", "from", "have", "were", "their",
}


class PdfQuestionService:
    """
    PDF course question generation service + human review/validation/import workflow.

    NotebookLM study note:
    - Public NotebookLM has no REST API to generate structured JSON MCQs directly.
    - Enterprise Gemini Notebook API focuses on notebook & source management.
    - Recommended automated path: server-side Gemini API (when GEMINI_API_KEY is set),
      with automatic fallback to local pypdf extraction + MCQ draft generation.
    """

    @staticmethod
    def extract_text(file_bytes: bytes, filename: str) -> tuple[str, int, str]:
        if file_bytes.startswith(b"%PDF-"):
            try:
                reader = PdfReader(io.BytesIO(file_bytes))
                texts = [(page.extract_text() or "").strip() for page in reader.pages]
                combined = "\n\n".join(t for t in texts if t)
                return combined, max(1, len(reader.pages)), "pypdf-local"
            except Exception:
                return "", 1, "pypdf-fallback"
        decoded = file_bytes.decode("utf-8", errors="ignore").strip()
        return decoded, max(1, len(decoded) // 2000 + 1), "plain-text"

    @staticmethod
    def _generate_with_gemini(text: str, subject: str, filename: str, count: int) -> list[dict] | None:
        api_key = getattr(settings, "GEMINI_API_KEY", "")
        if not api_key or len(text) < 60:
            return None
        prompt = (
            f"Tu es un assistant pédagogique francophone. À partir du cours ({subject}, {filename}), "
            f"génère exactement {count} QCM en français au format JSON strict : "
            '[{"prompt":"...","options":["A","B","C","D"],"correct_index":0,'
            '"difficulty":"facile|moyen|difficile","explanation":"...","confidence":"Élevée|Moyenne"}]\n'
            f"Texte :\n{text[:12000]}"
        )
        try:
            resp = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}",
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
                timeout=20,
            )
            resp.raise_for_status()
            raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(raw)
            if not isinstance(parsed, list) or not parsed:
                return None
            out = []
            for item in parsed[:count]:
                opts = [str(o).strip() for o in item.get("options", []) if str(o).strip()][:4]
                if len(opts) < 2:
                    continue
                ci = max(0, min(len(opts) - 1, int(item.get("correct_index", 0))))
                diff = item.get("difficulty", "moyen")
                if diff not in Question.Difficulty.values:
                    diff = Question.Difficulty.MEDIUM
                out.append(
                    {
                        "prompt": str(item.get("prompt", "")).strip(),
                        "options": opts,
                        "correct_index": ci,
                        "difficulty": diff,
                        "points": 3 if diff == "difficile" else 2,
                        "explanation": str(item.get("explanation", "")).strip(),
                        "confidence": item.get("confidence", "Élevée"),
                    }
                )
            return out or None
        except Exception:
            return None

    @staticmethod
    def _generate_local(text: str, subject: str, filename: str, count: int) -> list[dict]:
        sentences = [
            re.sub(r"\s+", " ", s).strip()
            for s in re.split(r"(?<=[.!?])\s+|\n+", text)
            if 30 <= len(s.strip()) <= 220 and re.search(r"[A-Za-zÀ-ÿ]{4,}", s)
        ]

        if not sentences:
            return [
                {
                    "prompt": f"Quelle notion fondamentale de {subject} est développée dans « {filename} » ?",
                    "options": [
                        "Les définitions et propriétés clés du chapitre",
                        "Une liste de dates sans contexte",
                        "Des éléments hors programme",
                        "Aucune notion principale",
                    ],
                    "correct_index": 0,
                    "difficulty": "facile",
                    "points": 2,
                    "explanation": "Brouillon généré car le PDF ne contenait pas de texte extractible (scan image).",
                    "confidence": "À vérifier",
                }
            ]

        keyword_pool: list[str] = []
        for s in sentences:
            for w in re.findall(r"[A-Za-zÀ-ÿ]{5,}", s):
                if w.lower() not in STOP_WORDS and w not in keyword_pool:
                    keyword_pool.append(w)

        drafts: list[dict] = []
        for idx, sentence in enumerate(sentences[: count * 2]):
            if len(drafts) >= count:
                break
            candidates = [
                w for w in re.findall(r"[A-Za-zÀ-ÿ]{5,}", sentence) if w.lower() not in STOP_WORDS
            ]
            if not candidates:
                continue
            answer = sorted(candidates, key=len, reverse=True)[0]
            masked = re.sub(rf"\b{re.escape(answer)}\b", "_______", sentence, count=1)
            if masked == sentence:
                continue
            distractors = [k for k in keyword_pool if k.lower() != answer.lower()][
                idx * 3 : idx * 3 + 3
            ]
            while len(distractors) < 3:
                distractors.append(f"Concept {len(distractors) + 1}")
            opts = [answer, *distractors]
            shift = idx % 4
            rotated = [opts[(i - shift) % 4] for i in range(4)]
            drafts.append(
                {
                    "prompt": f"D’après le cours (« {filename} »), complétez : « {masked} »",
                    "options": rotated,
                    "correct_index": rotated.index(answer),
                    "difficulty": "difficile" if len(answer) >= 10 else "moyen" if len(answer) >= 7 else "facile",
                    "points": 2,
                    "explanation": f"Extrait source : « {sentence} »",
                    "confidence": "Élevée" if len(sentence) > 50 else "Moyenne",
                }
            )
        return drafts

    @classmethod
    def generate_draft(
        cls,
        *,
        file_bytes: bytes,
        filename: str,
        subject: str = "Mathématiques",
        target_count: int = 4,
        teacher_id: str = "demo-teacher",
    ) -> PdfDraft:
        if not file_bytes:
            raise ValidationDomainError("Veuillez fournir un fichier PDF/TXT ou du texte de cours.")
        safe_count = max(1, min(10, int(target_count or 4)))
        text, page_count, engine = cls.extract_text(file_bytes, filename)

        gemini_items = cls._generate_with_gemini(text, subject, filename, safe_count)
        if gemini_items:
            questions_data = gemini_items
            engine = "gemini-api"
        else:
            questions_data = cls._generate_local(text, subject, filename, safe_count)

        return PdfDraftRepository.create_draft_with_questions(
            teacher_id=teacher_id,
            filename=filename,
            subject=subject,
            page_count=page_count,
            analysis_engine=engine,
            extracted_chars=len(text),
            questions_data=questions_data,
        )

    @staticmethod
    def list_drafts(teacher_id: str | None = None):
        return PdfDraftRepository.list_drafts(teacher_id=teacher_id)

    @staticmethod
    def get_draft(draft_id: int) -> PdfDraft:
        draft = PdfDraftRepository.get_draft(draft_id)
        if not draft:
            raise NotFoundError("Lot de brouillons PDF introuvable.")
        return draft

    @staticmethod
    def update_draft_question(dq_id: int, data: dict):
        dq = PdfDraftRepository.get_draft_question(dq_id)
        if not dq:
            raise NotFoundError("Question brouillon introuvable.")
        fields = {}
        for key in ("prompt", "options", "correct_index", "difficulty", "points", "explanation", "validated"):
            if key in data:
                fields[key] = data[key]
        if "options" in fields:
            opts = [str(o).strip() for o in fields["options"] if str(o).strip()]
            if len(opts) < 2:
                raise ValidationDomainError("Au moins 2 réponses sont requises.")
            fields["options"] = opts
            ci = int(fields.get("correct_index", dq.correct_index))
            fields["correct_index"] = max(0, min(len(opts) - 1, ci))
        return PdfDraftRepository.update_draft_question(dq, **fields)

    @staticmethod
    def delete_draft_question(dq_id: int) -> None:
        dq = PdfDraftRepository.get_draft_question(dq_id)
        if not dq:
            raise NotFoundError("Question brouillon introuvable.")
        PdfDraftRepository.delete_draft_question(dq)

    @classmethod
    def import_validated_questions(cls, draft_id: int, *, quiz_id: int | None = None) -> dict:
        draft = cls.get_draft(draft_id)
        validated = list(draft.questions.filter(validated=True, imported_question__isnull=True))
        if not validated:
            raise ValidationDomainError("Aucune question validée prête à importer.")

        quiz = QuizRepository.get_by_id(quiz_id) if quiz_id else None
        created_ids: list[int] = []
        with transaction.atomic():
            for dq in validated:
                opts = list(dq.options)
                created = QuestionService.create_question(
                    {
                        "teacher_id": draft.teacher_id,
                        "prompt": dq.prompt,
                        "subject": draft.subject,
                        "difficulty": dq.difficulty,
                        "points": float(dq.points),
                        "explanation": dq.explanation,
                        "source": Question.Source.PDF,
                        "tags": ["PDF", draft.filename],
                        "choices": [
                            {"label": opt, "is_correct": i == dq.correct_index}
                            for i, opt in enumerate(opts)
                        ],
                    }
                )
                dq.imported_question = created
                dq.save(update_fields=["imported_question"])
                if quiz:
                    QuizRepository.attach_question(
                        quiz, created, position=quiz.quiz_questions.count()
                    )
                created_ids.append(created.id)
            draft.status = PdfDraft.Status.IMPORTED
            draft.save(update_fields=["status"])

        return {"imported_count": len(created_ids), "question_ids": created_ids}
