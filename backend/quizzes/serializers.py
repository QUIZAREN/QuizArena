from rest_framework import serializers

from quizzes.models import (
    Choice,
    PdfDraft,
    PdfDraftQuestion,
    Question,
    Quiz,
    StudentGroup,
    TimetableSlot,
)
from quizzes.services.timetable_service import DAY_LABELS


class StudentGroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentGroup
        fields = ["id", "name", "grade_level", "student_count"]


class TimetableSlotSerializer(serializers.ModelSerializer):
    day_label = serializers.SerializerMethodField()

    class Meta:
        model = TimetableSlot
        fields = [
            "id",
            "group",
            "day_of_week",
            "day_label",
            "start_time",
            "end_time",
            "subject",
            "room",
            "teacher_name",
            "slot_type",
        ]

    def get_day_label(self, obj) -> str:
        return DAY_LABELS.get(obj.day_of_week, "")


class AvailabilityCheckRequestSerializer(serializers.Serializer):
    group_id = serializers.IntegerField()
    date = serializers.DateField()
    start_time = serializers.CharField(max_length=5, help_text="HH:MM")
    duration_minutes = serializers.IntegerField(min_value=1, max_value=360, default=20)
    exclude_quiz_id = serializers.IntegerField(required=False, allow_null=True)


class ChoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Choice
        fields = ["id", "label", "is_correct", "position"]
        read_only_fields = ["id"]


class ChoiceInputSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=500)
    is_correct = serializers.BooleanField(default=False)


class QuestionSerializer(serializers.ModelSerializer):
    choices = ChoiceSerializer(many=True, read_only=True)
    expected_answer = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = [
            "id",
            "teacher_id",
            "prompt",
            "subject",
            "difficulty",
            "points",
            "negative_points",
            "explanation",
            "source",
            "tags",
            "choices",
            "expected_answer",
            "created_at",
            "updated_at",
        ]

    def get_expected_answer(self, obj) -> str:
        correct = next((c for c in obj.choices.all() if c.is_correct), None)
        return correct.label if correct else ""


class QuestionWriteSerializer(serializers.Serializer):
    teacher_id = serializers.CharField(required=False, default="demo-teacher")
    prompt = serializers.CharField()
    subject = serializers.CharField(max_length=100, default="Mathématiques")
    difficulty = serializers.ChoiceField(
        choices=Question.Difficulty.values, default=Question.Difficulty.MEDIUM
    )
    points = serializers.DecimalField(max_digits=6, decimal_places=2, default=2)
    negative_points = serializers.DecimalField(max_digits=6, decimal_places=2, default=0)
    explanation = serializers.CharField(required=False, allow_blank=True, default="")
    source = serializers.ChoiceField(
        choices=Question.Source.values, required=False, default=Question.Source.MANUAL
    )
    tags = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    choices = ChoiceInputSerializer(many=True)


class QuizSerializer(serializers.ModelSerializer):
    group_name = serializers.SerializerMethodField()
    question_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Quiz
        fields = [
            "id",
            "teacher_id",
            "title",
            "description",
            "subject",
            "grade_level",
            "group",
            "group_name",
            "assessment_type",
            "status",
            "available_from",
            "deadline_at",
            "scheduled_start_at",
            "duration_minutes",
            "points_per_question_default",
            "negative_marking",
            "passing_score_percent",
            "max_attempts",
            "show_correction",
            "shuffle_questions",
            "question_count",
            "created_at",
            "updated_at",
        ]

    def get_group_name(self, obj) -> str | None:
        return obj.group.name if obj.group else None


class QuizDetailSerializer(QuizSerializer):
    questions = serializers.SerializerMethodField()

    class Meta(QuizSerializer.Meta):
        fields = [*QuizSerializer.Meta.fields, "questions"]

    def get_questions(self, obj):
        items = []
        for link in obj.quiz_questions.select_related("question").prefetch_related("question__choices").all():
            data = QuestionSerializer(link.question).data
            data["position"] = link.position
            data["points_override"] = float(link.points_override) if link.points_override is not None else None
            items.append(data)
        return items


