import json

from django.http import HttpResponse
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import (
    ImportQuestionsSerializer,
    QuestionSerializer,
    QuestionWriteSerializer,
)
from quizzes.services.csv_json_service import CsvJsonService
from quizzes.services.question_service import QuestionService


class QuestionListCreateView(APIView):
    @extend_schema(
        tags=["Banque de questions"],
        summary="Lister et filtrer la banque de questions réutilisable",
        responses={200: QuestionSerializer(many=True)},
    )
    def get(self, request):
        questions = QuestionService.list_questions(
            teacher_id=request.query_params.get("teacher_id") or None,
            subject=request.query_params.get("subject") or None,
            difficulty=request.query_params.get("difficulty") or None,
            source=request.query_params.get("source") or None,
            search=request.query_params.get("q") or None,
        )
        return Response({"questions": QuestionSerializer(questions, many=True).data})

    @extend_schema(
        tags=["Banque de questions"],
        summary="Créer une question avec choix, bonne réponse et barème",
        request=QuestionWriteSerializer,
        responses={201: QuestionSerializer},
    )
    def post(self, request):
        serializer = QuestionWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = QuestionService.create_question(dict(serializer.validated_data))
        return Response({"question": QuestionSerializer(question).data}, status=status.HTTP_201_CREATED)


class QuestionDetailView(APIView):
    @extend_schema(tags=["Banque de questions"], summary="Détail d’une question")
    def get(self, request, question_id: int):
        question = QuestionService.get_question(question_id)
        return Response({"question": QuestionSerializer(question).data})

    @extend_schema(tags=["Banque de questions"], summary="Modifier une question", request=QuestionWriteSerializer)
    def put(self, request, question_id: int):
        serializer = QuestionWriteSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        question = QuestionService.update_question(question_id, dict(serializer.validated_data))
        return Response({"question": QuestionSerializer(question).data})

    def patch(self, request, question_id: int):
        return self.put(request, question_id)

    @extend_schema(tags=["Banque de questions"], summary="Supprimer une question")
    def delete(self, request, question_id: int):
        QuestionService.delete_question(question_id)
        return Response({"ok": True})


class QuestionImportView(APIView):
    @extend_schema(
        tags=["Import / Export"],
        summary="Importer des questions depuis CSV ou JSON",
        request=ImportQuestionsSerializer,
        responses={201: dict, 422: dict},
    )
    def post(self, request):
        serializer = ImportQuestionsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        result = CsvJsonService.import_questions(
            file_format=vd["format"],
            content=vd["content"],
            default_subject=vd.get("default_subject", "Mathématiques"),
            teacher_id=vd.get("teacher_id", "demo-teacher"),
        )
        return Response(result, status=status.HTTP_201_CREATED)


class QuestionExportView(APIView):
    @extend_schema(
        tags=["Import / Export"],
        summary="Exporter la banque de questions en CSV ou JSON (?format=csv|json)",
    )
    def get(self, request):
        fmt = (request.query_params.get("format") or "csv").lower()
        questions = QuestionService.list_questions(
            teacher_id=request.query_params.get("teacher_id") or None,
            subject=request.query_params.get("subject") or None,
            difficulty=request.query_params.get("difficulty") or None,
            search=request.query_params.get("q") or None,
        )
        if fmt == "json":
            payload = CsvJsonService.export_json(questions)
            resp = HttpResponse(
                json.dumps(payload, ensure_ascii=False, indent=2),
                content_type="application/json; charset=utf-8",
            )
            resp["Content-Disposition"] = 'attachment; filename="banque-questions-quizarena.json"'
            return resp

        csv_text = CsvJsonService.export_csv(questions)
        resp = HttpResponse(csv_text, content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="banque-questions-quizarena.csv"'
        return resp
