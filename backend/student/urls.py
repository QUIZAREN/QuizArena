from django.urls import path

from student.views import (
    StudentAttemptCorrectionView,
    StudentAttemptResultsView,
    StudentAttemptStateView,
    StudentDashboardView,
    StudentHistoryView,
    StudentLeaderboardView,
    StudentPdfCorrectionView,
    StudentPdfQuizDetailView,
    StudentPdfQuizGenerateView,
    StudentPdfQuizListView,
    StudentPdfSaveAnswerView,
    StudentPdfStartAttemptView,
    StudentPdfSubmitAttemptView,
    StudentPerformancesView,
    StudentProfileView,
    StudentQuizListView,
    StudentSaveAnswerView,
    StudentServerTimeView,
    StudentSmartGuardEventView,
    StudentStartAttemptView,
    StudentSubmitAttemptView,
)

urlpatterns = [
    path("server-time/", StudentServerTimeView.as_view(), name="student-server-time"),
    path("profile/", StudentProfileView.as_view(), name="student-profile"),
    path("dashboard/", StudentDashboardView.as_view(), name="student-dashboard"),
    # Available quizzes & starting/resuming attempts
    path("quizzes/", StudentQuizListView.as_view(), name="student-quiz-list"),
    path(
        "quizzes/<uuid:quiz_id>/attempts/",
        StudentStartAttemptView.as_view(),
        name="student-start-attempt",
    ),
    # Attempt execution, answers, submission, results, correction & SmartGuard
    path(
        "attempts/<uuid:attempt_id>/",
        StudentAttemptStateView.as_view(),
        name="student-attempt-state",
    ),
    path(
        "attempts/<uuid:attempt_id>/answers/",
        StudentSaveAnswerView.as_view(),
        name="student-save-answer",
    ),
    path(
        "attempts/<uuid:attempt_id>/submit/",
        StudentSubmitAttemptView.as_view(),
        name="student-submit-attempt",
    ),
    path(
        "attempts/<uuid:attempt_id>/results/",
        StudentAttemptResultsView.as_view(),
        name="student-attempt-results",
    ),
    path(
        "attempts/<uuid:attempt_id>/correction/",
        StudentAttemptCorrectionView.as_view(),
        name="student-attempt-correction",
    ),
    path(
        "attempts/<uuid:attempt_id>/smartguard-events/",
        StudentSmartGuardEventView.as_view(),
        name="student-smartguard-event",
    ),
    # History, performances & gamification
    path("history/", StudentHistoryView.as_view(), name="student-history"),
    path("performances/", StudentPerformancesView.as_view(), name="student-performances"),
    path("leaderboard/", StudentLeaderboardView.as_view(), name="student-leaderboard"),
    # Personal Gemini PDF-generated practice quizzes (isolated per student)
    path("pdf-quizzes/", StudentPdfQuizListView.as_view(), name="student-pdf-quiz-list"),
    path(
        "pdf-quizzes/generate/",
        StudentPdfQuizGenerateView.as_view(),
        name="student-pdf-quiz-generate",
    ),
    path(
        "pdf-quizzes/<uuid:quiz_id>/",
        StudentPdfQuizDetailView.as_view(),
        name="student-pdf-quiz-detail",
    ),
    path(
        "pdf-quizzes/<uuid:quiz_id>/attempts/",
        StudentPdfStartAttemptView.as_view(),
        name="student-pdf-start-attempt",
    ),
    path(
        "pdf-attempts/<uuid:attempt_id>/answers/",
        StudentPdfSaveAnswerView.as_view(),
        name="student-pdf-save-answer",
    ),
    path(
        "pdf-attempts/<uuid:attempt_id>/submit/",
        StudentPdfSubmitAttemptView.as_view(),
        name="student-pdf-submit-attempt",
    ),
    path(
        "pdf-attempts/<uuid:attempt_id>/correction/",
        StudentPdfCorrectionView.as_view(),
        name="student-pdf-correction",
    ),
]
