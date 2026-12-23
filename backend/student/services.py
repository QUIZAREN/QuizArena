"""Student domain service layer backed strictly by Supabase RLS & RPCs.

No business rule duplicated against PostgreSQL:
- Quiz access & assignment enforcement -> ``list_student_quizzes`` & RLS
- Attempt creation/resume/timing/expiration -> ``start_or_resume_attempt``, ``get_attempt_state``
- Answer locking & validation -> ``save_attempt_answer``
- Grading, points recomputation & duplicate-grading protection -> ``submit_attempt``
- Correction gating (``submitted`` + ``show_correction``) -> ``get_attempt_correction``
- SmartGuard behavioral-only penalty tracking -> ``record_smartguard_event`` (8-arg RPC)
- Leaderboard privacy scoping -> ``get_leaderboard``
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from quizzes.exceptions import ConflictError
from student.authentication import SupabaseUser
from student.supabase_client import SupabaseClient

POINTS_PER_LEVEL = 100
SUBJECT_IMPROVEMENT_THRESHOLD = 75
TEST_EARLY_OPEN_MINUTES = 15
TEST_COUNTDOWN_SECONDS = 3
TEST_QUESTION_DURATION_SECONDS = 25
TEST_DUE_SOON_HOURS = 24
DEVOIR_URGENT_HOURS = 24
DEVOIR_DUE_SOON_HOURS = 72

SCORE_BANDS = (
    ("0–9", 0, 49),
    ("10–11", 50, 59),
    ("12–13", 60, 69),
    ("14–15", 70, 79),
    ("16–20", 80, 100),
)


def compute_level_progress(total_earned_points: int | None) -> dict[str, int]:
    """Level rule confirmed in BUSINESS_RULES.md: 100 cumulative earned points per level."""
    safe_points = max(0, int(total_earned_points or 0))
    level = (safe_points // POINTS_PER_LEVEL) + 1
    points_in_level = safe_points % POINTS_PER_LEVEL
    return {
        "total_earned_points": safe_points,
        "level": level,
        "points_in_current_level": points_in_level,
        "points_to_next_level": POINTS_PER_LEVEL - points_in_level,
        "progress_percent": points_in_level,
    }


def percent_to_out_of_twenty(score_percent: int | float | None) -> float | None:
    if score_percent is None:
        return None
    clamped = max(0.0, min(100.0, float(score_percent)))
    return round(clamped / 5.0, 1)


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def compute_quiz_availability(quiz: dict[str, Any], now_dt: datetime) -> dict[str, Any]:
    """Mirror frontend availability classification using server_now for dashboard counts."""
    q_type = quiz.get("assessment_type")
    in_progress_id = quiz.get("in_progress_attempt_id")
    max_attempts = int(quiz.get("max_attempts") or 1)
    attempts_used = int(quiz.get("attempts_used") or 0)
    latest = quiz.get("latest_attempt") or {}
    q_count = int(quiz.get("question_count") or 0)

    if in_progress_id:
        if q_type == "test":
            start_dt = _parse_iso(quiz.get("scheduled_start_at"))
            if start_dt:
                countdown_s = int(quiz.get("countdown_seconds") or TEST_COUNTDOWN_SECONDS)
                q_dur_s = int(quiz.get("question_duration_seconds") or TEST_QUESTION_DURATION_SECONDS)
                end_ts = start_dt.timestamp() + countdown_s + (q_count * q_dur_s)
                if now_dt < start_dt:
                    return {"state": "waiting_room", "label": "Salle d’attente ouverte", "can_start_or_resume": True}
                if now_dt.timestamp() < end_ts:
                    return {"state": "live", "label": "En direct", "can_start_or_resume": True}
                return {"state": "completed", "label": "Terminé", "can_start_or_resume": False}
        return {"state": "in_progress", "label": "Reprendre", "can_start_or_resume": True}

    if attempts_used >= max_attempts:
        if latest.get("status") == "expired":
            return {"state": "expired", "label": "Expiré", "can_start_or_resume": False}
        return {"state": "completed", "label": "Terminé", "can_start_or_resume": False}

    if q_type == "revision":
        return {"state": "open", "label": "Ouvert", "can_start_or_resume": True}

    if q_type == "devoir":
        avail_from = _parse_iso(quiz.get("available_from"))
        deadline_at = _parse_iso(quiz.get("deadline_at"))
        if avail_from and now_dt < avail_from:
            return {"state": "upcoming", "label": "Bientôt", "can_start_or_resume": False}
        if deadline_at and now_dt >= deadline_at:
            return {"state": "closed", "label": "Clôturé", "can_start_or_resume": False}
        return {"state": "open", "label": "Ouvert", "can_start_or_resume": True}

    # Test
    start_dt = _parse_iso(quiz.get("scheduled_start_at"))
    if not start_dt:
        return {"state": "upcoming", "label": "Non planifié", "can_start_or_resume": False}
    early_min = int(quiz.get("early_open_minutes") or TEST_EARLY_OPEN_MINUTES)
    countdown_s = int(quiz.get("countdown_seconds") or TEST_COUNTDOWN_SECONDS)
    q_dur_s = int(quiz.get("question_duration_seconds") or TEST_QUESTION_DURATION_SECONDS)
    early_ts = start_dt.timestamp() - (early_min * 60)
    end_ts = start_dt.timestamp() + countdown_s + (q_count * q_dur_s)

    if now_dt.timestamp() < early_ts:
        return {"state": "upcoming", "label": "À venir", "can_start_or_resume": False}
    if now_dt < start_dt:
        return {"state": "waiting_room", "label": "Salle d’attente ouverte", "can_start_or_resume": True}
    if now_dt.timestamp() < end_ts:
        return {"state": "live", "label": "En direct", "can_start_or_resume": True}
    return {"state": "closed", "label": "Terminé", "can_start_or_resume": False}


def compute_quiz_priority(
    quiz: dict[str, Any],
    availability: dict[str, Any],
    now_dt: datetime,
) -> dict[str, Any]:
    """Compute server-time urgency tier & sort metadata for student dashboards.

    Tiers (ascending sort order):
      0 = unfinished urgent / due soon (live, waiting room, or approaching deadline/start)
      1 = unfinished upcoming (more time remaining)
      2 = completed (submitted)
      3 = expired / closed without successful submission
    """
    state = availability.get("state")
    q_type = quiz.get("assessment_type")
    latest_status = (quiz.get("latest_attempt") or {}).get("status")

    target_dt = (
        _parse_iso(quiz.get("scheduled_start_at"))
        if q_type == "test"
        else _parse_iso(quiz.get("deadline_at"))
    )
    sort_time_ms = int(target_dt.timestamp() * 1000) if target_dt else None

    if state == "completed" or (
        state not in ("in_progress", "live", "waiting_room", "open", "upcoming")
        and latest_status == "submitted"
    ):
        return {"tier": 2, "urgency": "completed", "sort_time_ms": sort_time_ms}

    if state in ("expired", "closed"):
        return {"tier": 3, "urgency": "expired", "sort_time_ms": sort_time_ms}

    hours_until = (
        (target_dt.timestamp() - now_dt.timestamp()) / 3600.0 if target_dt else None
    )

    if q_type == "test":
        if state in ("live", "waiting_room"):
            return {"tier": 0, "urgency": "urgent", "sort_time_ms": sort_time_ms}
        if hours_until is not None and hours_until <= TEST_DUE_SOON_HOURS:
            return {"tier": 0, "urgency": "due_soon", "sort_time_ms": sort_time_ms}
        return {"tier": 1, "urgency": "upcoming", "sort_time_ms": sort_time_ms}

    if q_type == "devoir" and hours_until is not None:
        if hours_until <= DEVOIR_URGENT_HOURS:
            return {"tier": 0, "urgency": "urgent", "sort_time_ms": sort_time_ms}
        if hours_until <= DEVOIR_DUE_SOON_HOURS:
            return {"tier": 0, "urgency": "due_soon", "sort_time_ms": sort_time_ms}

    return {"tier": 1, "urgency": "upcoming", "sort_time_ms": sort_time_ms}


def _priority_sort_key(item: dict[str, Any]) -> tuple[int, int, int, str]:
    priority = item.get("priority") or {}
    tier = int(priority.get("tier", 1))
    urgency = priority.get("urgency", "upcoming")
    urgency_rank = 0 if urgency == "urgent" else 1 if urgency == "due_soon" else 2
    sort_time_ms = priority.get("sort_time_ms")
    # Put closest upcoming deadline/start first; items without a date sort after dated items
    ts_rank = int(sort_time_ms) if sort_time_ms is not None else 10**15
    if tier in (2, 3) and sort_time_ms is not None:
        # Most recent completed/expired items first
        ts_rank = -int(sort_time_ms)
    return (tier, urgency_rank, ts_rank, str(item.get("title") or "").lower())


def compute_score_distribution(scores: list[int]) -> list[dict[str, Any]]:
    counts = {label: 0 for label, _, _ in SCORE_BANDS}
    for raw_score in scores:
        s = max(0, min(100, int(raw_score)))
        if s < 50:
            counts["0–9"] += 1
        elif s < 60:
            counts["10–11"] += 1
        elif s < 70:
            counts["12–13"] += 1
        elif s < 80:
            counts["14–15"] += 1
        else:
            counts["16–20"] += 1
    return [
        {"label": label, "min_percent": lo, "max_percent": hi, "count": counts[label]}
        for label, lo, hi in SCORE_BANDS
    ]


class StudentService:
    """Orchestrates student workflows against Supabase PostgreSQL RPCs & RLS tables."""

    @staticmethod
    def get_server_time(user: SupabaseUser) -> str:
        return str(SupabaseClient.rpc("get_server_time", user.access_token))

    @staticmethod
    def get_student_classes(user: SupabaseUser) -> list[dict[str, Any]]:
        memberships = SupabaseClient.select(
            "class_members",
            user.access_token,
            params={
                "student_id": f"eq.{user.id}",
                "select": "id,class_id,joined_at",
                "order": "joined_at.desc",
            },
        )
        if not memberships:
            return []

        class_ids = list(dict.fromkeys(str(m["class_id"]) for m in memberships if m.get("class_id")))
        if not class_ids:
            return []

        classes = SupabaseClient.select(
            "classes",
            user.access_token,
            params={
                "id": f"in.({','.join(class_ids)})",
                "select": "id,teacher_id,name,grade_level,subject,description,created_at,updated_at",
                "order": "name.asc",
            },
        )
        class_map = {str(c["id"]): c for c in classes}

        result = []
        for membership in memberships:
            cls = class_map.get(str(membership["class_id"]))
            if not cls:
                continue
            result.append(
                {
                    "membership_id": membership["id"],
                    "joined_at": membership.get("joined_at"),
                    **cls,
                }
            )
        return result

    @staticmethod
    def get_profile(user: SupabaseUser) -> dict[str, Any]:
        profile = user.profile or {}
        classes = StudentService.get_student_classes(user)
        level_info = compute_level_progress(profile.get("total_earned_points", 0))
        return {
            "profile": {
                "id": profile.get("id", user.id),
                "email": profile.get("email", user.email),
                "full_name": profile.get("full_name"),
                "role": profile.get("role"),
                "account_status": profile.get("account_status"),
                "grade_level": profile.get("grade_level"),
                "subject": profile.get("subject"),
                "total_earned_points": level_info["total_earned_points"],
                "level": level_info["level"],
                "created_at": profile.get("created_at"),
                "updated_at": profile.get("updated_at"),
            },
            "level_progress": level_info,
            "classes": classes,
        }

    @staticmethod
    def list_available_quizzes(
        user: SupabaseUser,
        *,
        assessment_type: str | None = None,
    ) -> dict[str, Any]:
        raw = SupabaseClient.rpc("list_student_quizzes", user.access_token)
        quizzes = raw if isinstance(raw, list) else []

        server_now = (
            quizzes[0].get("server_now")
            if quizzes and isinstance(quizzes[0], dict) and quizzes[0].get("server_now")
            else StudentService.get_server_time(user)
        )
        now_dt = _parse_iso(server_now) or datetime.now(timezone.utc)

        enriched = []
        for q in quizzes:
            if not isinstance(q, dict):
                continue
            if assessment_type and q.get("assessment_type") != assessment_type:
                continue
            item = dict(q)
            availability = compute_quiz_availability(item, now_dt)
            item["availability"] = availability
            item["priority"] = compute_quiz_priority(item, availability, now_dt)
            enriched.append(item)

        enriched.sort(key=_priority_sort_key)

        return {
            "server_now": server_now,
            "count": len(enriched),
            "quizzes": enriched,
        }

    @staticmethod
    def _enrich_attempt_smartguard_metadata(
        access_token: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Populate SmartGuard summary counters missing from ``build_attempt_state_payload``.

        Migration 000007 added these columns on ``public.attempts``, while migration
        000003's ``build_attempt_state_payload`` does not project them. Reading the
        student's own row via RLS fills the gap without altering the database.
        """
        attempt = payload.get("attempt")
        if not isinstance(attempt, dict) or not attempt.get("id"):
            return payload
        if "smartguard_violation_count" in attempt and "has_fraud_suspicion" in attempt:
            return payload

        rows = SupabaseClient.select(
            "attempts",
            access_token,
            params={
                "id": f"eq.{attempt['id']}",
                "select": (
                    "smartguard_violation_count,smartguard_penalized_count,"
                    "smartguard_invalidated_count,has_fraud_suspicion"
                ),
                "limit": "1",
            },
        )
        if rows:
            meta = rows[0]
            attempt["smartguard_violation_count"] = int(meta.get("smartguard_violation_count") or 0)
            attempt["smartguard_penalized_count"] = int(meta.get("smartguard_penalized_count") or 0)
            attempt["smartguard_invalidated_count"] = int(meta.get("smartguard_invalidated_count") or 0)
            attempt["has_fraud_suspicion"] = bool(meta.get("has_fraud_suspicion") or False)
        return payload

    @staticmethod
    def start_or_resume_attempt(user: SupabaseUser, quiz_id: str) -> dict[str, Any]:
        payload = SupabaseClient.rpc(
            "start_or_resume_attempt",
            user.access_token,
            {"p_quiz_id": str(quiz_id)},
        )
        if isinstance(payload, dict):
            return StudentService._enrich_attempt_smartguard_metadata(user.access_token, payload)
        return payload

    @staticmethod
    def get_attempt_state(user: SupabaseUser, attempt_id: str) -> dict[str, Any]:
        payload = SupabaseClient.rpc(
            "get_attempt_state",
            user.access_token,
            {"p_attempt_id": str(attempt_id)},
        )
        if isinstance(payload, dict):
            return StudentService._enrich_attempt_smartguard_metadata(user.access_token, payload)
        return payload

    @staticmethod
    def save_answer(
        user: SupabaseUser,
        attempt_id: str,
        *,
        question_id: str,
        choice_id: str | None,
    ) -> dict[str, Any]:
        result = SupabaseClient.rpc(
            "save_attempt_answer",
            user.access_token,
            {
                "p_attempt_id": str(attempt_id),
                "p_question_id": str(question_id),
                "p_choice_id": str(choice_id) if choice_id is not None else None,
            },
        )
        return result if isinstance(result, dict) else {"saved": False}

    @staticmethod
    def submit_attempt(user: SupabaseUser, attempt_id: str) -> dict[str, Any]:
        payload = SupabaseClient.rpc(
            "submit_attempt",
            user.access_token,
            {"p_attempt_id": str(attempt_id)},
        )
        if isinstance(payload, dict):
            return StudentService._enrich_attempt_smartguard_metadata(user.access_token, payload)
        return payload

    @staticmethod
    def get_attempt_results(user: SupabaseUser, attempt_id: str) -> dict[str, Any]:
        """Return final score/status summary without exposing questions or correct answers."""
        state = StudentService.get_attempt_state(user, attempt_id)
        attempt = state.get("attempt") or {}
        quiz = state.get("quiz") or {}
        status = attempt.get("status")

        if status not in ("submitted", "expired"):
            raise ConflictError(
                "Les résultats ne sont disponibles qu’après remise ou expiration de la tentative.",
                code="attempt_not_finished",
            )

        score_percent = attempt.get("score_percent")
        passing_percent = int(quiz.get("passing_score_percent") or 50)
        passed = (
            status == "submitted"
            and score_percent is not None
            and int(score_percent) >= passing_percent
        )

        return {
            "server_now": state.get("server_now"),
            "attempt": {
                "id": attempt.get("id"),
                "quiz_id": attempt.get("quiz_id"),
                "attempt_number": attempt.get("attempt_number"),
                "status": status,
                "started_at": attempt.get("started_at"),
                "expires_at": attempt.get("expires_at"),
                "submitted_at": attempt.get("submitted_at"),
                "expired_at": attempt.get("expired_at"),
                "correct_count": attempt.get("correct_count"),
                "incorrect_count": attempt.get("incorrect_count"),
                "unanswered_count": attempt.get("unanswered_count"),
                "earned_points": attempt.get("earned_points"),
                "total_points": attempt.get("total_points"),
                "score_percent": score_percent,
                "score_out_of_twenty": percent_to_out_of_twenty(score_percent),
                "passed": passed if status == "submitted" else None,
                "duration_elapsed_seconds": attempt.get("duration_elapsed_seconds"),
                "smartguard_violation_count": int(attempt.get("smartguard_violation_count") or 0),
                "smartguard_penalized_count": int(attempt.get("smartguard_penalized_count") or 0),
                "smartguard_invalidated_count": int(attempt.get("smartguard_invalidated_count") or 0),
                "has_fraud_suspicion": bool(attempt.get("has_fraud_suspicion") or False),
            },
            "quiz": {
                "id": quiz.get("id"),
                "title": quiz.get("title"),
                "subject": quiz.get("subject"),
                "grade_level": quiz.get("grade_level"),
                "assessment_type": quiz.get("assessment_type"),
                "passing_score_percent": passing_percent,
                "show_correction": bool(quiz.get("show_correction", False)),
                "question_count": quiz.get("question_count"),
            },
            "correction_available": bool(status == "submitted" and quiz.get("show_correction", False)),
        }

    @staticmethod
    def get_attempt_correction(user: SupabaseUser, attempt_id: str) -> dict[str, Any]:
        """Delegate correction authorization (``submitted`` + ``show_correction``) to PostgreSQL."""
        payload = SupabaseClient.rpc(
            "get_attempt_correction",
            user.access_token,
            {"p_attempt_id": str(attempt_id)},
        )
        return payload if isinstance(payload, dict) else {"allowed": False, "items": []}

    @staticmethod
    def record_smartguard_event(
        user: SupabaseUser,
        attempt_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Invoke the 8-argument ``record_smartguard_event`` RPC (migrations 000007/000008)."""
        recorded = SupabaseClient.rpc(
            "record_smartguard_event",
            user.access_token,
            {
                "p_attempt_id": str(attempt_id),
                "p_client_event_id": data["client_event_id"],
                "p_event_type": data["event_type"],
                "p_category": data["category"],
                "p_outcome": data["outcome"],
                "p_quiz_stage": data["quiz_stage"],
                "p_elapsed_quiz_seconds": int(data["elapsed_quiz_seconds"]),
                "p_question_id": str(data["question_id"]) if data.get("question_id") else None,
            },
        )
        return {"recorded": bool(recorded)}

    @staticmethod
    def get_history(
        user: SupabaseUser,
        *,
        status_filter: str | None = None,
        assessment_type: str | None = None,
    ) -> dict[str, Any]:
        status_param = f"eq.{status_filter}" if status_filter else "in.(submitted,expired)"
        attempts = SupabaseClient.select(
            "attempts",
            user.access_token,
            params={
                "student_id": f"eq.{user.id}",
                "status": status_param,
                "select": (
                    "id,quiz_id,attempt_number,status,started_at,expires_at,submitted_at,"
                    "expired_at,correct_count,incorrect_count,unanswered_count,earned_points,"
                    "total_points,score_percent,duration_elapsed_seconds,"
                    "smartguard_violation_count,smartguard_penalized_count,"
                    "smartguard_invalidated_count,has_fraud_suspicion,updated_at"
                ),
                "order": "updated_at.desc",
            },
        )
        if not attempts:
            return {"count": 0, "history": []}

        quiz_ids = list(dict.fromkeys(str(a["quiz_id"]) for a in attempts if a.get("quiz_id")))
        quiz_map: dict[str, dict[str, Any]] = {}
        if quiz_ids:
            # Note: RLS exposes only published quizzes assigned to the student.
            # Archived quizzes gracefully fall back to default labels.
            quizzes = SupabaseClient.select(
                "quizzes",
                user.access_token,
                params={
                    "id": f"in.({','.join(quiz_ids)})",
                    "select": "id,title,subject,assessment_type,show_correction",
                },
            )
            quiz_map = {str(q["id"]): q for q in quizzes}

        rows = []
        for a in attempts:
            quiz = quiz_map.get(str(a["quiz_id"]))
            resolved_type = quiz.get("assessment_type") if quiz else None
            if assessment_type and resolved_type != assessment_type:
                continue
            score_percent = a.get("score_percent")
            rows.append(
                {
                    "attempt_id": a["id"],
                    "quiz_id": a["quiz_id"],
                    "quiz_title": quiz.get("title") if quiz else "Quiz archivé ou indisponible",
                    "subject": quiz.get("subject") if quiz else "—",
                    "assessment_type": resolved_type,
                    "show_correction": bool(quiz.get("show_correction", False)) if quiz else False,
                    "attempt_number": a.get("attempt_number"),
                    "status": a.get("status"),
                    "score_percent": score_percent,
                    "score_out_of_twenty": percent_to_out_of_twenty(score_percent),
                    "earned_points": a.get("earned_points"),
                    "total_points": a.get("total_points"),
                    "correct_count": a.get("correct_count"),
                    "incorrect_count": a.get("incorrect_count"),
                    "unanswered_count": a.get("unanswered_count"),
                    "duration_elapsed_seconds": a.get("duration_elapsed_seconds"),
                    "started_at": a.get("started_at"),
                    "submitted_at": a.get("submitted_at"),
                    "expired_at": a.get("expired_at"),
                    "smartguard_violation_count": int(a.get("smartguard_violation_count") or 0),
                    "smartguard_penalized_count": int(a.get("smartguard_penalized_count") or 0),
                    "smartguard_invalidated_count": int(a.get("smartguard_invalidated_count") or 0),
                    "has_fraud_suspicion": bool(a.get("has_fraud_suspicion") or False),
                }
            )

        return {"count": len(rows), "history": rows}

    @staticmethod
    def get_performances(user: SupabaseUser) -> dict[str, Any]:
        profile = user.profile or {}
        level_info = compute_level_progress(profile.get("total_earned_points", 0))
        history_data = StudentService.get_history(user)
        history = history_data["history"]

        graded = [
            h for h in history if h["status"] == "submitted" and h["score_percent"] is not None
        ]
        expired = [h for h in history if h["status"] == "expired"]
        scores = [int(h["score_percent"]) for h in graded]
        average_score = round(sum(scores) / len(scores), 1) if scores else 0.0

        by_subject: dict[str, list[int]] = defaultdict(list)
        for h in graded:
            subject = h["subject"] or "—"
            by_subject[subject].append(int(h["score_percent"]))

        subject_priorities = sorted(
            [
                {
                    "subject": subject,
                    "average_score": round(sum(vals) / len(vals)),
                    "average_out_of_twenty": percent_to_out_of_twenty(sum(vals) / len(vals)),
                    "submitted_count": len(vals),
                    "needs_improvement": round(sum(vals) / len(vals)) < SUBJECT_IMPROVEMENT_THRESHOLD,
                }
                for subject, vals in by_subject.items()
            ],
            key=lambda item: (item["average_score"], item["subject"]),
        )

        weak_subject_map = {
            item["subject"]: item
            for item in subject_priorities
            if item["needs_improvement"]
        }
        suggested_revisions: list[dict[str, Any]] = []
        if weak_subject_map:
            quizzes_data = StudentService.list_available_quizzes(
                user, assessment_type="revision"
            )
            for q in quizzes_data["quizzes"]:
                subj = q.get("subject")
                if q.get("status") == "published" and subj in weak_subject_map:
                    suggested_revisions.append(
                        {
                            "quiz_id": q.get("id"),
                            "title": q.get("title"),
                            "subject": subj,
                            "question_count": q.get("question_count"),
                            "subject_average_score": weak_subject_map[subj]["average_score"],
                            "subject_submitted_count": weak_subject_map[subj]["submitted_count"],
                        }
                    )
            suggested_revisions.sort(
                key=lambda item: (
                    item["subject_average_score"],
                    str(item["subject"] or ""),
                    str(item["title"] or ""),
                )
            )

        return {
            "level_progress": level_info,
            "stats": {
                "total_finished_attempts": len(history),
                "submitted_count": len(graded),
                "expired_count": len(expired),
                "average_score": average_score,
                "average_out_of_twenty": percent_to_out_of_twenty(average_score) if graded else None,
                "best_score": max(scores) if scores else None,
                "total_smartguard_violations": sum(
                    int(h["smartguard_violation_count"]) for h in history
                ),
            },
            "distribution": compute_score_distribution(scores),
            "subject_priorities": subject_priorities,
            "suggested_revisions": suggested_revisions,
            "history": history,
        }

    @staticmethod
    def get_leaderboard(
        user: SupabaseUser,
        *,
        class_id: str | None = None,
    ) -> dict[str, Any]:
        rows = SupabaseClient.rpc(
            "get_leaderboard",
            user.access_token,
            {"p_class_id": str(class_id) if class_id else None},
        )
        leaderboard = rows if isinstance(rows, list) else []
        # Defense-in-depth: never expose email even if RPC ever changed.
        sanitized = [
            {
                "rank": r.get("rank"),
                "student_id": r.get("student_id"),
                "full_name": r.get("full_name"),
                "total_earned_points": r.get("total_earned_points"),
                "level": r.get("level"),
                "average_score": r.get("average_score"),
                "submitted_count": r.get("submitted_count"),
                "is_current_user": bool(r.get("is_current_user")),
            }
            for r in leaderboard
            if isinstance(r, dict)
        ]
        return {
            "class_id": str(class_id) if class_id else None,
            "count": len(sanitized),
            "leaderboard": sanitized,
        }

    @staticmethod
    def get_dashboard(user: SupabaseUser) -> dict[str, Any]:
        profile_data = StudentService.get_profile(user)
        quizzes_data = StudentService.list_available_quizzes(user)
        history_data = StudentService.get_history(user)

        quizzes = quizzes_data["quizzes"]
        counts_by_type = {"revision": 0, "devoir": 0, "test": 0}
        actionable_quizzes = []

        for q in quizzes:
            q_type = q.get("assessment_type")
            if q_type in counts_by_type:
                counts_by_type[q_type] += 1
            av = q.get("availability") or {}
            if av.get("can_start_or_resume") or av.get("state") == "upcoming":
                actionable_quizzes.append(q)

        history = history_data["history"]
        graded = [
            h for h in history if h["status"] == "submitted" and h["score_percent"] is not None
        ]
        average_score = (
            round(sum(int(h["score_percent"]) for h in graded) / len(graded), 1) if graded else 0.0
        )

        return {
            "server_now": quizzes_data["server_now"],
            "profile": profile_data["profile"],
            "classes": profile_data["classes"],
            "level_progress": profile_data["level_progress"],
            "stats": {
                "available_quizzes_total": len(quizzes),
                "actionable_quizzes_count": len(actionable_quizzes),
                "quiz_counts_by_type": counts_by_type,
                "submitted_attempts_count": len(graded),
                "expired_attempts_count": sum(1 for h in history if h["status"] == "expired"),
                "in_progress_attempts_count": sum(
                    1 for q in quizzes if q.get("in_progress_attempt_id")
                ),
                "average_score": average_score,
                "average_out_of_twenty": percent_to_out_of_twenty(average_score) if graded else None,
            },
            "actionable_quizzes": actionable_quizzes[:5],
            "recent_attempts": history[:5],
        }
