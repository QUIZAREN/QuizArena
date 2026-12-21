from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import QuizSerializer
from quizzes.services.quiz_service import QuizService


class HealthView(APIView):
    @extend_schema(tags=["Santé"], summary="Vérifier le statut de l’API Django")
    def get(self, request):
        return Response({"ok": True, "framework": "Django REST Framework", "docs": "/docs"})


class DashboardView(APIView):
    @extend_schema(tags=["Tableau de bord"], summary="Résumé de gestion des quiz enseignant")
    def get(self, request):
        teacher_id = request.query_params.get("teacher_id") or None
        summary = QuizService.get_dashboard_summary(teacher_id=teacher_id)
        return Response(
            {
                "stats": summary["stats"],
                "upcoming_live_tests": QuizSerializer(summary["upcoming_live_tests"], many=True).data,
            }
        )
