"""Django REST Framework views for the authenticated Student API."""

from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from student.authentication import IsApprovedStudent, SupabaseBearerAuthentication
from student.serializers import (
    HistoryQuerySerializer,
    LeaderboardQuerySerializer,
    QuizListQuerySerializer,
    RecordSmartGuardEventSerializer,
    SaveAnswerSerializer,
)
from student.services import StudentService


class StudentBaseAPIView(APIView):
    """Base view enforcing Supabase Bearer authentication + approved student role."""

    authentication_classes = [SupabaseBearerAuthentication]
    permission_classes = [IsAuthenticated, IsApprovedStudent]


class StudentServerTimeView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève"],
        summary="Récupérer l’horloge serveur autoritative PostgreSQL",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response({"server_now": StudentService.get_server_time(request.user)})


class StudentProfileView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève"],
        summary="Profil de l’élève connecté, progression en niveau et classes",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(StudentService.get_profile(request.user))


class StudentDashboardView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève"],
        summary="Tableau de bord élève (quiz, compteurs par type, progression, historique récent)",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(StudentService.get_dashboard(request.user))


class StudentQuizListView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Quiz"],
        summary="Lister les révisions publiées et les devoirs/tests assignés",
        parameters=[
            OpenApiParameter(
                name="assessment_type",
                type=str,
                enum=["revision", "devoir", "test"],
                required=False,
                description="Filtrer par type d’évaluation.",
            )
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        serializer = QuizListQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        data = StudentService.list_available_quizzes(
            request.user,
            assessment_type=serializer.validated_data.get("assessment_type"),
        )
        return Response(data)


class StudentStartAttemptView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Tentatives"],
        summary="Démarrer ou reprendre une tentative pour un quiz",
        request=None,
        responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT, 409: OpenApiTypes.OBJECT},
    )
    def post(self, request, quiz_id):
        payload = StudentService.start_or_resume_attempt(request.user, str(quiz_id))
        return Response(payload, status=status.HTTP_200_OK)


class StudentAttemptStateView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Tentatives"],
        summary="État autoritatif d’une tentative (questions sans is_correct, minuteurs serveur)",
        responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT},
    )
    def get(self, request, attempt_id):
        return Response(StudentService.get_attempt_state(request.user, str(attempt_id)))


class StudentSaveAnswerView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Tentatives"],
        summary="Enregistrer une réponse (verrouillage et échéances côté serveur)",
        request=SaveAnswerSerializer,
        responses={200: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT, 422: OpenApiTypes.OBJECT},
    )
    def put(self, request, attempt_id):
        serializer = SaveAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = StudentService.save_answer(
            request.user,
            str(attempt_id),
            question_id=str(serializer.validated_data["question_id"]),
            choice_id=(
                str(serializer.validated_data["choice_id"])
                if serializer.validated_data.get("choice_id") is not None
                else None
            ),
        )
        return Response(result)

    @extend_schema(
        tags=["Élève — Tentatives"],
        summary="Enregistrer une réponse (alias POST)",
        request=SaveAnswerSerializer,
        responses={200: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT, 422: OpenApiTypes.OBJECT},
    )
    def post(self, request, attempt_id):
        return self.put(request, attempt_id)


class StudentSubmitAttemptView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Tentatives"],
        summary="Remettre une tentative (notation serveur idempotente ou expiration Devoir)",
        request=None,
        responses={200: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT},
    )
    def post(self, request, attempt_id):
        return Response(StudentService.submit_attempt(request.user, str(attempt_id)))


class StudentAttemptResultsView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Résultats"],
        summary="Résultats synthétiques d’une tentative remise ou expirée",
        responses={200: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT, 409: OpenApiTypes.OBJECT},
    )
    def get(self, request, attempt_id):
        return Response(StudentService.get_attempt_results(request.user, str(attempt_id)))


class StudentAttemptCorrectionView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Résultats"],
        summary="Correction détaillée (uniquement après remise et si show_correction = true)",
        responses={200: OpenApiTypes.OBJECT, 403: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT},
    )
    def get(self, request, attempt_id):
        return Response(StudentService.get_attempt_correction(request.user, str(attempt_id)))


class StudentSmartGuardEventView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — SmartGuard"],
        summary="Journaliser un événement SmartGuard (idempotent, désactivé pour Révision)",
        request=RecordSmartGuardEventSerializer,
        responses={200: OpenApiTypes.OBJECT, 404: OpenApiTypes.OBJECT, 422: OpenApiTypes.OBJECT},
    )
    def post(self, request, attempt_id):
        serializer = RecordSmartGuardEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = StudentService.record_smartguard_event(
            request.user,
            str(attempt_id),
            dict(serializer.validated_data),
        )
        return Response(result, status=status.HTTP_200_OK)


class StudentHistoryView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Performances"],
        summary="Historique des tentatives terminées (remises et expirées)",
        parameters=[
            OpenApiParameter(
                name="status",
                type=str,
                enum=["submitted", "expired"],
                required=False,
            ),
            OpenApiParameter(
                name="assessment_type",
                type=str,
                enum=["revision", "devoir", "test"],
                required=False,
            ),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        serializer = HistoryQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        data = StudentService.get_history(
            request.user,
            status_filter=serializer.validated_data.get("status"),
            assessment_type=serializer.validated_data.get("assessment_type"),
        )
        return Response(data)


class StudentPerformancesView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Performances"],
        summary="Statistiques personnelles, répartition /20, priorités par matière et niveau",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(StudentService.get_performances(request.user))


class StudentLeaderboardView(StudentBaseAPIView):
    @extend_schema(
        tags=["Élève — Performances"],
        summary="Classement des classes partagées (sans e-mail ni détail privé)",
        parameters=[
            OpenApiParameter(
                name="class_id",
                type=str,
                required=False,
                description="UUID d’une classe pour filtrer le classement.",
            )
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        serializer = LeaderboardQuerySerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        class_id = serializer.validated_data.get("class_id")
        data = StudentService.get_leaderboard(
            request.user,
            class_id=str(class_id) if class_id else None,
        )
        return Response(data)
