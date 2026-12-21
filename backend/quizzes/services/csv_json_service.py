import csv
import io
import json

from django.db import transaction

from quizzes.exceptions import ValidationDomainError
from quizzes.models import Question
from quizzes.services.question_service import QuestionService


def _normalize_difficulty(value: str) -> str:
    s = str(value or "").strip().lower()
    if s in ("facile", "easy"):
        return Question.Difficulty.EASY
    if s in ("difficile", "hard"):
        return Question.Difficulty.HARD
    return Question.Difficulty.MEDIUM


class CsvJsonService:
    """Import and export reusable question bank items in CSV or JSON format."""

    @staticmethod
    def _normalize_item(raw: dict, default_subject: str, row_num: int) -> dict:
        prompt = str(raw.get("question") or raw.get("prompt") or raw.get("text") or "").strip()
        if not prompt:
            raise ValueError(f"Ligne {row_num} : énoncé manquant.")

        if isinstance(raw.get("options"), list):
            options = [str(o).strip() for o in raw["options"] if str(o).strip()]
        elif isinstance(raw.get("choices"), list):
            options = [
                str(c["label"] if isinstance(c, dict) else c).strip()
                for c in raw["choices"]
                if str(c["label"] if isinstance(c, dict) else c).strip()
            ]
        else:
            options = [
                str(raw.get(f"reponse_{i}", "")).strip()
                for i in range(1, 7)
                if str(raw.get(f"reponse_{i}", "")).strip()
            ]

        if len(options) < 2:
            raise ValueError(f"Ligne {row_num} : au moins 2 choix de réponse sont requis.")

        correct_idx = 0
        if isinstance(raw.get("choices"), list) and any(
            isinstance(c, dict) and c.get("is_correct") for c in raw["choices"]
        ):
            correct_idx = next(
                (i for i, c in enumerate(raw["choices"]) if isinstance(c, dict) and c.get("is_correct")),
                0,
            )
        elif raw.get("correct_index") not in (None, ""):
            correct_idx = int(raw["correct_index"])
        elif raw.get("correctIndex") not in (None, ""):
            correct_idx = int(raw["correctIndex"])
        elif raw.get("bonne_reponse") not in (None, ""):
            val = str(raw["bonne_reponse"]).strip()
            if val.isdigit():
                n = int(val)
                correct_idx = n - 1 if 1 <= n <= len(options) else 0
            else:
                correct_idx = next(
                    (i for i, o in enumerate(options) if o.lower() == val.lower()), 0
                )

        if not (0 <= correct_idx < len(options)):
            raise ValueError(f"Ligne {row_num} : indice de bonne réponse invalide.")

        points_raw = raw.get("points")
        points = float(points_raw) if points_raw not in (None, "") and float(points_raw) > 0 else 1.0
        neg_raw = raw.get("negative_points", raw.get("penalite", 0))
        neg_points = max(0.0, float(neg_raw or 0))
        subject = str(raw.get("matiere") or raw.get("subject") or default_subject).strip()
        explanation = str(raw.get("explication") or raw.get("explanation") or "").strip()
        difficulty = _normalize_difficulty(raw.get("difficulte") or raw.get("difficulty") or "moyen")

        tags_raw = raw.get("tags", [])
        if isinstance(tags_raw, str):
            tags = [t.strip() for t in tags_raw.split(",") if t.strip()]
        elif isinstance(tags_raw, list):
            tags = [str(t).strip() for t in tags_raw if str(t).strip()]
        else:
            tags = []

        return {
            "prompt": prompt,
            "subject": subject,
            "difficulty": difficulty,
            "points": points,
            "negative_points": neg_points,
            "explanation": explanation,
            "tags": tags,
            "choices": [{"label": opt, "is_correct": i == correct_idx} for i, opt in enumerate(options)],
        }

    @classmethod
    def import_questions(
        cls,
        *,
        file_format: str,
        content: str,
        default_subject: str = "Mathématiques",
        teacher_id: str = "demo-teacher",
    ) -> dict:
        cleaned = str(content or "").lstrip("\ufeff").strip()
        if not cleaned:
            raise ValidationDomainError("Le contenu importé est vide.")

        fmt = file_format.lower()
        valid_items: list[dict] = []
        errors: list[str] = []

        if fmt == "json":
            try:
                parsed = json.loads(cleaned)
            except json.JSONDecodeError as exc:
                raise ValidationDomainError(f"JSON invalide : {exc.msg}") from exc
            rows = parsed if isinstance(parsed, list) else parsed.get("questions") if isinstance(parsed, dict) else None
            if not isinstance(rows, list):
                raise ValidationDomainError("Le JSON doit contenir un tableau de questions.")
            for idx, item in enumerate(rows, start=1):
                try:
                    valid_items.append(cls._normalize_item(item, default_subject, idx))
                except (ValueError, TypeError) as exc:
                    errors.append(str(exc))
            source = Question.Source.IMPORT_JSON
        elif fmt == "csv":
            first_line = cleaned.splitlines()[0]
            delimiter = ";" if first_line.count(";") >= first_line.count(",") else ","
            reader = csv.DictReader(io.StringIO(cleaned), delimiter=delimiter)
            for idx, row in enumerate(reader, start=2):
                normalized_row = {str(k or "").strip().lower(): v for k, v in row.items()}
                try:
                    valid_items.append(cls._normalize_item(normalized_row, default_subject, idx))
                except (ValueError, TypeError) as exc:
                    errors.append(str(exc))
            source = Question.Source.IMPORT_CSV
        else:
            raise ValidationDomainError("Format non supporté. Utilisez 'csv' ou 'json'.")

        if not valid_items:
            raise ValidationDomainError(
                errors[0] if errors else "Aucune question valide trouvée dans le fichier.",
                details={"errors": errors},
            )

        created_ids: list[int] = []
        with transaction.atomic():
            for item in valid_items:
                q = QuestionService.create_question(
                    {**item, "source": source, "teacher_id": teacher_id}
                )
                created_ids.append(q.id)

        return {
            "imported_count": len(created_ids),
            "error_count": len(errors),
            "errors": errors,
            "question_ids": created_ids,
        }

    @staticmethod
    def export_csv(questions) -> str:
        output = io.StringIO()
        output.write("\ufeff")
        writer = csv.writer(output, delimiter=";")
        writer.writerow(
            [
                "question",
                "reponse_1",
                "reponse_2",
                "reponse_3",
                "reponse_4",
                "bonne_reponse",
                "matiere",
                "difficulte",
                "points",
                "penalite",
                "explication",
                "source",
            ]
        )
        for q in questions:
            choices = list(q.choices.all())
            labels = [c.label for c in choices]
            correct_pos = next((i + 1 for i, c in enumerate(choices) if c.is_correct), 1)
            writer.writerow(
                [
                    q.prompt,
                    labels[0] if len(labels) > 0 else "",
                    labels[1] if len(labels) > 1 else "",
                    labels[2] if len(labels) > 2 else "",
                    labels[3] if len(labels) > 3 else "",
                    correct_pos,
                    q.subject,
                    q.get_difficulty_display(),
                    float(q.points),
                    float(q.negative_points),
                    q.explanation,
                    q.get_source_display(),
                ]
            )
        return output.getvalue()

    @staticmethod
    def export_json(questions) -> dict:
        items = []
        for q in questions:
            choices = list(q.choices.all())
            correct_idx = next((i for i, c in enumerate(choices) if c.is_correct), 0)
            items.append(
                {
                    "id": q.id,
                    "prompt": q.prompt,
                    "options": [c.label for c in choices],
                    "correct_index": correct_idx,
                    "subject": q.subject,
                    "difficulty": q.difficulty,
                    "points": float(q.points),
                    "negative_points": float(q.negative_points),
                    "explanation": q.explanation,
                    "source": q.source,
                    "tags": q.tags,
                }
            )
        return {"count": len(items), "questions": items}
