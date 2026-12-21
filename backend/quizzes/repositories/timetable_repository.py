from quizzes.models import StudentGroup, TimetableSlot


class TimetableRepository:
    """Data access layer for student groups and weekly timetable slots."""

    @staticmethod
    def list_groups():
        return StudentGroup.objects.all().order_by("name")

    @staticmethod
    def get_group(group_id: int) -> StudentGroup | None:
        return StudentGroup.objects.filter(id=group_id).first()

    @staticmethod
    def list_slots(group_id: int, day_of_week: int | None = None):
        qs = TimetableSlot.objects.filter(group_id=group_id)
        if day_of_week is not None:
            qs = qs.filter(day_of_week=day_of_week)
        return qs.order_by("day_of_week", "start_time")

    @staticmethod
    def get_slot(slot_id: int) -> TimetableSlot | None:
        return TimetableSlot.objects.filter(id=slot_id).first()

    @staticmethod
    def create_slot(**fields) -> TimetableSlot:
        return TimetableSlot.objects.create(**fields)

    @staticmethod
    def delete_slot(slot: TimetableSlot) -> None:
        slot.delete()
