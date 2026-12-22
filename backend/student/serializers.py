"""Strict input serializers for the Student REST API.

Security invariant:
No serializer ever accepts ``student_id``, ``score_percent``, ``earned_points``,
``total_points``, or ``is_correct`` from the frontend. All identity comes from
the verified Supabase Bearer token and all grading happens inside PostgreSQL.
"""

from rest_framework import serializers

ASSESSMENT_TYPES = ("revision", "devoir", "test")
FINISHED_ATTEMPT_STATUSES = ("submitted", "expired")
SMARTGUARD_EVENT_TYPES = (
    "clipboard_copy",
    "clipboard_paste",
    "clipboard_cut",
    "context_menu",
    "restricted_shortcut",
    "tab_hidden",
    "window_blur",
    "fullscreen_exit",
)
SMARTGUARD_CATEGORIES = ("preventive", "behavioral")
SMARTGUARD_OUTCOMES = ("blocked", "detected")
SMARTGUARD_STAGES = ("quiz", "confirm")


class QuizListQuerySerializer(serializers.Serializer):
    assessment_type = serializers.ChoiceField(choices=ASSESSMENT_TYPES, required=False)


class HistoryQuerySerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=FINISHED_ATTEMPT_STATUSES, required=False)
    assessment_type = serializers.ChoiceField(choices=ASSESSMENT_TYPES, required=False)


class LeaderboardQuerySerializer(serializers.Serializer):
    class_id = serializers.UUIDField(required=False, allow_null=True)


class SaveAnswerSerializer(serializers.Serializer):
    question_id = serializers.UUIDField()
    choice_id = serializers.UUIDField(allow_null=True, required=False, default=None)


class RecordSmartGuardEventSerializer(serializers.Serializer):
    """Matches the 8-argument ``record_smartguard_event`` RPC (migrations 000007/000008)."""

    client_event_id = serializers.CharField(max_length=200, allow_blank=False, trim_whitespace=True)
    event_type = serializers.ChoiceField(choices=SMARTGUARD_EVENT_TYPES)
    category = serializers.ChoiceField(choices=SMARTGUARD_CATEGORIES, required=False)
    outcome = serializers.ChoiceField(choices=SMARTGUARD_OUTCOMES, required=False)
    quiz_stage = serializers.ChoiceField(choices=SMARTGUARD_STAGES)
    elapsed_quiz_seconds = serializers.IntegerField(min_value=0)
    question_id = serializers.UUIDField(required=False, allow_null=True, default=None)

    def validate(self, attrs):
        # Migration 000008 reclassifies authoritatively on the server from event_type;
        # provide consistent defaults if the client omits category/outcome.
        is_behavioral = attrs["event_type"] in ("window_blur", "tab_hidden", "fullscreen_exit")
        attrs.setdefault("category", "behavioral" if is_behavioral else "preventive")
        attrs.setdefault("outcome", "detected" if is_behavioral else "blocked")
        return attrs
