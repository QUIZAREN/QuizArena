from datetime import date, datetime, time, timedelta, timezone

from quizzes.exceptions import NotFoundError, ValidationDomainError
from quizzes.models import Quiz, StudentGroup, TimetableSlot
from quizzes.repositories.quiz_repository import QuizRepository
from quizzes.repositories.timetable_repository import TimetableRepository

DAY_LABELS = {
    1: "Lundi",
    2: "Mardi",
    3: "Mercredi",
    4: "Jeudi",
    5: "Vendredi",
    6: "Samedi",
    7: "Dimanche",
}


def parse_hhmm(value: str) -> int:
    try:
        parts = str(value).strip().split(":")
        hour, minute = int(parts[0]), int(parts[1])
        if not (0 <= hour <= 23 and 0 <= minute <= 59):
            raise ValueError
        return hour * 60 + minute
    except Exception as exc:
        raise ValidationDomainError(f"Heure invalide ({value}). Format attendu : HH:MM.") from exc


def format_minutes(total_minutes: int) -> str:
    clamped = max(0, min(23 * 60 + 59, int(total_minutes)))
    return f"{clamped // 60:02d}:{clamped % 60:02d}"


def _overlaps(start_a: int, end_a: int, start_b: int, end_b: int) -> bool:
    return start_a < end_b and start_b < end_a


