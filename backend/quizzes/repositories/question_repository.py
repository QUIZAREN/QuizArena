from django.db.models import Q, QuerySet

from quizzes.models import Choice, Question


class QuestionRepository:
    """Data access layer for reusable Question bank and Choice models."""

    @staticmethod
    def list_questions(
        *,
        teacher_id: str | None = None,
        subject: str | None = None,
        difficulty: str | None = None,
        source: str | None = None,
        search: str | None = None,
    ) -> QuerySet[Question]:
        qs = Question.objects.prefetch_related("choices")
        if teacher_id:
            qs = qs.filter(teacher_id=teacher_id)
        if subject and subject != "Toutes":
            qs = qs.filter(subject=subject)
        if difficulty and difficulty != "Toutes":
            qs = qs.filter(difficulty=difficulty)
        if source and source != "Toutes":
            qs = qs.filter(source=source)
        if search:
            qs = qs.filter(
                Q(prompt__icontains=search)
                | Q(explanation__icontains=search)
                | Q(choices__label__icontains=search)
            ).distinct()
        return qs.order_by("-updated_at", "-id")

    @staticmethod
    def get_by_id(question_id: int) -> Question | None:
        return Question.objects.prefetch_related("choices").filter(id=question_id).first()

    @staticmethod
    def create_with_choices(*, choices_data: list[dict], **fields) -> Question:
        question = Question.objects.create(**fields)
        Choice.objects.bulk_create(
            [
                Choice(
                    question=question,
                    label=c["label"],
                    is_correct=bool(c.get("is_correct")),
                    position=idx,
                )
                for idx, c in enumerate(choices_data)
            ]
        )
        return Question.objects.prefetch_related("choices").get(id=question.id)

    @staticmethod
    def update_with_choices(question: Question, *, choices_data: list[dict] | None = None, **fields) -> Question:
        for key, value in fields.items():
            setattr(question, key, value)
        question.save()
        if choices_data is not None:
            question.choices.all().delete()
            Choice.objects.bulk_create(
                [
                    Choice(
                        question=question,
                        label=c["label"],
                        is_correct=bool(c.get("is_correct")),
                        position=idx,
                    )
                    for idx, c in enumerate(choices_data)
                ]
            )
        return Question.objects.prefetch_related("choices").get(id=question.id)

    @staticmethod
    def delete(question: Question) -> None:
        question.delete()
