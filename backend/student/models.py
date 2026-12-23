"""Personal student PDF-generated practice quiz models.

Stored in Django's database strictly separate from teacher-created Supabase
Révisions, Devoirs, and Tests. Every record is scoped by the authenticated
student's verified Supabase UUID (`student_id`).
"""

import uuid

from django.db import models


class StudentPdfQuiz(models.Model):
    """A personal practice quiz generated from a student's uploaded PDF via Gemini."""

    class Difficulty(models.TextChoices):
        EASY = "facile", "Facile"
        MEDIUM = "moyen", "Moyen"
        HARD = "difficile", "Difficile"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student_id = models.CharField(max_length=64, db_index=True)
    title = models.CharField(max_length=200)
    filename = models.CharField(max_length=255)
    subject = models.CharField(max_length=100, blank=True, default="")
    page_count = models.PositiveIntegerField(default=1)
    is_scanned = models.BooleanField(default=False)
    difficulty = models.CharField(
        max_length=16, choices=Difficulty.choices, default=Difficulty.MEDIUM
    )
    language = models.CharField(max_length=8, default="fr")
    model_used = models.CharField(max_length=80, default="gemini-3.5-flash-lite")
    questions_data = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["student_id", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.student_id[:8]})"


class StudentPdfAttempt(models.Model):
    """A student's attempt on one of their own personal PDF practice quizzes."""

    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "En cours"
        SUBMITTED = "submitted", "Remis"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    quiz = models.ForeignKey(
        StudentPdfQuiz, on_delete=models.CASCADE, related_name="attempts"
    )
    student_id = models.CharField(max_length=64, db_index=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.IN_PROGRESS
    )
    answers = models.JSONField(default=dict)
    correct_count = models.PositiveIntegerField(null=True, blank=True)
    incorrect_count = models.PositiveIntegerField(null=True, blank=True)
    unanswered_count = models.PositiveIntegerField(null=True, blank=True)
    earned_points = models.PositiveIntegerField(null=True, blank=True)
    total_points = models.PositiveIntegerField(null=True, blank=True)
    score_percent = models.PositiveSmallIntegerField(null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["student_id", "-started_at"]),
        ]

    def __str__(self) -> str:
        return f"Attempt {self.id} ({self.status})"