class QuizWriteSerializer(serializers.Serializer):
    teacher_id = serializers.CharField(required=False, default="demo-teacher")
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    subject = serializers.CharField(max_length=100, default="Mathématiques")
    grade_level = serializers.CharField(max_length=40, default="5e")
    group_id = serializers.IntegerField(required=False, allow_null=True)
    assessment_type = serializers.ChoiceField(
        choices=Quiz.AssessmentType.values, default=Quiz.AssessmentType.DEVOIR
    )
    status = serializers.ChoiceField(choices=Quiz.Status.values, default=Quiz.Status.DRAFT)
    available_from = serializers.DateTimeField(required=False, allow_null=True)
    deadline_at = serializers.DateTimeField(required=False, allow_null=True)
    scheduled_start_at = serializers.DateTimeField(required=False, allow_null=True)
    duration_minutes = serializers.IntegerField(min_value=1, max_value=360, default=20)
    points_per_question_default = serializers.DecimalField(max_digits=6, decimal_places=2, default=2)
    negative_marking = serializers.DecimalField(max_digits=6, decimal_places=2, default=0)
    passing_score_percent = serializers.IntegerField(min_value=0, max_value=100, default=50)
    max_attempts = serializers.IntegerField(min_value=1, max_value=20, default=1)
    show_correction = serializers.BooleanField(default=True)
    shuffle_questions = serializers.BooleanField(default=False)
    question_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False, default=list
    )


class QuizStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Quiz.Status.values)


class AttachQuestionSerializer(serializers.Serializer):
    question_id = serializers.IntegerField(required=False)
    points_override = serializers.DecimalField(
        max_digits=6, decimal_places=2, required=False, allow_null=True
    )
    question = QuestionWriteSerializer(required=False)


class ImportQuestionsSerializer(serializers.Serializer):
    format = serializers.ChoiceField(choices=["csv", "json"], default="csv")
    content = serializers.CharField()
    default_subject = serializers.CharField(required=False, default="Mathématiques")
    teacher_id = serializers.CharField(required=False, default="demo-teacher")


class OpenTriviaFetchSerializer(serializers.Serializer):
    amount = serializers.IntegerField(min_value=1, max_value=20, default=5)
    category_id = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    difficulty = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    type = serializers.ChoiceField(choices=["multiple", "boolean"], default="multiple")
    subject = serializers.CharField(required=False, default="Culture générale")


class OpenTriviaImportSerializer(serializers.Serializer):
    teacher_id = serializers.CharField(required=False, default="demo-teacher")
    questions = serializers.ListField(child=serializers.DictField())


class PdfDraftQuestionSerializer(serializers.ModelSerializer):
    expected_answer = serializers.SerializerMethodField()

    class Meta:
        model = PdfDraftQuestion
        fields = [
            "id",
            "draft",
            "prompt",
            "options",
            "correct_index",
            "expected_answer",
            "difficulty",
            "points",
            "explanation",
            "confidence",
            "validated",
            "imported_question",
        ]

    def get_expected_answer(self, obj) -> str:
        opts = obj.options or []
        if 0 <= obj.correct_index < len(opts):
            return str(opts[obj.correct_index])
        return ""


class PdfDraftSerializer(serializers.ModelSerializer):
    questions = PdfDraftQuestionSerializer(many=True, read_only=True)
    total_questions = serializers.SerializerMethodField()
    validated_count = serializers.SerializerMethodField()

    class Meta:
        model = PdfDraft
        fields = [
            "id",
            "teacher_id",
            "filename",
            "subject",
            "page_count",
            "analysis_engine",
            "extracted_chars",
            "status",
            "total_questions",
            "validated_count",
            "created_at",
            "questions",
        ]

    def get_total_questions(self, obj) -> int:
        return obj.questions.count()

    def get_validated_count(self, obj) -> int:
        return obj.questions.filter(validated=True).count()
