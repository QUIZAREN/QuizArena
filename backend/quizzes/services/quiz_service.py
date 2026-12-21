from django.db import transaction

from quizzes.exceptions import ConflictError, NotFoundError, ValidationDomainError
from quizzes.models import Quiz
from quizzes.repositories.question_repository import QuestionRepository
from quizzes.repositories.quiz_repository import QuizRepository
from quizzes.repositories.timetable_repository import TimetableRepository
from quizzes.services.timetable_service import TimetableService


class QuizService:
    """Business logic for teacher quiz management, scheduling validation, and publication."""

    @staticmethod
    def get_dashboard_summary(teacher_id: str | None = None) -> dict:
        quizzes = list(QuizRepository.list_quizzes(teacher_id=teacher_id))
        questions = list(QuestionRepository.list_questions(teacher_id=teacher_id))
        groups = list(TimetableRepository.list_groups())
        upcoming = list(QuizRepository.list_upcoming_live(teacher_id=teacher_id, limit=5))

        return {
            "stats": {
                "total_quizzes": len(quizzes),
                "published_quizzes": sum(1 for q in quizzes if q.status == Quiz.Status.PUBLISHED),
                "draft_quizzes": sum(1 for q in quizzes if q.status == Quiz.Status.DRAFT),
                "archived_quizzes": sum(1 for q in quizzes if q.status == Quiz.Status.ARCHIVED),
                "live_tests": sum(
                    1
                    for q in quizzes
                    if q.assessment_type == Quiz.AssessmentType.TEST and q.status != Quiz.Status.ARCHIVED
                ),
                "question_bank_count": len(questions),
                "groups_count": len(groups),
            },
            "upcoming_live_tests": upcoming,
        }

    @staticmethod
    def list_quizzes(**filters):
        return QuizRepository.list_quizzes(**filters)

    @staticmethod
    def get_quiz(quiz_id: int) -> Quiz:
        quiz = QuizRepository.get_by_id(quiz_id)
        if not quiz:
            raise NotFoundError("Quiz introuvable.")
        return quiz

    @staticmethod
    def _validate_live_schedule(
        *,
        assessment_type: str,
        status: str,
        group_id: int | None,
        scheduled_start_at,
        duration_minutes: int,
        exclude_quiz_id: int | None = None,
    ) -> None:
        if assessment_type != Quiz.AssessmentType.TEST or status == Quiz.Status.ARCHIVED:
            return
        if not group_id or not scheduled_start_at:
            if status == Quiz.Status.PUBLISHED:
                raise ValidationDomainError(
                    "Un test live doit être associé à un groupe et une date/heure avant publication."
                )
            return

        check = TimetableService.check_availability(
            group_id=group_id,
            target_date=scheduled_start_at.date(),
            start_time=f"{scheduled_start_at.hour:02d}:{scheduled_start_at.minute:02d}",
            duration_minutes=duration_minutes,
            exclude_quiz_id=exclude_quiz_id,
        )
        if not check["available"]:
            raise ConflictError(
                f"Le groupe {check['group']['name']} n’est pas disponible sur ce créneau "
                f"({check['start_time']}–{check['end_time']}). Choisissez un horaire libre proposé.",
                code="group_unavailable",
                details={"availability": check},
            )

    @classmethod
    def create_quiz(cls, data: dict) -> Quiz:
        title = str(data.get("title", "")).strip()
        if not title:
            raise ValidationDomainError("Le titre du quiz est obligatoire.")

        assessment_type = data.get("assessment_type", Quiz.AssessmentType.DEVOIR)
        status = data.get("status", Quiz.Status.DRAFT)
        group = data.get("group")
        group_id = group.id if group else data.get("group_id")
        duration = int(data.get("duration_minutes") or 20)
        scheduled_start_at = data.get("scheduled_start_at")

        if (
            assessment_type == Quiz.AssessmentType.DEVOIR
            and data.get("available_from")
            and data.get("deadline_at")
            and data["available_from"] >= data["deadline_at"]
        ):
            raise ValidationDomainError("La date d’ouverture doit précéder la date limite.")

        cls._validate_live_schedule(
            assessment_type=assessment_type,
            status=status,
            group_id=group_id,
            scheduled_start_at=scheduled_start_at,
            duration_minutes=duration,
        )

        question_ids = data.pop("question_ids", [])
        data.pop("group_id", None)
        if group_id and not group:
            group = TimetableRepository.get_group(int(group_id))
            if not group:
                raise NotFoundError("Groupe introuvable.")
            data["group"] = group

        with transaction.atomic():
            quiz = QuizRepository.create(**data)
            for idx, qid in enumerate(question_ids):
                q = QuestionRepository.get_by_id(int(qid))
                if q:
                    QuizRepository.attach_question(quiz, q, position=idx)
        return QuizRepository.get_by_id(quiz.id)

    @classmethod
    def update_quiz(cls, quiz_id: int, data: dict) -> Quiz:
        quiz = cls.get_quiz(quiz_id)
        assessment_type = data.get("assessment_type", quiz.assessment_type)
        status = data.get("status", quiz.status)
        group_id = data.get("group_id", quiz.group_id)
        if "group" in data:
            group_id = data["group"].id if data["group"] else None
        duration = int(data.get("duration_minutes", quiz.duration_minutes))
        scheduled_start_at = data.get("scheduled_start_at", quiz.scheduled_start_at)

        cls._validate_live_schedule(
            assessment_type=assessment_type,
            status=status,
            group_id=group_id,
            scheduled_start_at=scheduled_start_at,
            duration_minutes=duration,
            exclude_quiz_id=quiz.id,
        )

        if "group_id" in data:
            gid = data.pop("group_id")
            data["group"] = TimetableRepository.get_group(int(gid)) if gid else None

        QuizRepository.update(quiz, **data)
        return QuizRepository.get_by_id(quiz.id)

    @classmethod
    def change_status(cls, quiz_id: int, new_status: str) -> Quiz:
        quiz = cls.get_quiz(quiz_id)
        if new_status not in Quiz.Status.values:
            raise ValidationDomainError("Statut invalide (draft, published, archived).")
        if new_status == Quiz.Status.PUBLISHED:
            if quiz.quiz_questions.count() == 0:
                raise ValidationDomainError(
                    "Ajoutez au moins une question avant de publier ce quiz."
                )
            cls._validate_live_schedule(
                assessment_type=quiz.assessment_type,
                status=new_status,
                group_id=quiz.group_id,
                scheduled_start_at=quiz.scheduled_start_at,
                duration_minutes=quiz.duration_minutes,
                exclude_quiz_id=quiz.id,
            )
        QuizRepository.update(quiz, status=new_status)
        return QuizRepository.get_by_id(quiz.id)

    @classmethod
    def delete_quiz(cls, quiz_id: int) -> None:
        quiz = cls.get_quiz(quiz_id)
        QuizRepository.delete(quiz)

    @classmethod
    def attach_question(
        cls,
        quiz_id: int,
        *,
        question_id: int | None = None,
        new_question_data: dict | None = None,
        points_override=None,
    ):
        quiz = cls.get_quiz(quiz_id)
        if question_id is not None:
            question = QuestionRepository.get_by_id(int(question_id))
            if not question:
                raise NotFoundError("Question introuvable dans la banque.")
        elif new_question_data:
            from quizzes.services.question_service import QuestionService

            question = QuestionService.create_question(new_question_data)
        else:
            raise ValidationDomainError("Fournissez un question_id ou les données d’une nouvelle question.")

        position = quiz.quiz_questions.count()
        QuizRepository.attach_question(quiz, question, position=position, points_override=points_override)
        return QuizRepository.get_by_id(quiz.id)

    @classmethod
    def detach_question(cls, quiz_id: int, question_id: int) -> None:
        cls.get_quiz(quiz_id)
        if not QuizRepository.detach_question(quiz_id, question_id):
            raise NotFoundError("Association question/quiz introuvable.")
