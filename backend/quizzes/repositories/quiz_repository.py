from django.db.models import Count, Q, QuerySet

from quizzes.models import Question, Quiz, QuizQuestion


class QuizRepository:
    """Data access layer for Quiz and QuizQuestion models."""

    @staticmethod
    def list_quizzes(
        *,
        teacher_id: str | None = None,
        status: str | None = None,
        assessment_type: str | None = None,
        search: str | None = None,
    ) -> QuerySet[Quiz]:
        qs = Quiz.objects.select_related("group").annotate(question_count=Count("quiz_questions"))
        if teacher_id:
            qs = qs.filter(teacher_id=teacher_id)
        if status and status != "all":
            qs = qs.filter(status=status)
        if assessment_type and assessment_type != "all":
            qs = qs.filter(assessment_type=assessment_type)
        if search:
            qs = qs.filter(
                Q(title__icontains=search)
                | Q(subject__icontains=search)
                | Q(description__icontains=search)
            )
        return qs.order_by("-updated_at", "-id")

    @staticmethod
    def get_by_id(quiz_id: int) -> Quiz | None:
        return (
            Quiz.objects.select_related("group")
            .prefetch_related("quiz_questions__question__choices")
            .annotate(question_count=Count("quiz_questions"))
            .filter(id=quiz_id)
            .first()
        )

    @staticmethod
    def create(**fields) -> Quiz:
        return Quiz.objects.create(**fields)

    @staticmethod
    def update(quiz: Quiz, **fields) -> Quiz:
        for key, value in fields.items():
            setattr(quiz, key, value)
        quiz.save()
        return quiz

    @staticmethod
    def delete(quiz: Quiz) -> None:
        quiz.delete()

    @staticmethod
    def attach_question(
        quiz: Quiz, question: Question, *, position: int, points_override=None
    ) -> QuizQuestion:
        link, _ = QuizQuestion.objects.get_or_create(
            quiz=quiz,
            question=question,
            defaults={"position": position, "points_override": points_override},
        )
        return link

    @staticmethod
    def detach_question(quiz_id: int, question_id: int) -> bool:
        deleted, _ = QuizQuestion.objects.filter(quiz_id=quiz_id, question_id=question_id).delete()
        return deleted > 0

    @staticmethod
    def list_scheduled_for_group_date(group_id: int, target_date, exclude_quiz_id: int | None = None):
        qs = Quiz.objects.filter(
            group_id=group_id,
            assessment_type=Quiz.AssessmentType.TEST,
            scheduled_start_at__date=target_date,
        ).exclude(status=Quiz.Status.ARCHIVED)
        if exclude_quiz_id:
            qs = qs.exclude(id=exclude_quiz_id)
        return qs.order_by("scheduled_start_at")

    @staticmethod
    def list_upcoming_live(teacher_id: str | None = None, limit: int = 10):
        qs = Quiz.objects.select_related("group").filter(
            assessment_type=Quiz.AssessmentType.TEST,
            scheduled_start_at__isnull=False,
        ).exclude(status=Quiz.Status.ARCHIVED)
        if teacher_id:
            qs = qs.filter(teacher_id=teacher_id)
        return qs.annotate(question_count=Count("quiz_questions")).order_by("scheduled_start_at")[:limit]
