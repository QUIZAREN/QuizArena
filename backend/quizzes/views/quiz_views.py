from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import (
    AttachQuestionSerializer,
    QuizDetailSerializer,
    QuizSerializer,
    QuizStatusSerializer,
    QuizWriteSerializer,
)
from quizzes.services.quiz_service import QuizService


class QuizListCreateView(APIView):
    @extend_schema(tags=["Quiz"], summary="Lister les quiz", responses={200: QuizSerializer(many=True)})
    def get(self, request):
        quizzes = QuizService.list_quizzes(
            teacher_id=request.query_params.get("teacher_id") or None,
            status=request.query_params.get("status") or None,
            assessment_type=request.query_params.get("assessment_type") or None,
            search=request.query_params.get("q") or None,
        )
        return Response({"quizzes": QuizSerializer(quizzes, many=True).data})

    @extend_schema(
        tags=["Quiz"],
        summary="Créer un quiz (vérifie la disponibilité si Test live)",
        request=QuizWriteSerializer,
        responses={201: QuizDetailSerializer, 409: dict, 422: dict},
    )
    def post(self, request):
        serializer = QuizWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        quiz = QuizService.create_quiz(dict(serializer.validated_data))
        return Response({"quiz": QuizDetailSerializer(quiz).data}, status=status.HTTP_201_CREATED)


class QuizDetailView(APIView):
    @extend_schema(tags=["Quiz"], summary="Détail d’un quiz avec ses questions", responses={200: QuizDetailSerializer})
    def get(self, request, quiz_id: int):
        quiz = QuizService.get_quiz(quiz_id)
        return Response({"quiz": QuizDetailSerializer(quiz).data})

    @extend_schema(
        tags=["Quiz"],
        summary="Modifier un quiz",
        request=QuizWriteSerializer,
        responses={200: QuizDetailSerializer, 409: dict},
    )
    def put(self, request, quiz_id: int):
        serializer = QuizWriteSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        quiz = QuizService.update_quiz(quiz_id, dict(serializer.validated_data))
        return Response({"quiz": QuizDetailSerializer(quiz).data})

    def patch(self, request, quiz_id: int):
        return self.put(request, quiz_id)

    @extend_schema(tags=["Quiz"], summary="Supprimer un quiz", responses={200: dict})
    def delete(self, request, quiz_id: int):
        QuizService.delete_quiz(quiz_id)
        return Response({"ok": True})


class QuizStatusView(APIView):
    @extend_schema(
        tags=["Quiz"],
        summary="Publier, archiver ou repasser un quiz en brouillon",
        request=QuizStatusSerializer,
        responses={200: QuizDetailSerializer, 409: dict, 422: dict},
    )
    def patch(self, request, quiz_id: int):
        serializer = QuizStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        quiz = QuizService.change_status(quiz_id, serializer.validated_data["status"])
        return Response({"quiz": QuizDetailSerializer(quiz).data})


class QuizQuestionsView(APIView):
    @extend_schema(
        tags=["Quiz"],
        summary="Associer une question de la banque ou créer et lier une nouvelle question",
        request=AttachQuestionSerializer,
        responses={201: QuizDetailSerializer},
    )
    def post(self, request, quiz_id: int):
        serializer = AttachQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        quiz = QuizService.attach_question(
            quiz_id,
            question_id=vd.get("question_id"),
            new_question_data=dict(vd["question"]) if vd.get("question") else None,
            points_override=vd.get("points_override"),
        )
        return Response({"quiz": QuizDetailSerializer(quiz).data}, status=status.HTTP_201_CREATED)


class QuizQuestionDeleteView(APIView):
    @extend_schema(tags=["Quiz"], summary="Retirer une question d’un quiz (conservée dans la banque)")
    def delete(self, request, quiz_id: int, question_id: int):
        QuizService.detach_question(quiz_id, question_id)
        return Response({"ok": True})
