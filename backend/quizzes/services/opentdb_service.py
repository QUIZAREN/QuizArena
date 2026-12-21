import html
import random

import requests
from django.db import transaction

from quizzes.exceptions import ExternalServiceError, ValidationDomainError
from quizzes.models import Question
from quizzes.services.question_service import QuestionService

FALLBACK_CATEGORIES = [
    {"id": 9, "name": "Culture générale"},
    {"id": 17, "name": "Sciences et nature"},
    {"id": 18, "name": "Informatique"},
    {"id": 19, "name": "Mathématiques"},
    {"id": 22, "name": "Géographie"},
    {"id": 23, "name": "Histoire"},
    {"id": 10, "name": "Littérature"},
]

DIFFICULTY_MAP = {
    "easy": Question.Difficulty.EASY,
    "medium": Question.Difficulty.MEDIUM,
    "hard": Question.Difficulty.HARD,
}


class OpenTriviaService:
    """Integration service for fetching and importing external questions from Open Trivia DB."""

    BASE_URL = "https://opentdb.com"

    @classmethod
    def get_categories(cls) -> dict:
        try:
            resp = requests.get(f"{cls.BASE_URL}/api_category.php", timeout=5)
            resp.raise_for_status()
            data = resp.json()
            cats = data.get("trivia_categories") or []
            if cats:
                return {
                    "live": True,
                    "categories": [
                        {"id": int(c["id"]), "name": html.unescape(c["name"])} for c in cats
                    ],
                }
        except Exception:
            pass
        return {"live": False, "categories": FALLBACK_CATEGORIES}

    @classmethod
    def fetch_questions(
        cls,
        *,
        amount: int = 5,
        category_id: str | int | None = None,
        difficulty: str | None = None,
        question_type: str = "multiple",
        default_subject: str = "Culture générale",
    ) -> dict:
        safe_amount = max(1, min(20, int(amount or 5)))
        params = {"amount": safe_amount}
        if category_id:
            params["category"] = int(category_id)
        if difficulty in ("easy", "medium", "hard"):
            params["difficulty"] = difficulty
        elif difficulty in ("facile", "moyen", "difficile"):
            reverse = {"facile": "easy", "moyen": "medium", "difficile": "hard"}
            params["difficulty"] = reverse[difficulty]
        if question_type in ("multiple", "boolean"):
            params["type"] = question_type

        try:
            resp = requests.get(f"{cls.BASE_URL}/api.php", params=params, timeout=8)
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:
            raise ExternalServiceError(
                f"Impossible de contacter Open Trivia DB : {exc}"
            ) from exc

        code = data.get("response_code")
        if code != 0:
            messages = {
                1: "Pas assez de questions disponibles pour ces critères.",
                2: "Paramètres de requête Open Trivia DB invalides.",
                5: "Limite de requêtes atteinte. Réessayez dans quelques secondes.",
            }
            raise ExternalServiceError(messages.get(code, "Réponse Open Trivia DB invalide."))

        results = []
        for item in data.get("results", []):
            correct = html.unescape(item["correct_answer"])
            incorrect = [html.unescape(a) for a in item.get("incorrect_answers", [])]
            if item.get("type") == "boolean":
                options = ["True", "False"]
            else:
                options = [correct, *incorrect]
                random.shuffle(options)
            correct_idx = options.index(correct) if correct in options else 0
            diff = DIFFICULTY_MAP.get(item.get("difficulty", "medium"), Question.Difficulty.MEDIUM)
            cat_name = html.unescape(item.get("category", ""))

            results.append(
                {
                    "prompt": html.unescape(item["question"]),
                    "options": options,
                    "correct_index": correct_idx,
                    "expected_answer": correct,
                    "subject": default_subject or cat_name,
                    "category": cat_name,
                    "difficulty": diff,
                    "points": 3 if diff == "difficile" else 2 if diff == "moyen" else 1,
                    "explanation": f"Source : Open Trivia DB ({cat_name}).",
                }
            )

        return {"live": True, "questions": results}

    @staticmethod
    def import_selected(questions_data: list[dict], teacher_id: str = "demo-teacher") -> dict:
        if not questions_data:
            raise ValidationDomainError("Sélectionnez au moins une question à importer.")
        created_ids: list[int] = []
        with transaction.atomic():
            for q in questions_data:
                options = [str(o).strip() for o in q.get("options", []) if str(o).strip()]
                if not str(q.get("prompt", "")).strip() or len(options) < 2:
                    continue
                correct_idx = max(0, min(len(options) - 1, int(q.get("correct_index", 0))))
                created = QuestionService.create_question(
                    {
                        "teacher_id": teacher_id,
                        "prompt": q["prompt"],
                        "subject": q.get("subject", "Culture générale"),
                        "difficulty": q.get("difficulty", Question.Difficulty.MEDIUM),
                        "points": q.get("points", 2),
                        "explanation": q.get("explanation", ""),
                        "source": Question.Source.OPENTDB,
                        "tags": [q["category"]] if q.get("category") else ["Open Trivia DB"],
                        "choices": [
                            {"label": opt, "is_correct": i == correct_idx}
                            for i, opt in enumerate(options)
                        ],
                    }
                )
                created_ids.append(created.id)
        return {"imported_count": len(created_ids), "question_ids": created_ids}
