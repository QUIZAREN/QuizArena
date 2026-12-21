from django.urls import path

from quizzes.views.dashboard_views import DashboardView, HealthView
from quizzes.views.opentdb_views import (
    OpenTriviaCategoriesView,
    OpenTriviaFetchView,
    OpenTriviaImportView,
)
from quizzes.views.pdf_views import (
    PdfDraftDetailView,
    PdfDraftImportView,
    PdfDraftListView,
    PdfDraftQuestionDetailView,
    PdfGenerateView,
)
from quizzes.views.question_views import (
    QuestionDetailView,
    QuestionExportView,
    QuestionImportView,
    QuestionListCreateView,
)
from quizzes.views.quiz_views import (
    QuizDetailView,
    QuizListCreateView,
    QuizQuestionDeleteView,
    QuizQuestionsView,
    QuizStatusView,
)
from quizzes.views.timetable_views import (
    CheckAvailabilityView,
    GroupListView,
    GroupTimetableView,
    TimetableSlotCreateView,
    TimetableSlotDeleteView,
)

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("dashboard/", DashboardView.as_view(), name="dashboard"),
    # Timetable & student group availability
    path("groups/", GroupListView.as_view(), name="group-list"),
    path("groups/<int:group_id>/timetable/", GroupTimetableView.as_view(), name="group-timetable"),
    path("timetable/slots/", TimetableSlotCreateView.as_view(), name="slot-create"),
    path("timetable/slots/<int:slot_id>/", TimetableSlotDeleteView.as_view(), name="slot-delete"),
    path("timetable/check-availability/", CheckAvailabilityView.as_view(), name="check-availability"),
    # Teacher Quiz CRUD & Publication
    path("quizzes/", QuizListCreateView.as_view(), name="quiz-list-create"),
    path("quizzes/<int:quiz_id>/", QuizDetailView.as_view(), name="quiz-detail"),
    path("quizzes/<int:quiz_id>/status/", QuizStatusView.as_view(), name="quiz-status"),
    path("quizzes/<int:quiz_id>/questions/", QuizQuestionsView.as_view(), name="quiz-questions"),
    path(
        "quizzes/<int:quiz_id>/questions/<int:question_id>/",
        QuizQuestionDeleteView.as_view(),
        name="quiz-question-delete",
    ),
    # Question Bank CRUD & CSV/JSON Import/Export
    path("questions/", QuestionListCreateView.as_view(), name="question-list-create"),
    path("questions/import/", QuestionImportView.as_view(), name="question-import"),
    path("questions/export/", QuestionExportView.as_view(), name="question-export"),
    path("questions/<int:question_id>/", QuestionDetailView.as_view(), name="question-detail"),
    # Open Trivia DB integration
    path("opentdb/categories/", OpenTriviaCategoriesView.as_view(), name="opentdb-categories"),
    path("opentdb/fetch/", OpenTriviaFetchView.as_view(), name="opentdb-fetch"),
    path("opentdb/import/", OpenTriviaImportView.as_view(), name="opentdb-import"),
    # PDF course generation & human review workflow
    path("pdf/drafts/", PdfDraftListView.as_view(), name="pdf-draft-list"),
    path("pdf/generate/", PdfGenerateView.as_view(), name="pdf-generate"),
    path("pdf/drafts/<int:draft_id>/", PdfDraftDetailView.as_view(), name="pdf-draft-detail"),
    path("pdf/drafts/<int:draft_id>/import/", PdfDraftImportView.as_view(), name="pdf-draft-import"),
    path(
        "pdf/draft-questions/<int:dq_id>/",
        PdfDraftQuestionDetailView.as_view(),
        name="pdf-draft-question-detail",
    ),
]
