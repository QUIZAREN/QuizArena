from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from quizzes.serializers import (
    AvailabilityCheckRequestSerializer,
    QuizSerializer,
    StudentGroupSerializer,
    TimetableSlotSerializer,
)
from quizzes.services.timetable_service import TimetableService


class GroupListView(APIView):
    @extend_schema(tags=["Emploi du temps"], summary="Lister les groupes d’élèves")
    def get(self, request):
        groups = TimetableService.list_groups()
        return Response({"groups": StudentGroupSerializer(groups, many=True).data})


class GroupTimetableView(APIView):
    @extend_schema(tags=["Emploi du temps"], summary="Emploi du temps et tests live d’un groupe")
    def get(self, request, group_id: int):
        data = TimetableService.get_group_timetable(group_id)
        return Response(
            {
                "group": StudentGroupSerializer(data["group"]).data,
                "slots": TimetableSlotSerializer(data["slots"], many=True).data,
                "live_tests": QuizSerializer(data["live_tests"], many=True).data,
            }
        )


class TimetableSlotCreateView(APIView):
    @extend_schema(
        tags=["Emploi du temps"],
        summary="Ajouter un créneau de cours/TP/devoir à l’emploi du temps",
        request=TimetableSlotSerializer,
        responses={201: TimetableSlotSerializer},
    )
    def post(self, request):
        slot = TimetableService.add_slot(
            group_id=int(request.data.get("group", request.data.get("group_id"))),
            day_of_week=int(request.data.get("day_of_week", 1)),
            start_time=str(request.data.get("start_time", "")),
            end_time=str(request.data.get("end_time", "")),
            subject=str(request.data.get("subject", "")),
            room=str(request.data.get("room", "")),
            teacher_name=str(request.data.get("teacher_name", "")),
            slot_type=str(request.data.get("slot_type", "course")),
        )
        return Response({"slot": TimetableSlotSerializer(slot).data}, status=status.HTTP_201_CREATED)


class TimetableSlotDeleteView(APIView):
    @extend_schema(tags=["Emploi du temps"], summary="Supprimer un créneau")
    def delete(self, request, slot_id: int):
        TimetableService.delete_slot(slot_id)
        return Response({"ok": True})


class CheckAvailabilityView(APIView):
    @extend_schema(
        tags=["Emploi du temps"],
        summary="Vérifier la disponibilité d’un groupe et proposer d’autres horaires si occupé",
        request=AvailabilityCheckRequestSerializer,
        responses={200: dict},
    )
    def post(self, request):
        serializer = AvailabilityCheckRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        vd = serializer.validated_data
        result = TimetableService.check_availability(
            group_id=vd["group_id"],
            target_date=vd["date"],
            start_time=vd["start_time"],
            duration_minutes=vd["duration_minutes"],
            exclude_quiz_id=vd.get("exclude_quiz_id"),
        )
        return Response(result)
