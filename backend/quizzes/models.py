from django.db import models


class StudentGroup(models.Model):
    """Student group / class whose timetable is checked before scheduling live tests."""

    name = models.CharField(max_length=80, unique=True)
    grade_level = models.CharField(max_length=40, default="5e")
    student_count = models.PositiveIntegerField(default=25)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.grade_level})"


class TimetableSlot(models.Model):
    """Weekly timetable slot (course, lab, or exam) for a student group."""

    class SlotType(models.TextChoices):
        COURSE = "course", "Cours"
        LAB = "lab", "TP / Labo"
        EXAM = "exam", "Devoir surveillé"

    group = models.ForeignKey(StudentGroup, on_delete=models.CASCADE, related_name="slots")
    day_of_week = models.PositiveSmallIntegerField(help_text="1=Lundi .. 6=Samedi")
    start_time = models.CharField(max_length=5, help_text="HH:MM")
    end_time = models.CharField(max_length=5, help_text="HH:MM")
    subject = models.CharField(max_length=100)
    room = models.CharField(max_length=60, blank=True, default="")
    teacher_name = models.CharField(max_length=100, blank=True, default="")
    slot_type = models.CharField(max_length=16, choices=SlotType.choices, default=SlotType.COURSE)

    class Meta:
        ordering = ["day_of_week", "start_time"]

    def __str__(self) -> str:
        return f"{self.group.name} J{self.day_of_week} {self.start_time}-{self.end_time} {self.subject}"


class Quiz(models.Model):
    """Teacher-managed quiz matching QuizArena v2 canonical types (revision/devoir/test)."""

    class AssessmentType(models.TextChoices):
        REVISION = "revision", "Révision"
        DEVOIR = "devoir", "Devoir"
        TEST = "test", "Test live"

    class Status(models.TextChoices):
        DRAFT = "draft", "Brouillon"
        PUBLISHED = "published", "Publié"
        ARCHIVED = "archived", "Archivé"

    teacher_id = models.CharField(max_length=120, default="demo-teacher", db_index=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    subject = models.CharField(max_length=100, default="Mathématiques")
    grade_level = models.CharField(max_length=40, default="5e")
    group = models.ForeignKey(
        StudentGroup, on_delete=models.SET_NULL, null=True, blank=True, related_name="quizzes"
    )
    assessment_type = models.CharField(
        max_length=20, choices=AssessmentType.choices, default=AssessmentType.DEVOIR
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    available_from = models.DateTimeField(null=True, blank=True)
    deadline_at = models.DateTimeField(null=True, blank=True)
    scheduled_start_at = models.DateTimeField(null=True, blank=True)
    duration_minutes = models.PositiveIntegerField(default=20)
    points_per_question_default = models.DecimalField(max_digits=6, decimal_places=2, default=2)
    negative_marking = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    passing_score_percent = models.PositiveSmallIntegerField(default=50)
    max_attempts = models.PositiveSmallIntegerField(default=1)
    show_correction = models.BooleanField(default=True)
    shuffle_questions = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return f"{self.title} ({self.get_assessment_type_display()})"


class Question(models.Model):
    """Reusable question stored in the teacher's question bank."""

    class Difficulty(models.TextChoices):
        EASY = "facile", "Facile"
        MEDIUM = "moyen", "Moyen"
        HARD = "difficile", "Difficile"

    class Source(models.TextChoices):
        MANUAL = "manuelle", "Manuelle"
        LIBRARY = "bibliotheque", "Bibliothèque"
        IMPORT_CSV = "import_csv", "Import CSV"
        IMPORT_JSON = "import_json", "Import JSON"
        OPENTDB = "opentdb", "Open Trivia DB"
        PDF = "pdf", "PDF"

    teacher_id = models.CharField(max_length=120, default="demo-teacher", db_index=True)
    prompt = models.TextField()
    subject = models.CharField(max_length=100, default="Mathématiques")
    difficulty = models.CharField(
        max_length=16, choices=Difficulty.choices, default=Difficulty.MEDIUM
    )
    points = models.DecimalField(max_digits=6, decimal_places=2, default=2)
    negative_points = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    explanation = models.TextField(blank=True, default="")
    source = models.CharField(max_length=24, choices=Source.choices, default=Source.MANUAL)
    tags = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return self.prompt[:60]


class Choice(models.Model):
    """Answer choice belonging to a Question."""

    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="choices")
    label = models.CharField(max_length=500)
    is_correct = models.BooleanField(default=False)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self) -> str:
        return f"{self.label} ({'OK' if self.is_correct else 'KO'})"


class QuizQuestion(models.Model):
    """Association between Quiz and reusable Question bank entries."""

    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name="quiz_questions")
    question = models.ForeignKey(
        Question, on_delete=models.CASCADE, related_name="quiz_links"
    )
    position = models.PositiveIntegerField(default=0)
    points_override = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ["position", "id"]
        unique_together = [("quiz", "question")]


class PdfDraft(models.Model):
    """Batch of draft questions extracted from a PDF course material before teacher validation."""

    class Status(models.TextChoices):
        REVIEW = "review", "En relecture"
        IMPORTED = "imported", "Importé"

    teacher_id = models.CharField(max_length=120, default="demo-teacher", db_index=True)
    filename = models.CharField(max_length=255)
    subject = models.CharField(max_length=100, default="Mathématiques")
    page_count = models.PositiveIntegerField(default=1)
    analysis_engine = models.CharField(max_length=60, default="local-pdf-extractor")
    extracted_chars = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.REVIEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]


class PdfDraftQuestion(models.Model):
    """Single generated question awaiting review, edit, validation, and import."""

    draft = models.ForeignKey(PdfDraft, on_delete=models.CASCADE, related_name="questions")
    prompt = models.TextField()
    options = models.JSONField(default=list)
    correct_index = models.PositiveSmallIntegerField(default=0)
    difficulty = models.CharField(
        max_length=16, choices=Question.Difficulty.choices, default=Question.Difficulty.MEDIUM
    )
    points = models.DecimalField(max_digits=6, decimal_places=2, default=2)
    explanation = models.TextField(blank=True, default="")
    confidence = models.CharField(max_length=24, default="Moyenne")
    validated = models.BooleanField(default=False)
    imported_question = models.ForeignKey(
        Question, on_delete=models.SET_NULL, null=True, blank=True, related_name="origin_drafts"
    )

    class Meta:
        ordering = ["id"]
