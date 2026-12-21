from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import OpenTriviaFetchSerializer, OpenTriviaImportSerializer
from quizzes.services.opentdb_service import OpenTriviaService


class OpenTriviaCategoriesView(APIView):
    @extend_schema(tags=["Open Trivia DB"], summary="Récupérer les catégories Open Trivia DB")
    def get(self, request):
        return Response(OpenTriviaService.get_categories())


class OpenTriviaFetchView(APIView):
    @extend_schema(
        tags=["Open Trivia DB"],
        summary="Interroger l’API Open Trivia DB pour récupérer des questions externes",
        request=OpenTriviaFetchSerializer,
    )
    def post(self, request):
        serializer = OpenTriviaFetchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        result = OpenTriviaService.fetch_questions(
            amount=vd["amount"],
            category_id=vd.get("category_id"),
            difficulty=vd.get("difficulty"),
            question_type=vd["type"],
            default_subject=vd.get("subject", "Culture générale"),
        )
        return Response(result)


class OpenTriviaImportView(APIView):
    @extend_schema(
        tags=["Open Trivia DB"],
        summary="Importer les questions sélectionnées et relues dans la banque",
        request=OpenTriviaImportSerializer,
        responses={201: dict},
    )
    def post(self, request):
        serializer = OpenTriviaImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        result = OpenTriviaService.import_selected(
            vd["questions"], teacher_id=vd.get("teacher_id", "demo-teacher")
        )
        return Response(result, status=status.HTTP_201_CREATED)
