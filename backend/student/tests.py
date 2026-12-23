"""Comprehensive tests for the authenticated Supabase-backed Student API."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from student.services import (
    compute_level_progress,
    compute_quiz_availability,
    compute_quiz_priority,
    compute_score_distribution,
    percent_to_out_of_twenty,
)
from datetime import datetime, timezone

STUDENT_ID = "11111111-1111-1111-1111-111111111111"
QUIZ_ID = "22222222-2222-2222-2222-222222222222"
QUIZ_DEVOIR_ID = "22222222-2222-2222-2222-222222222223"
QUIZ_TEST_ID = "22222222-2222-2222-2222-222222222224"
QUIZ_ARCHIVED_ID = "22222222-2222-2222-2222-222222222225"
ATTEMPT_ID = "33333333-3333-3333-3333-333333333333"
QUESTION_ID = "44444444-4444-4444-4444-444444444444"
CHOICE_ID = "55555555-5555-5555-5555-555555555555"
CLASS_ID = "66666666-6666-6666-6666-666666666666"
TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.student-token"

BASE_PROFILE = {
    "id": STUDENT_ID,
    "email": "eleve@ecole.fr",
    "full_name": "Lina Martin",
    "role": "student",
    "account_status": "approved",
    "grade_level": "5e",
    "subject": None,
    "total_earned_points": 245,
    "approved_by": None,
    "approved_at": None,
    "created_at": "2026-12-01T08:00:00Z",
    "updated_at": "2026-12-20T10:00:00Z",
}

AUTH_USER = {"id": STUDENT_ID, "email": "eleve@ecole.fr"}


def _auth_header(token: str = TOKEN) -> dict[str, str]:
    return {"HTTP_AUTHORIZATION": f"Bearer {token}"}


def _mock_response(status_code: int, json_data=None, text: str = "") -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.ok = 200 <= status_code < 300
    resp.text = text
    resp.content = b"ok" if json_data is not None else b""
    if json_data is not None:
        resp.json.return_value = json_data
    else:
        resp.json.side_effect = ValueError("No JSON")
    return resp


@override_settings(
    SUPABASE_URL="https://test.supabase.co",
    SUPABASE_ANON_KEY="sb_publishable_test_key",
    SUPABASE_REQUEST_TIMEOUT=5,
)
class StudentAuthAndPermissionsTests(APITestCase):
    """Ensure every student endpoint strictly validates tokens, role, and status."""

    def test_missing_token_returns_401(self):
        res = self.client.get("/api/student/profile/")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn("Bearer", res.headers.get("WWW-Authenticate", ""))

    def test_malformed_bearer_header_returns_401(self):
        res = self.client.get("/api/student/profile/", HTTP_AUTHORIZATION="Bearer")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

        res2 = self.client.get("/api/student/profile/", HTTP_AUTHORIZATION="Bearer a b")
        self.assertEqual(res2.status_code, status.HTTP_401_UNAUTHORIZED)

    @patch("student.supabase_client.requests.get")
    def test_invalid_or_expired_token_returns_401(self, mock_get):
        mock_get.return_value = _mock_response(401, {"msg": "Token expired"})
        res = self.client.get("/api/student/profile/", **_auth_header("expired-token"))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        # Verify both apikey and caller Bearer token were sent
        _, kwargs = mock_get.call_args
        self.assertEqual(kwargs["headers"]["apikey"], "sb_publishable_test_key")
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer expired-token")

    @patch("student.supabase_client.SupabaseClient.select")
    @patch("student.supabase_client.SupabaseClient.verify_user_token")
    def test_teacher_role_rejected_with_403(self, mock_verify, mock_select):
        mock_verify.return_value = AUTH_USER
        mock_select.return_value = [{**BASE_PROFILE, "role": "teacher"}]
        res = self.client.get("/api/student/quizzes/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @patch("student.supabase_client.SupabaseClient.select")
    @patch("student.supabase_client.SupabaseClient.verify_user_token")
    def test_admin_role_rejected_with_403(self, mock_verify, mock_select):
        mock_verify.return_value = AUTH_USER
        mock_select.return_value = [{**BASE_PROFILE, "role": "admin"}]
        res = self.client.get("/api/student/dashboard/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @patch("student.supabase_client.SupabaseClient.select")
    @patch("student.supabase_client.SupabaseClient.verify_user_token")
    def test_suspended_student_rejected_with_403(self, mock_verify, mock_select):
        mock_verify.return_value = AUTH_USER
        mock_select.return_value = [{**BASE_PROFILE, "account_status": "suspended"}]
        res = self.client.get("/api/student/profile/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @patch("student.supabase_client.SupabaseClient.select")
    @patch("student.supabase_client.SupabaseClient.verify_user_token")
    def test_missing_profile_rejected_with_403(self, mock_verify, mock_select):
        mock_verify.return_value = AUTH_USER
        mock_select.return_value = []
        res = self.client.get("/api/student/profile/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(SUPABASE_URL="", SUPABASE_ANON_KEY="")
    def test_unconfigured_supabase_returns_502(self):
        res = self.client.get("/api/student/profile/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(res.data["code"], "supabase_not_configured")

    def test_openapi_schema_includes_student_endpoints(self):
        schema = self.client.get("/api/schema/")
        self.assertEqual(schema.status_code, status.HTTP_200_OK)
        text = schema.content.decode("utf-8")
        self.assertIn("/api/student/profile/", text)
        self.assertIn("/api/student/quizzes/", text)
        self.assertIn("/api/student/attempts/{attempt_id}/correction/", text)
        self.assertIn("SupabaseBearerAuth", text)


@override_settings(
    SUPABASE_URL="https://test.supabase.co",
    SUPABASE_ANON_KEY="sb_publishable_test_key",
    SUPABASE_REQUEST_TIMEOUT=5,
)
class StudentEndpointsTests(APITestCase):
    """Verify student API endpoints delegate securely to Supabase RPCs & RLS."""

    def setUp(self):
        self.verify_patch = patch(
            "student.supabase_client.SupabaseClient.verify_user_token",
            return_value=AUTH_USER,
        )
        self.verify_patch.start()
        self.addCleanup(self.verify_patch.stop)

    def _select_side_effect(self, table, access_token, *, params=None):
        self.assertEqual(access_token, TOKEN)
        if table == "profiles":
            return [BASE_PROFILE]
        if table == "class_members":
            return [{"id": "cm-1", "class_id": CLASS_ID, "joined_at": "2026-10-01T08:00:00Z"}]
        if table == "classes":
            return [
                {
                    "id": CLASS_ID,
                    "teacher_id": "t-1",
                    "name": "5e A",
                    "grade_level": "5e",
                    "subject": "Mathématiques",
                    "description": "Classe principale",
                    "created_at": "2026-09-01T08:00:00Z",
                    "updated_at": "2026-09-01T08:00:00Z",
                }
            ]
        if table == "attempts":
            if params and "quiz_id" not in params.get("select", ""):
                return [
                    {
                        "smartguard_violation_count": 1,
                        "smartguard_penalized_count": 1,
                        "smartguard_invalidated_count": 0,
                        "has_fraud_suspicion": False,
                    }
                ]
            return [
                {
                    "id": ATTEMPT_ID,
                    "quiz_id": QUIZ_ID,
                    "attempt_number": 1,
                    "status": "submitted",
                    "started_at": "2026-12-20T09:00:00Z",
                    "expires_at": None,
                    "submitted_at": "2026-12-20T09:10:00Z",
                    "expired_at": None,
                    "correct_count": 4,
                    "incorrect_count": 1,
                    "unanswered_count": 0,
                    "earned_points": 8,
                    "total_points": 10,
                    "score_percent": 80,
                    "duration_elapsed_seconds": 600,
                    "smartguard_violation_count": 0,
                    "smartguard_penalized_count": 0,
                    "smartguard_invalidated_count": 0,
                    "has_fraud_suspicion": False,
                    "updated_at": "2026-12-20T09:10:00Z",
                },
                {
                    "id": "33333333-3333-3333-3333-333333333334",
                    "quiz_id": QUIZ_ARCHIVED_ID,
                    "attempt_number": 1,
                    "status": "expired",
                    "started_at": "2026-12-18T09:00:00Z",
                    "expires_at": "2026-12-18T09:20:00Z",
                    "submitted_at": None,
                    "expired_at": "2026-12-18T09:20:00Z",
                    "correct_count": None,
                    "incorrect_count": None,
                    "unanswered_count": None,
                    "earned_points": None,
                    "total_points": None,
                    "score_percent": None,
                    "duration_elapsed_seconds": 1200,
                    "smartguard_violation_count": 2,
                    "smartguard_penalized_count": 1,
                    "smartguard_invalidated_count": 1,
                    "has_fraud_suspicion": True,
                    "updated_at": "2026-12-18T09:20:00Z",
                },
            ]
        if table == "quizzes":
            return [
                {
                    "id": QUIZ_ID,
                    "title": "Fractions — Révision",
                    "subject": "Mathématiques",
                    "assessment_type": "revision",
                    "show_correction": True,
                }
            ]
        return []

    def _sample_quizzes(self):
        now = "2026-12-22T10:00:00Z"
        return [
            {
                "id": QUIZ_ID,
                "title": "Fractions — Révision",
                "description": "",
                "subject": "Mathématiques",
                "grade_level": "5e",
                "assessment_type": "revision",
                "status": "published",
                "question_count": 5,
                "total_points": 10,
                "max_attempts": 3,
                "show_correction": True,
                "available_from": None,
                "deadline_at": None,
                "duration_seconds": None,
                "scheduled_start_at": None,
                "early_open_minutes": None,
                "countdown_seconds": None,
                "question_duration_seconds": None,
                "attempts_used": 1,
                "in_progress_attempt_id": None,
                "latest_attempt": {
                    "id": ATTEMPT_ID,
                    "status": "submitted",
                    "score_percent": 80,
                    "earned_points": 8,
                    "total_points": 10,
                    "submitted_at": "2026-12-20T09:10:00Z",
                    "expired_at": None,
                },
                "server_now": now,
            },
            {
                "id": QUIZ_DEVOIR_ID,
                "title": "Devoir Géométrie",
                "description": "",
                "subject": "Mathématiques",
                "grade_level": "5e",
                "assessment_type": "devoir",
                "status": "published",
                "question_count": 4,
                "total_points": 8,
                "max_attempts": 1,
                "show_correction": False,
                "available_from": "2026-12-22T08:00:00Z",
                "deadline_at": "2026-12-25T23:59:00Z",
                "duration_seconds": 1200,
                "scheduled_start_at": None,
                "early_open_minutes": None,
                "countdown_seconds": None,
                "question_duration_seconds": None,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
            {
                "id": QUIZ_TEST_ID,
                "title": "Test live Histoire",
                "description": "",
                "subject": "Histoire",
                "grade_level": "5e",
                "assessment_type": "test",
                "status": "published",
                "question_count": 3,
                "total_points": 6,
                "max_attempts": 1,
                "show_correction": True,
                "available_from": None,
                "deadline_at": None,
                "duration_seconds": None,
                "scheduled_start_at": "2026-12-22T10:10:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
        ]

    @patch("student.supabase_client.SupabaseClient.select")
    def test_profile_and_classes(self, mock_select):
        mock_select.side_effect = self._select_side_effect
        res = self.client.get("/api/student/profile/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["profile"]["id"], STUDENT_ID)
        self.assertEqual(res.data["profile"]["level"], 3)  # 245 pts -> floor(245/100)+1 = 3
        self.assertEqual(res.data["level_progress"]["points_to_next_level"], 55)
        self.assertEqual(len(res.data["classes"]), 1)
        self.assertEqual(res.data["classes"][0]["name"], "5e A")

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_dashboard_aggregates_counts_and_recent_attempts(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = self._sample_quizzes()

        res = self.client.get("/api/student/dashboard/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["stats"]["available_quizzes_total"], 3)
        self.assertEqual(
            res.data["stats"]["quiz_counts_by_type"],
            {"revision": 1, "devoir": 1, "test": 1},
        )
        self.assertEqual(res.data["stats"]["submitted_attempts_count"], 1)
        self.assertEqual(res.data["stats"]["expired_attempts_count"], 1)
        self.assertEqual(res.data["stats"]["average_score"], 80.0)
        self.assertEqual(len(res.data["actionable_quizzes"]), 3)
        # Urgent waiting_room test is prioritized first
        self.assertEqual(res.data["actionable_quizzes"][0]["availability"]["state"], "waiting_room")

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_quiz_list_filtering_and_validation(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = self._sample_quizzes()

        res = self.client.get("/api/student/quizzes/?assessment_type=devoir", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["quizzes"][0]["id"], QUIZ_DEVOIR_ID)

        bad = self.client.get("/api/student/quizzes/?assessment_type=invalid", **_auth_header())
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_start_attempt_enriches_smartguard_metadata_and_ignores_spoofed_body(
        self, mock_select, mock_rpc
    ):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = {
            "server_now": "2026-12-22T10:00:00Z",
            "phase": "active",
            "attempt": {
                "id": ATTEMPT_ID,
                "quiz_id": QUIZ_DEVOIR_ID,
                "student_id": STUDENT_ID,
                "attempt_number": 1,
                "status": "in_progress",
                "started_at": "2026-12-22T10:00:00Z",
                "expires_at": "2026-12-22T10:20:00Z",
                "submitted_at": None,
                "expired_at": None,
                "score_percent": None,
            },
            "quiz": {"id": QUIZ_DEVOIR_ID, "assessment_type": "devoir"},
            "timing": {"remaining_seconds": 1200},
            "questions": [
                {
                    "id": QUESTION_ID,
                    "position": 0,
                    "prompt": "2 + 2 ?",
                    "points": 2,
                    "difficulty": "facile",
                    "choices": [{"id": CHOICE_ID, "position": 0, "label": "4"}],
                }
            ],
            "answers": {},
        }

        res = self.client.post(
            f"/api/student/quizzes/{QUIZ_DEVOIR_ID}/attempts/",
            {"student_id": "spoofed-id", "score_percent": 100},
            format="json",
            **_auth_header(),
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        mock_rpc.assert_called_once_with(
            "start_or_resume_attempt",
            TOKEN,
            {"p_quiz_id": QUIZ_DEVOIR_ID},
        )
        self.assertEqual(res.data["attempt"]["smartguard_violation_count"], 1)
        self.assertNotIn("is_correct", str(res.data["questions"]))

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_save_answer_and_question_locked_response(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = {"saved": False, "reason": "question_locked"}

        res = self.client.put(
            f"/api/student/attempts/{ATTEMPT_ID}/answers/",
            {
                "question_id": QUESTION_ID,
                "choice_id": CHOICE_ID,
                "is_correct": True,  # ignored by serializer
                "earned_points": 999,  # ignored by serializer
            },
            format="json",
            **_auth_header(),
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, {"saved": False, "reason": "question_locked"})
        mock_rpc.assert_called_once_with(
            "save_attempt_answer",
            TOKEN,
            {
                "p_attempt_id": ATTEMPT_ID,
                "p_question_id": QUESTION_ID,
                "p_choice_id": CHOICE_ID,
            },
        )

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_submit_and_results_never_expose_questions(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        submitted_payload = {
            "server_now": "2026-12-22T10:15:00Z",
            "phase": "submitted",
            "attempt": {
                "id": ATTEMPT_ID,
                "quiz_id": QUIZ_ID,
                "student_id": STUDENT_ID,
                "attempt_number": 1,
                "status": "submitted",
                "started_at": "2026-12-22T10:00:00Z",
                "expires_at": None,
                "submitted_at": "2026-12-22T10:15:00Z",
                "expired_at": None,
                "correct_count": 4,
                "incorrect_count": 1,
                "unanswered_count": 0,
                "earned_points": 8,
                "total_points": 10,
                "score_percent": 80,
                "duration_elapsed_seconds": 900,
            },
            "quiz": {
                "id": QUIZ_ID,
                "title": "Fractions — Révision",
                "subject": "Mathématiques",
                "grade_level": "5e",
                "assessment_type": "revision",
                "passing_score_percent": 50,
                "show_correction": False,
                "question_count": 5,
            },
            "questions": [],
            "answers": {},
        }
        mock_rpc.return_value = submitted_payload

        sub = self.client.post(f"/api/student/attempts/{ATTEMPT_ID}/submit/", **_auth_header())
        self.assertEqual(sub.status_code, status.HTTP_200_OK)
        self.assertEqual(sub.data["phase"], "submitted")

        res = self.client.get(f"/api/student/attempts/{ATTEMPT_ID}/results/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["attempt"]["score_out_of_twenty"], 16.0)
        self.assertTrue(res.data["attempt"]["passed"])
        self.assertFalse(res.data["correction_available"])
        self.assertNotIn("questions", res.data)

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_results_reject_in_progress_attempt_with_409(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = {
            "server_now": "2026-12-22T10:05:00Z",
            "phase": "active",
            "attempt": {"id": ATTEMPT_ID, "status": "in_progress"},
            "quiz": {"id": QUIZ_ID},
        }
        res = self.client.get(f"/api/student/attempts/{ATTEMPT_ID}/results/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_409_CONFLICT)

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_correction_respects_rpc_gating(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = {
            "allowed": False,
            "reason": "correction_disabled",
            "items": [],
        }
        res = self.client.get(f"/api/student/attempts/{ATTEMPT_ID}/correction/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data["allowed"])
        self.assertEqual(res.data["reason"], "correction_disabled")

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_smartguard_forwards_8_args_and_rejects_done_stage(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = True

        bad = self.client.post(
            f"/api/student/attempts/{ATTEMPT_ID}/smartguard-events/",
            {
                "client_event_id": "evt-1",
                "event_type": "tab_hidden",
                "quiz_stage": "done",
                "elapsed_quiz_seconds": 12,
            },
            format="json",
            **_auth_header(),
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        ok = self.client.post(
            f"/api/student/attempts/{ATTEMPT_ID}/smartguard-events/",
            {
                "client_event_id": "evt-2",
                "event_type": "tab_hidden",
                "quiz_stage": "quiz",
                "elapsed_quiz_seconds": 15,
                "question_id": QUESTION_ID,
            },
            format="json",
            **_auth_header(),
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertTrue(ok.data["recorded"])
        mock_rpc.assert_called_once_with(
            "record_smartguard_event",
            TOKEN,
            {
                "p_attempt_id": ATTEMPT_ID,
                "p_client_event_id": "evt-2",
                "p_event_type": "tab_hidden",
                "p_category": "behavioral",
                "p_outcome": "detected",
                "p_quiz_stage": "quiz",
                "p_elapsed_quiz_seconds": 15,
                "p_question_id": QUESTION_ID,
            },
        )

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_history_and_performances_handle_archived_quiz_gracefully(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = self._sample_quizzes()
        hist = self.client.get("/api/student/history/", **_auth_header())
        self.assertEqual(hist.status_code, status.HTTP_200_OK)
        self.assertEqual(hist.data["count"], 2)
        self.assertEqual(hist.data["history"][1]["quiz_title"], "Quiz archivé ou indisponible")
        self.assertEqual(hist.data["history"][1]["status"], "expired")

        perf = self.client.get("/api/student/performances/", **_auth_header())
        self.assertEqual(perf.status_code, status.HTTP_200_OK)
        self.assertEqual(perf.data["stats"]["submitted_count"], 1)
        self.assertEqual(perf.data["stats"]["expired_count"], 1)
        self.assertEqual(perf.data["stats"]["average_score"], 80.0)
        self.assertEqual(perf.data["stats"]["total_smartguard_violations"], 2)
        self.assertEqual(perf.data["distribution"][4], {"label": "16–20", "min_percent": 80, "max_percent": 100, "count": 1})
        self.assertEqual(perf.data["subject_priorities"][0]["subject"], "Mathématiques")
        self.assertFalse(perf.data["subject_priorities"][0]["needs_improvement"])
        self.assertEqual(perf.data["suggested_revisions"], [])

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_leaderboard_strips_private_fields(self, mock_select, mock_rpc):
        mock_select.side_effect = self._select_side_effect
        mock_rpc.return_value = [
            {
                "rank": 1,
                "student_id": STUDENT_ID,
                "full_name": "Lina Martin",
                "email": "should-never-leak@ecole.fr",
                "total_earned_points": 245,
                "level": 3,
                "average_score": 80,
                "submitted_count": 4,
                "is_current_user": True,
            }
        ]
        res = self.client.get(f"/api/student/leaderboard/?class_id={CLASS_ID}", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        mock_rpc.assert_called_once_with("get_leaderboard", TOKEN, {"p_class_id": CLASS_ID})
        self.assertNotIn("email", res.data["leaderboard"][0])

    @patch("student.supabase_client.requests.post")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_cross_student_attempt_maps_to_404_and_deadline_maps_to_409(self, mock_select, mock_post):
        mock_select.side_effect = self._select_side_effect

        mock_post.return_value = _mock_response(400, {"message": "Attempt not found."})
        res_404 = self.client.get(f"/api/student/attempts/{ATTEMPT_ID}/", **_auth_header())
        self.assertEqual(res_404.status_code, status.HTTP_404_NOT_FOUND)

        mock_post.return_value = _mock_response(
            400, {"message": "The deadline for this Devoir has passed."}
        )
        res_409 = self.client.post(f"/api/student/quizzes/{QUIZ_DEVOIR_ID}/attempts/", **_auth_header())
        self.assertEqual(res_409.status_code, status.HTTP_409_CONFLICT)

        mock_post.return_value = _mock_response(
            400, {"message": "Question does not belong to this attempt."}
        )
        res_422 = self.client.put(
            f"/api/student/attempts/{ATTEMPT_ID}/answers/",
            {"question_id": QUESTION_ID, "choice_id": CHOICE_ID},
            format="json",
            **_auth_header(),
        )
        self.assertEqual(res_422.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)


class StudentDomainHelpersTests(APITestCase):
    """Pure unit tests for level math, French /20 distribution, and availability states."""

    def test_level_and_grade_conversion(self):
        self.assertEqual(compute_level_progress(0)["level"], 1)
        self.assertEqual(compute_level_progress(99)["level"], 1)
        self.assertEqual(compute_level_progress(100)["level"], 2)
        self.assertEqual(percent_to_out_of_twenty(75), 15.0)
        self.assertEqual(percent_to_out_of_twenty(None), None)

    def test_distribution_bands(self):
        dist = compute_score_distribution([20, 50, 65, 75, 90])
        self.assertEqual([b["count"] for b in dist], [1, 1, 1, 1, 1])

    def test_test_waiting_room_and_live_states(self):
        base = {
            "assessment_type": "test",
            "scheduled_start_at": "2026-12-22T10:15:00Z",
            "early_open_minutes": 15,
            "countdown_seconds": 3,
            "question_duration_seconds": 25,
            "question_count": 4,
            "max_attempts": 1,
            "attempts_used": 0,
            "in_progress_attempt_id": None,
            "latest_attempt": None,
        }
        self.assertEqual(
            compute_quiz_availability(base, datetime(2026, 12, 22, 9, 59, tzinfo=timezone.utc))["state"],
            "upcoming",
        )
        self.assertEqual(
            compute_quiz_availability(base, datetime(2026, 12, 22, 10, 5, tzinfo=timezone.utc))["state"],
            "waiting_room",
        )
        self.assertEqual(
            compute_quiz_availability(base, datetime(2026, 12, 22, 10, 15, 10, tzinfo=timezone.utc))["state"],
            "live",
        )
        self.assertEqual(
            compute_quiz_availability(base, datetime(2026, 12, 22, 10, 30, tzinfo=timezone.utc))["state"],
            "closed",
        )

    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_tests_sorted_by_priority_urgent_due_soon_upcoming_completed_expired(
        self, mock_select, mock_rpc
    ):
        now = "2026-12-22T10:00:00Z"
        mock_select.return_value = [BASE_PROFILE]
        mock_rpc.return_value = [
            # Expired test (should land last — tier 3)
            {
                "id": "t-expired",
                "title": "Expired Test",
                "assessment_type": "test",
                "scheduled_start_at": "2026-12-20T10:00:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "question_count": 4,
                "max_attempts": 1,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
            # Completed test (should land after unfinished — tier 2)
            {
                "id": "t-completed",
                "title": "Completed Test",
                "assessment_type": "test",
                "scheduled_start_at": "2026-12-21T10:00:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "question_count": 4,
                "max_attempts": 1,
                "attempts_used": 1,
                "in_progress_attempt_id": None,
                "latest_attempt": {"id": "a-1", "status": "submitted", "score_percent": 90},
                "server_now": now,
            },
            # Upcoming test far away (tier 1)
            {
                "id": "t-upcoming",
                "title": "Far Upcoming Test",
                "assessment_type": "test",
                "scheduled_start_at": "2026-12-28T10:00:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "question_count": 4,
                "max_attempts": 1,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
            # Due soon test (within 24h — tier 0, due_soon)
            {
                "id": "t-due-soon",
                "title": "Tomorrow Test",
                "assessment_type": "test",
                "scheduled_start_at": "2026-12-22T20:00:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "question_count": 4,
                "max_attempts": 1,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
            # Urgent test (waiting room open now — tier 0, urgent)
            {
                "id": "t-urgent",
                "title": "Waiting Room Test",
                "assessment_type": "test",
                "scheduled_start_at": "2026-12-22T10:10:00Z",
                "early_open_minutes": 15,
                "countdown_seconds": 3,
                "question_duration_seconds": 25,
                "question_count": 4,
                "max_attempts": 1,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": now,
            },
        ]

        with patch("student.supabase_client.SupabaseClient.verify_user_token", return_value=AUTH_USER):
            from student.services import StudentService
            from student.authentication import SupabaseUser

            user = SupabaseUser(
                id=STUDENT_ID,
                email="eleve@ecole.fr",
                access_token=TOKEN,
                profile=BASE_PROFILE,
                auth_user=AUTH_USER,
            )
            res = StudentService.list_available_quizzes(user, assessment_type="test")

        self.assertEqual(
            [q["id"] for q in res["quizzes"]],
            ["t-urgent", "t-due-soon", "t-upcoming", "t-completed", "t-expired"],
        )
        self.assertEqual(
            [q["priority"]["urgency"] for q in res["quizzes"]],
            ["urgent", "due_soon", "upcoming", "completed", "expired"],
        )

    def test_compute_quiz_priority_for_devoir_deadlines(self):
        now_dt = datetime(2026, 12, 22, 10, 0, tzinfo=timezone.utc)
        urgent = compute_quiz_priority(
            {"assessment_type": "devoir", "deadline_at": "2026-12-22T18:00:00Z"},
            {"state": "open"},
            now_dt,
        )
        due_soon = compute_quiz_priority(
            {"assessment_type": "devoir", "deadline_at": "2026-12-24T12:00:00Z"},
            {"state": "open"},
            now_dt,
        )
        later = compute_quiz_priority(
            {"assessment_type": "devoir", "deadline_at": "2026-12-30T12:00:00Z"},
            {"state": "open"},
            now_dt,
        )
        self.assertEqual((urgent["tier"], urgent["urgency"]), (0, "urgent"))
        self.assertEqual((due_soon["tier"], due_soon["urgency"]), (0, "due_soon"))
        self.assertEqual((later["tier"], later["urgency"]), (1, "upcoming"))

    @override_settings(
        SUPABASE_URL="https://test.supabase.co",
        SUPABASE_ANON_KEY="sb_publishable_test_key",
        SUPABASE_REQUEST_TIMEOUT=5,
    )
    @patch("student.supabase_client.SupabaseClient.verify_user_token", return_value=AUTH_USER)
    @patch("student.supabase_client.SupabaseClient.rpc")
    @patch("student.supabase_client.SupabaseClient.select")
    def test_performances_suggests_revisions_only_for_weak_subjects(self, mock_select, mock_rpc, _mock_verify):
        def select_fn(table, token, *, params=None):
            if table == "profiles":
                return [BASE_PROFILE]
            if table == "attempts":
                return [
                    {
                        "id": "att-eng",
                        "quiz_id": "q-eng-hw",
                        "attempt_number": 1,
                        "status": "submitted",
                        "score_percent": 40,
                        "updated_at": "2026-12-22T09:00:00Z",
                    },
                    {
                        "id": "att-eng-exp",
                        "quiz_id": "q-eng-hw",
                        "attempt_number": 2,
                        "status": "expired",
                        "score_percent": None,
                        "updated_at": "2026-12-22T09:30:00Z",
                    },
                    {
                        "id": "att-sci",
                        "quiz_id": "q-sci-hw",
                        "attempt_number": 1,
                        "status": "submitted",
                        "score_percent": 82,
                        "updated_at": "2026-12-22T08:00:00Z",
                    },
                ]
            if table == "quizzes":
                return [
                    {"id": "q-eng-hw", "title": "English HW", "subject": "Anglais", "assessment_type": "devoir", "show_correction": True},
                    {"id": "q-sci-hw", "title": "Science HW", "subject": "SVT", "assessment_type": "devoir", "show_correction": True},
                ]
            return []

        mock_select.side_effect = select_fn
        mock_rpc.return_value = [
            {
                "id": "rev-eng",
                "title": "English Revision",
                "subject": "Anglais",
                "assessment_type": "revision",
                "status": "published",
                "question_count": 5,
                "max_attempts": 3,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": "2026-12-22T10:00:00Z",
            },
            {
                "id": "rev-sci",
                "title": "Science Revision",
                "subject": "SVT",
                "assessment_type": "revision",
                "status": "published",
                "question_count": 5,
                "max_attempts": 3,
                "attempts_used": 0,
                "in_progress_attempt_id": None,
                "latest_attempt": None,
                "server_now": "2026-12-22T10:00:00Z",
            },
        ]

        res = self.client.get("/api/student/performances/", **_auth_header())
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [(p["subject"], p["average_score"], p["needs_improvement"]) for p in res.data["subject_priorities"]],
            [("Anglais", 40, True), ("SVT", 82, False)],
        )
        self.assertEqual([r["quiz_id"] for r in res.data["suggested_revisions"]], ["rev-eng"])


@override_settings(
    SUPABASE_URL="https://test.supabase.co",
    SUPABASE_ANON_KEY="sb_publishable_test_key",
    SUPABASE_REQUEST_TIMEOUT=5,
    GEMINI_API_KEY="test-gemini-key",
    GEMINI_MODEL="gemini-3.5-flash-lite",
)
class StudentPdfQuizApiTests(APITestCase):
    """End-to-end & isolation tests for Gemini student PDF quiz endpoints."""

    OTHER_STUDENT_ID = "99999999-9999-9999-9999-999999999999"

    def _minimal_pdf_bytes(self) -> bytes:
        # Valid minimal 1-page PDF containing readable course text
        return (
            b"%PDF-1.4\n"
            b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
            b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
            b"4 0 obj << /Length 74 >> stream\n"
            b"BT /F1 12 Tf 20 80 Td (Photosynthesis converts sunlight into chemical energy in plants.) Tj ET\n"
            b"endstream endobj\n"
            b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
            b"xref\n0 6\n"
            b"0000000000 65535 f \n"
            b"0000000009 00000 n \n"
            b"0000000058 00000 n \n"
            b"0000000115 00000 n \n"
            b"0000000241 00000 n \n"
            b"0000000365 00000 n \n"
            b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n435\n%%EOF\n"
        )

    def _mock_auth(self, user_id: str):
        def select_fn(table, token, *, params=None):
            if table == "profiles":
                return [{**BASE_PROFILE, "id": user_id}]
            return []

        return (
            patch("student.supabase_client.SupabaseClient.verify_user_token", return_value={"id": user_id, "email": "eleve@ecole.fr"}),
            patch("student.supabase_client.SupabaseClient.select", side_effect=select_fn),
        )

    @patch("student.pdf_service.requests.post")
    def test_full_pdf_workflow_and_strict_student_isolation(self, mock_gemini_post):
        from django.core.files.uploadedfile import SimpleUploadedFile

        mock_gemini_post.return_value = _mock_response(
            200,
            {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": (
                                        '[{"prompt":"What does photosynthesis convert sunlight into?",'
                                        '"question_type":"mcq",'
                                        '"options":["Chemical energy","Sound energy","Kinetic energy","Nuclear energy"],'
                                        '"correct_index":0,'
                                        '"explanation":"Plants store solar energy as chemical energy.",'
                                        '"difficulty":"facile",'
                                        '"source_reference":"Page 1"},'
                                        '{"prompt":"Photosynthesis occurs in plants.",'
                                        '"question_type":"true_false",'
                                        '"options":["True","False"],'
                                        '"correct_index":0,'
                                        '"explanation":"Plants perform photosynthesis using chlorophyll.",'
                                        '"difficulty":"facile",'
                                        '"source_reference":"Page 1"},'
                                        '{"prompt":"Which organism is mentioned?",'
                                        '"question_type":"mcq",'
                                        '"options":["Plants","Bacteria","Fungi","Algae"],'
                                        '"correct_index":0,'
                                        '"explanation":"The text explicitly refers to plants.",'
                                        '"difficulty":"moyen",'
                                        '"source_reference":"Page 1"}]'
                                    )
                                }
                            ]
                        }
                    }
                ]
            },
        )

        p1, p2 = self._mock_auth(STUDENT_ID)
        with p1, p2:
            pdf_file = SimpleUploadedFile(
                "photosynthesis.pdf", self._minimal_pdf_bytes(), content_type="application/pdf"
            )
            gen = self.client.post(
                "/api/student/pdf-quizzes/generate/",
                {
                    "file": pdf_file,
                    "subject": "Biology",
                    "question_count": 3,
                    "difficulty": "facile",
                    "question_style": "mixed",
                    "language": "en",
                },
                format="multipart",
                **_auth_header(),
            )
            self.assertEqual(gen.status_code, status.HTTP_201_CREATED)
            # Confirm API key passed via header, never in URL query string
            call_args, call_kwargs = mock_gemini_post.call_args
            self.assertNotIn("key=", call_args[0])
            self.assertEqual(call_kwargs["headers"]["x-goog-api-key"], "test-gemini-key")

            quiz = gen.data["quiz"]
            quiz_id = quiz["id"]
            self.assertEqual(len(quiz["questions"]), 3)
            # Preview MUST NOT expose correct answers or explanations
            self.assertNotIn("is_correct", str(quiz["questions"]))
            self.assertNotIn("explanation", str(quiz["questions"]))

            # Start attempt
            start = self.client.post(f"/api/student/pdf-quizzes/{quiz_id}/attempts/", **_auth_header())
            self.assertEqual(start.status_code, status.HTTP_200_OK)
            attempt_id = start.data["attempt"]["id"]
            self.assertIsNone(start.data["correction"])

            # Answer Q1 correctly (index 0) and Q2 incorrectly (index 1), leave Q3 blank
            q1, q2 = start.data["questions"][0], start.data["questions"][1]
            s1 = self.client.put(
                f"/api/student/pdf-attempts/{attempt_id}/answers/",
                {"question_id": q1["id"], "choice_id": q1["choices"][0]["id"]},
                format="json",
                **_auth_header(),
            )
            s2 = self.client.put(
                f"/api/student/pdf-attempts/{attempt_id}/answers/",
                {"question_id": q2["id"], "choice_id": q2["choices"][1]["id"]},
                format="json",
                **_auth_header(),
            )
            self.assertTrue(s1.data["saved"])
            self.assertTrue(s2.data["saved"])

            # Correction blocked before submit
            pre_corr = self.client.get(
                f"/api/student/pdf-attempts/{attempt_id}/correction/", **_auth_header()
            )
            self.assertEqual(pre_corr.status_code, status.HTTP_409_CONFLICT)

            # Submit & grade strictly server-side
            sub = self.client.post(
                f"/api/student/pdf-attempts/{attempt_id}/submit/", **_auth_header()
            )
            self.assertEqual(sub.status_code, status.HTTP_200_OK)
            self.assertEqual(sub.data["attempt"]["correct_count"], 1)
            self.assertEqual(sub.data["attempt"]["incorrect_count"], 1)
            self.assertEqual(sub.data["attempt"]["unanswered_count"], 1)
            self.assertEqual(sub.data["attempt"]["earned_points"], 1)
            self.assertEqual(sub.data["attempt"]["total_points"], 4)
            self.assertEqual(sub.data["attempt"]["score_percent"], 25)
            self.assertTrue(sub.data["correction"]["allowed"])
            self.assertEqual(
                sub.data["correction"]["items"][0]["source_reference"], "Page 1"
            )

        # Another student MUST NOT access, list, start, or delete the first student's quiz
        p3, p4 = self._mock_auth(self.OTHER_STUDENT_ID)
        with p3, p4:
            other_list = self.client.get("/api/student/pdf-quizzes/", **_auth_header())
            self.assertEqual(other_list.data["count"], 0)
            self.assertEqual(
                self.client.get(f"/api/student/pdf-quizzes/{quiz_id}/", **_auth_header()).status_code,
                status.HTTP_404_NOT_FOUND,
            )
            self.assertEqual(
                self.client.post(f"/api/student/pdf-quizzes/{quiz_id}/attempts/", **_auth_header()).status_code,
                status.HTTP_404_NOT_FOUND,
            )
            self.assertEqual(
                self.client.delete(f"/api/student/pdf-quizzes/{quiz_id}/", **_auth_header()).status_code,
                status.HTTP_404_NOT_FOUND,
            )
            self.assertEqual(
                self.client.get(f"/api/student/pdf-attempts/{attempt_id}/correction/", **_auth_header()).status_code,
                status.HTTP_404_NOT_FOUND,
            )

    def test_rejects_invalid_non_pdf_file(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        p1, p2 = self._mock_auth(STUDENT_ID)
        with p1, p2:
            bad_file = SimpleUploadedFile("notes.txt", b"hello world", content_type="text/plain")
            res = self.client.post(
                "/api/student/pdf-quizzes/generate/",
                {"file": bad_file, "language": "en"},
                format="multipart",
                **_auth_header(),
            )
            self.assertEqual(res.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)
            self.assertEqual(res.data["code"], "invalid_pdf")

    @override_settings(GEMINI_MODEL="gemini-deprecated-test")
    @patch("student.pdf_service.requests.post")
    def test_falls_back_on_404_model_and_never_logs_api_key(self, mock_post):
        from django.core.files.uploadedfile import SimpleUploadedFile

        deprecated_resp = _mock_response(
            404,
            {"error": {"code": 404, "message": "Model not found", "status": "NOT_FOUND"}},
        )
        ok_resp = _mock_response(
            200,
            {
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {
                            "parts": [
                                {
                                    "text": (
                                        '[{"prompt":"Q1?","question_type":"mcq",'
                                        '"options":["A","B","C","D"],"correct_index":0,'
                                        '"difficulty":"facile"},'
                                        '{"prompt":"Q2?","question_type":"true_false",'
                                        '"options":["True","False"],"correct_index":1,'
                                        '"difficulty":"moyen"},'
                                        '{"prompt":"Q3?","question_type":"mcq",'
                                        '"options":["1","2","3","4"],"correct_index":2,'
                                        '"difficulty":"difficile"}]'
                                    )
                                }
                            ]
                        },
                    }
                ]
            },
        )
        mock_post.side_effect = [deprecated_resp, ok_resp]

        p1, p2 = self._mock_auth(STUDENT_ID)
        with p1, p2, self.assertLogs("student.pdf_service", level="INFO") as logs:
            pdf_file = SimpleUploadedFile(
                "fallback.pdf", self._minimal_pdf_bytes(), content_type="application/pdf"
            )
            res = self.client.post(
                "/api/student/pdf-quizzes/generate/",
                {"file": pdf_file, "question_count": 3, "language": "en"},
                format="multipart",
                **_auth_header(),
            )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["quiz"]["model_used"], "gemini-3.5-flash-lite")
        self.assertEqual(mock_post.call_count, 2)
        joined_logs = "\n".join(logs.output)
        self.assertIn("http_status=404", joined_logs)
        self.assertIn("finish_reason=STOP", joined_logs)
        self.assertNotIn("test-gemini-key", joined_logs)