class TimetableService:
    """Business logic for group timetables and live test availability checking."""

    @staticmethod
    def list_groups():
        return TimetableRepository.list_groups()

    @staticmethod
    def get_group_timetable(group_id: int) -> dict:
        group = TimetableRepository.get_group(group_id)
        if not group:
            raise NotFoundError("Groupe introuvable.")
        slots = list(TimetableRepository.list_slots(group.id))
        live_tests = list(
            Quiz.objects.filter(
                group_id=group.id,
                assessment_type=Quiz.AssessmentType.TEST,
                scheduled_start_at__isnull=False,
            )
            .exclude(status=Quiz.Status.ARCHIVED)
            .order_by("scheduled_start_at")
        )
        return {"group": group, "slots": slots, "live_tests": live_tests}

    @staticmethod
    def add_slot(
        *,
        group_id: int,
        day_of_week: int,
        start_time: str,
        end_time: str,
        subject: str,
        room: str = "",
        teacher_name: str = "",
        slot_type: str = TimetableSlot.SlotType.COURSE,
    ) -> TimetableSlot:
        group = TimetableRepository.get_group(group_id)
        if not group:
            raise NotFoundError("Groupe introuvable.")
        if not (1 <= day_of_week <= 6):
            raise ValidationDomainError("Le jour doit être compris entre 1 (Lundi) et 6 (Samedi).")
        start_min = parse_hhmm(start_time)
        end_min = parse_hhmm(end_time)
        if start_min >= end_min:
            raise ValidationDomainError("L’heure de fin doit être postérieure à l’heure de début.")
        return TimetableRepository.create_slot(
            group=group,
            day_of_week=day_of_week,
            start_time=format_minutes(start_min),
            end_time=format_minutes(end_min),
            subject=subject.strip(),
            room=room.strip(),
            teacher_name=teacher_name.strip(),
            slot_type=slot_type,
        )

    @staticmethod
    def delete_slot(slot_id: int) -> None:
        slot = TimetableRepository.get_slot(slot_id)
        if not slot:
            raise NotFoundError("Créneau introuvable.")
        TimetableRepository.delete_slot(slot)

    @classmethod
    def check_availability(
        cls,
        *,
        group_id: int,
        target_date: date,
        start_time: str,
        duration_minutes: int,
        exclude_quiz_id: int | None = None,
    ) -> dict:
        group: StudentGroup | None = TimetableRepository.get_group(group_id)
        if not group:
            raise NotFoundError("Groupe introuvable.")
        if duration_minutes <= 0 or duration_minutes > 360:
            raise ValidationDomainError("La durée doit être comprise entre 1 et 360 minutes.")

        start_min = parse_hhmm(start_time)
        end_min = start_min + duration_minutes
        iso_weekday = target_date.isoweekday()

        if iso_weekday == 7:
            next_day = target_date + timedelta(days=1)
            suggested = cls._find_free_slots_on_date(group.id, next_day, duration_minutes, exclude_quiz_id)
            return {
                "group": {"id": group.id, "name": group.name, "grade_level": group.grade_level},
                "date": target_date.isoformat(),
                "day_of_week": 7,
                "day_label": DAY_LABELS[7],
                "start_time": format_minutes(start_min),
                "end_time": format_minutes(end_min),
                "duration_minutes": duration_minutes,
                "available": False,
                "conflicts": [
                    {
                        "kind": "weekend",
                        "title": "Dimanche — établissement fermé",
                        "start_time": "00:00",
                        "end_time": "23:59",
                        "detail": "Aucun test live ne peut être programmé le dimanche.",
                    }
                ],
                "suggested_slots": suggested,
            }

        busy_intervals, conflicts = cls._collect_conflicts(
            group_id=group.id,
            target_date=target_date,
            start_min=start_min,
            end_min=end_min,
            exclude_quiz_id=exclude_quiz_id,
        )

        suggested = cls._suggest_from_intervals(target_date, busy_intervals, duration_minutes)
        if not suggested and conflicts:
            # Look at the next 2 weekdays if the requested day is completely full
            for delta in range(1, 4):
                cand = target_date + timedelta(days=delta)
                if cand.isoweekday() == 7:
                    continue
                extra = cls._find_free_slots_on_date(group.id, cand, duration_minutes, exclude_quiz_id)
                if extra:
                    suggested = extra
                    break

        return {
            "group": {"id": group.id, "name": group.name, "grade_level": group.grade_level},
            "date": target_date.isoformat(),
            "day_of_week": iso_weekday,
            "day_label": DAY_LABELS[iso_weekday],
            "start_time": format_minutes(start_min),
            "end_time": format_minutes(end_min),
            "duration_minutes": duration_minutes,
            "available": len(conflicts) == 0,
            "conflicts": conflicts,
            "suggested_slots": suggested,
        }

    @staticmethod
    def _collect_conflicts(
        *,
        group_id: int,
        target_date: date,
        start_min: int,
        end_min: int,
        exclude_quiz_id: int | None = None,
    ) -> tuple[list[tuple[int, int]], list[dict]]:
        weekday = target_date.isoweekday()
        slots = TimetableRepository.list_slots(group_id, day_of_week=weekday)
        quizzes = QuizRepository.list_scheduled_for_group_date(
            group_id, target_date, exclude_quiz_id=exclude_quiz_id
        )

        busy_intervals: list[tuple[int, int]] = []
        conflicts: list[dict] = []

        for slot in slots:
            s = parse_hhmm(slot.start_time)
            e = parse_hhmm(slot.end_time)
            busy_intervals.append((s, e))
            if _overlaps(start_min, end_min, s, e):
                detail = " · ".join(filter(None, [slot.room, slot.teacher_name])) or "Cours planifié"
                conflicts.append(
                    {
                        "kind": slot.slot_type,
                        "id": slot.id,
                        "title": slot.subject,
                        "start_time": slot.start_time,
                        "end_time": slot.end_time,
                        "detail": detail,
                    }
                )

        for quiz in quizzes:
            if not quiz.scheduled_start_at:
                continue
            dt = quiz.scheduled_start_at
            s = dt.hour * 60 + dt.minute
            e = s + max(10, int(quiz.duration_minutes or 20))
            busy_intervals.append((s, e))
            if _overlaps(start_min, end_min, s, e):
                conflicts.append(
                    {
                        "kind": "live_test",
                        "id": quiz.id,
                        "title": f"Test live : {quiz.title}",
                        "start_time": format_minutes(s),
                        "end_time": format_minutes(e),
                        "detail": f"{quiz.subject} · {quiz.get_status_display()}",
                    }
                )

        return busy_intervals, conflicts

    @staticmethod
    def _suggest_from_intervals(
        target_date: date,
        busy_intervals: list[tuple[int, int]],
        duration_minutes: int,
        limit: int = 5,
    ) -> list[dict]:
        suggestions: list[dict] = []
        day_start = 8 * 60
        day_end = 18 * 60
        for t in range(day_start, day_end - duration_minutes + 1, 30):
            # Avoid lunch break 12:00-13:30
            if 12 * 60 <= t < 13 * 60 + 30:
                continue
            cand_end = t + duration_minutes
            if not any(_overlaps(t, cand_end, b_start, b_end) for b_start, b_end in busy_intervals):
                start_str = format_minutes(t)
                end_str = format_minutes(cand_end)
                suggestions.append(
                    {
                        "date": target_date.isoformat(),
                        "day_label": DAY_LABELS[target_date.isoweekday()],
                        "start_time": start_str,
                        "end_time": end_str,
                        "scheduled_start_at": datetime.combine(
                            target_date,
                            time(hour=t // 60, minute=t % 60),
                            tzinfo=timezone.utc,
                        ).isoformat(),
                    }
                )
                if len(suggestions) >= limit:
                    break
        return suggestions

    @classmethod
    def _find_free_slots_on_date(
        cls,
        group_id: int,
        target_date: date,
        duration_minutes: int,
        exclude_quiz_id: int | None = None,
    ) -> list[dict]:
        busy, _ = cls._collect_conflicts(
            group_id=group_id,
            target_date=target_date,
            start_min=-1,
            end_min=-1,
            exclude_quiz_id=exclude_quiz_id,
        )
        return cls._suggest_from_intervals(target_date, busy, duration_minutes)
