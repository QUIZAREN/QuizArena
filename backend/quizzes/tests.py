from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase

from quizzes.models import Question, Quiz, StudentGroup


class QuizArenaTeacherApiTests(APITestCase):
    """End-to-end integration tests for the layered Django REST Framework teacher API."""

    def setUp(self):
        call_command("seed_quizarena", verbosity=0)
        self.group_5b = StudentGroup.objects.get(name="5e B")

    def test_health_and_openapi_docs(self):
        health = self.client.get("/api/health/")
        self.assertEqual(health.status_code, status.HTTP_200_OK)
        self.assertTrue(health.data["ok"])

        schema = self.client.get("/api/schema/")
        self.assertEqual(schema.status_code, status.HTTP_200_OK)

        docs = self.client.get("/docs/")
        self.assertEqual(docs.status_code, status.HTTP_200_OK)

    def test_dashboard_and_timetable_conflict_detection(self):
        dash = self.client.get("/api/dashboard/")
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(dash.data["stats"]["question_bank_count"], 6)

        # Monday 2027-01-11 08:15 overlaps with Français (08:00-09:00) for 5e B
        conflict = self.client.post(
            "/api/timetable/check-availability/",
            {
                "group_id": self.group_5b.id,
                "date": "2027-01-11",
                "start_time": "08:15",
                "duration_minutes": 30,
            },
            format="json",
        )
        self.assertEqual(conflict.status_code, status.HTTP_200_OK)
        self.assertFalse(conflict.data["available"])
        self.assertGreaterEqual(len(conflict.data["conflicts"]), 1)
        self.assertGreaterEqual(len(conflict.data["suggested_slots"]), 1)

        # Creating a Live test on a conflicting slot MUST return 409 Conflict
        blocked = self.client.post(
            "/api/quizzes/",
            {
                "title": "Test en conflit",
                "subject": "Mathématiques",
                "assessment_type": "test",
                "group_id": self.group_5b.id,
                "scheduled_start_at": "2027-01-11T08:15:00Z",
                "duration_minutes": 30,
            },
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("availability", blocked.data)

    def test_quiz_crud_question_bank_and_publish_flow(self):
        # Free slot: Monday 2027-01-11 16:00
        created = self.client.post(
            "/api/quizzes/",
            {
                "title": "Évaluation Équations",
                "description": "Équations du 1er degré",
                "subject": "Mathématiques",
                "grade_level": "5e",
                "assessment_type": "test",
                "group_id": self.group_5b.id,
                "scheduled_start_at": "2027-01-11T16:00:00Z",
                "duration_minutes": 25,
                "points_per_question_default": 2,
                "negative_marking": 0.5,
                "passing_score_percent": 60,
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        quiz_id = created.data["quiz"]["id"]

        # Publishing empty quiz must return 422 Unprocessable Entity
        empty_pub = self.client.patch(
            f"/api/quizzes/{quiz_id}/status/", {"status": "published"}, format="json"
        )
        self.assertEqual(empty_pub.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)

        # Attach new question
        attach = self.client.post(
            f"/api/quizzes/{quiz_id}/questions/",
            {
                "question": {
                    "prompt": "Résolvez 2x = 10",
                    "subject": "Mathématiques",
                    "difficulty": "facile",
                    "points": 2,
                    "negative_points": 0.5,
                    "choices": [
                        {"label": "x = 2", "is_correct": False},
                        {"label": "x = 5", "is_correct": True},
                        {"label": "x = 8", "is_correct": False},
                    ],
                }
            },
            format="json",
        )
        self.assertEqual(attach.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(attach.data["quiz"]["questions"]), 1)

        # Publish & update
        pub = self.client.patch(
            f"/api/quizzes/{quiz_id}/status/", {"status": "published"}, format="json"
        )
        self.assertEqual(pub.status_code, status.HTTP_200_OK)
        self.assertEqual(pub.data["quiz"]["status"], "published")

        upd = self.client.put(
            f"/api/quizzes/{quiz_id}/", {"title": "Évaluation Équations V2"}, format="json"
        )
        self.assertEqual(upd.status_code, status.HTTP_200_OK)
        self.assertEqual(upd.data["quiz"]["title"], "Évaluation Équations V2")

        # Delete quiz (question remains in reusable bank)
        delete_resp = self.client.delete(f"/api/quizzes/{quiz_id}/")
        self.assertEqual(delete_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(Question.objects.filter(prompt="Résolvez 2x = 10").exists())

    def test_csv_json_import_export(self):
        csv_payload = "\n".join(
            [
                "question;reponse_1;reponse_2;reponse_3;reponse_4;bonne_reponse;matiere;difficulte;points",
                "Combien font 6 x 7 ?;36;42;48;49;2;Mathématiques;facile;1",
            ]
        )
        imp_csv = self.client.post(
            "/api/questions/import/",
            {"format": "csv", "content": csv_payload, "default_subject": "Mathématiques"},
            format="json",
        )
        self.assertEqual(imp_csv.status_code, status.HTTP_201_CREATED)
        self.assertEqual(imp_csv.data["imported_count"], 1)

        exp_csv = self.client.get("/api/questions/export/?format=csv")
        self.assertEqual(exp_csv.status_code, status.HTTP_200_OK)
        self.assertIn("6 x 7", exp_csv.content.decode("utf-8"))

        exp_json = self.client.get("/api/questions/export/?format=json")
        self.assertEqual(exp_json.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(exp_json.json()["count"], 1)

    def test_pdf_generate_review_validate_and_import_workflow(self):
        gen = self.client.post(
            "/api/pdf/generate/",
            {
                "filename": "chapitre-equations.txt",
                "subject": "Mathématiques",
                "target_count": 3,
                "raw_text": (
                    "Une équation du premier degré comporte une inconnue souvent notée x. "
                    "Pour équilibrer une équation, on applique la même opération aux deux membres. "
                    "La solution est la valeur numérique qui rend l'égalité parfaitement vraie."
                ),
            },
            format="json",
        )
        self.assertEqual(gen.status_code, status.HTTP_201_CREATED)
        draft = gen.data["draft"]
        first_q = draft["questions"][0]

        edit = self.client.patch(
            f"/api/pdf/draft-questions/{first_q['id']}/",
            {"prompt": "Comment équilibre-t-on une équation ?", "validated": True},
            format="json",
        )
        self.assertEqual(edit.status_code, status.HTTP_200_OK)
        self.assertTrue(edit.data["question"]["validated"])

        imp = self.client.post(f"/api/pdf/drafts/{draft['id']}/import/", {}, format="json")
        self.assertEqual(imp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(imp.data["imported_count"], 1)
        self.assertTrue(
            Question.objects.filter(prompt="Comment équilibre-t-on une équation ?", source="pdf").exists()
        )
