from quizzes.exceptions import NotFoundError, ValidationDomainError
from quizzes.models import Question
from quizzes.repositories.question_repository import QuestionRepository


class QuestionService:
    """Business logic for creating, validating, and organizing the reusable question bank."""

    @staticmethod
    def _validate_choices(choices: list[dict]) -> list[dict]:
        cleaned = [
            {"label": str(c.get("label", "")).strip(), "is_correct": bool(c.get("is_correct"))}
            for c in choices
            if str(c.get("label", "")).strip()
        ]
        if len(cleaned) < 2:
            raise ValidationDomainError("Au moins 2 choix de réponse non vides sont requis.")
        if not any(c["is_correct"] for c in cleaned):
            raise ValidationDomainError("Veuillez désigner au moins une bonne réponse.")
        return cleaned

    @staticmethod
    def list_questions(**filters):
        return QuestionRepository.list_questions(**filters)

    @staticmethod
    def get_question(question_id: int) -> Question:
        q = QuestionRepository.get_by_id(question_id)
        if not q:
            raise NotFoundError("Question introuvable.")
        return q

    @classmethod
    def create_question(cls, data: dict) -> Question:
        prompt = str(data.get("prompt", "")).strip()
        if not prompt:
            raise ValidationDomainError("L’énoncé de la question est obligatoire.")
        choices = cls._validate_choices(data.get("choices", []))
        points = float(data.get("points", 2))
        if points <= 0:
            raise ValidationDomainError("Le nombre de points doit être strictement positif.")
        neg_points = float(data.get("negative_points", 0))
        if neg_points < 0:
            raise ValidationDomainError("La pénalité ne peut pas être négative.")

        return QuestionRepository.create_with_choices(
            teacher_id=data.get("teacher_id", "demo-teacher"),
            prompt=prompt,
            subject=str(data.get("subject", "Mathématiques")).strip(),
            difficulty=data.get("difficulty", Question.Difficulty.MEDIUM),
            points=points,
            negative_points=neg_points,
            explanation=str(data.get("explanation", "")).strip(),
            source=data.get("source", Question.Source.MANUAL),
            tags=list(data.get("tags", [])),
            choices_data=choices,
        )

    @classmethod
    def update_question(cls, question_id: int, data: dict) -> Question:
        question = cls.get_question(question_id)
        fields = {}
        for key in ("prompt", "subject", "difficulty", "points", "negative_points", "explanation", "tags"):
            if key in data:
                fields[key] = data[key]
        choices_data = None
        if "choices" in data:
            choices_data = cls._validate_choices(data["choices"])
        if "points" in fields and float(fields["points"]) <= 0:
            raise ValidationDomainError("Le nombre de points doit être strictement positif.")
        return QuestionRepository.update_with_choices(question, choices_data=choices_data, **fields)

    @classmethod
    def delete_question(cls, question_id: int) -> None:
        question = cls.get_question(question_id)
        QuestionRepository.delete(question)
