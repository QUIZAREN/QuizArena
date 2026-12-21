from quizzes.models import PdfDraft, PdfDraftQuestion


class PdfDraftRepository:
    """Data access layer for PDF-generated draft question batches."""

    @staticmethod
    def list_drafts(teacher_id: str | None = None):
        qs = PdfDraft.objects.prefetch_related("questions")
        if teacher_id:
            qs = qs.filter(teacher_id=teacher_id)
        return qs.order_by("-id")

    @staticmethod
    def get_draft(draft_id: int) -> PdfDraft | None:
        return PdfDraft.objects.prefetch_related("questions").filter(id=draft_id).first()

    @staticmethod
    def create_draft_with_questions(*, questions_data: list[dict], **meta) -> PdfDraft:
        draft = PdfDraft.objects.create(**meta)
        PdfDraftQuestion.objects.bulk_create(
            [
                PdfDraftQuestion(
                    draft=draft,
                    prompt=q["prompt"],
                    options=q["options"],
                    correct_index=q["correct_index"],
                    difficulty=q.get("difficulty", "moyen"),
                    points=q.get("points", 2),
                    explanation=q.get("explanation", ""),
                    confidence=q.get("confidence", "Moyenne"),
                    validated=False,
                )
                for q in questions_data
            ]
        )
        return PdfDraft.objects.prefetch_related("questions").get(id=draft.id)

    @staticmethod
    def get_draft_question(dq_id: int) -> PdfDraftQuestion | None:
        return PdfDraftQuestion.objects.select_related("draft").filter(id=dq_id).first()

    @staticmethod
    def update_draft_question(dq: PdfDraftQuestion, **fields) -> PdfDraftQuestion:
        for key, value in fields.items():
            setattr(dq, key, value)
        dq.save()
        return dq

    @staticmethod
    def delete_draft_question(dq: PdfDraftQuestion) -> None:
        dq.delete()
