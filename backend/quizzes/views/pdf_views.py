from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import PdfDraftQuestionSerializer, PdfDraftSerializer
from quizzes.services.pdf_service import PdfQuestionService


class PdfDraftListView(APIView):
    @extend_schema(tags=["PDF / IA"], summary="Lister les lots de questions générées depuis un PDF")
    def get(self, request):
        drafts = PdfQuestionService.list_drafts(
            teacher_id=request.query_params.get("teacher_id") or None
        )
        return Response({"drafts": PdfDraftSerializer(drafts, many=True).data})


class PdfGenerateView(APIView):
    @extend_schema(
        tags=["PDF / IA"],
        summary="Générer des brouillons de questions à partir d’un PDF (Gemini API ou extracteur pypdf local)",
        responses={201: PdfDraftSerializer},
    )
    def post(self, request):
        uploaded = request.FILES.get("file")
        subject = str(request.data.get("subject", "Mathématiques"))
        target_count = int(request.data.get("target_count", 4))
        teacher_id = str(request.data.get("teacher_id", "demo-teacher"))
        difficulty = str(request.data.get("difficulty", "moyen")).strip().lower()
        if difficulty not in ("facile", "moyen", "difficile"):
            difficulty = "moyen"

        if uploaded:
            file_bytes = uploaded.read()
            filename = uploaded.name
        else:
            raw_text = str(request.data.get("raw_text", "")).strip()
            filename = str(request.data.get("filename", "extrait-cours.txt"))
            file_bytes = raw_text.encode("utf-8")

        draft = PdfQuestionService.generate_draft(
            file_bytes=file_bytes,
            filename=filename,
            subject=subject,
            target_count=target_count,
            teacher_id=teacher_id,
            difficulty=difficulty,
        )
        return Response({"draft": PdfDraftSerializer(draft).data}, status=status.HTTP_201_CREATED)


class PdfDraftDetailView(APIView):
    @extend_schema(tags=["PDF / IA"], summary="Détail d’un lot PDF et de ses brouillons")
    def get(self, request, draft_id: int):
        draft = PdfQuestionService.get_draft(draft_id)
        return Response({"draft": PdfDraftSerializer(draft).data})


class PdfDraftQuestionDetailView(APIView):
    @extend_schema(tags=["PDF / IA"], summary="Modifier ou valider une question générée avant import")
    def put(self, request, dq_id: int):
        dq = PdfQuestionService.update_draft_question(dq_id, dict(request.data))
        return Response({"question": PdfDraftQuestionSerializer(dq).data})

    def patch(self, request, dq_id: int):
        return self.put(request, dq_id)

    @extend_schema(tags=["PDF / IA"], summary="Écarter une question brouillon")
    def delete(self, request, dq_id: int):
        PdfQuestionService.delete_draft_question(dq_id)
        return Response({"ok": True})


class PdfDraftImportView(APIView):
    @extend_schema(
        tags=["PDF / IA"],
        summary="Importer les questions validées dans la banque (et optionnellement dans un quiz)",
        responses={201: dict},
    )
    def post(self, request, draft_id: int):
        quiz_id = request.data.get("quiz_id")
        result = PdfQuestionService.import_validated_questions(
            draft_id, quiz_id=int(quiz_id) if quiz_id else None
        )
        return Response(result, status=status.HTTP_201_CREATED)
    