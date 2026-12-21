from datetime import datetime, timezone

from django.core.management.base import BaseCommand

from quizzes.models import Choice, Question, Quiz, QuizQuestion, StudentGroup, TimetableSlot


class Command(BaseCommand):
    help = "Seed initial groups, timetables, reusable question bank, and sample quizzes."

    def handle(self, *args, **options):
        groups = {}
        for name, level, count in [
            ("5e A", "5e", 25),
            ("5e B", "5e", 26),
            ("4e A", "4e", 24),
            ("3e A", "3e", 27),
        ]:
            obj, _ = StudentGroup.objects.get_or_create(
                name=name, defaults={"grade_level": level, "student_count": count}
            )
            groups[name] = obj

        if not TimetableSlot.objects.exists():
            slots_data = [
                # 5e A
                ("5e A", 1, "08:00", "09:00", "Mathématiques", "Salle 101", "Marie Dupont", "course"),
                ("5e A", 1, "09:00", "10:00", "Français", "Salle 204", "Karim Benali", "course"),
                ("5e A", 1, "10:30", "11:30", "SVT", "Labo 2", "Marie Dupont", "lab"),
                ("5e A", 2, "08:00", "09:30", "Histoire", "Salle 208", "Karim Benali", "course"),
                ("5e A", 2, "14:00", "15:00", "Physique-Chimie", "Labo 1", "Marie Dupont", "lab"),
                ("5e A", 3, "09:00", "10:00", "Anglais", "Salle 105", "Karim Benali", "course"),
                ("5e A", 4, "10:00", "11:30", "Mathématiques", "Salle 101", "Marie Dupont", "course"),
                ("5e A", 5, "08:00", "09:00", "Géographie", "Salle 208", "Karim Benali", "course"),
                # 5e B
                ("5e B", 1, "08:00", "09:00", "Français", "Salle 204", "Karim Benali", "course"),
                ("5e B", 1, "10:00", "11:00", "Histoire", "Salle 208", "Karim Benali", "course"),
                ("5e B", 1, "14:00", "15:00", "SVT", "Labo 2", "Marie Dupont", "lab"),
                ("5e B", 2, "08:30", "10:00", "Mathématiques", "Salle 101", "Marie Dupont", "course"),
                ("5e B", 2, "10:30", "11:30", "Anglais", "Salle 105", "Karim Benali", "course"),
                ("5e B", 2, "14:00", "15:30", "Physique-Chimie", "Labo 1", "Marie Dupont", "lab"),
                ("5e B", 3, "08:00", "09:00", "EPS", "Gymnase", "M. Leroy", "course"),
                ("5e B", 4, "09:00", "10:00", "Mathématiques", "Salle 101", "Marie Dupont", "course"),
                ("5e B", 5, "09:00", "10:30", "Devoir surveillé Histoire", "Salle 208", "Karim Benali", "exam"),
                # 4e A
                ("4e A", 1, "09:00", "10:30", "Mathématiques", "Salle 102", "Marie Dupont", "course"),
                ("4e A", 1, "13:30", "15:00", "Physique-Chimie", "Labo 1", "Marie Dupont", "lab"),
                ("4e A", 2, "08:00", "09:00", "Anglais", "Salle 106", "Karim Benali", "course"),
                ("4e A", 3, "10:00", "11:00", "SVT", "Labo 2", "Marie Dupont", "lab"),
                ("4e A", 4, "08:00", "09:30", "Histoire", "Salle 209", "Karim Benali", "course"),
                # 3e A
                ("3e A", 1, "10:00", "11:30", "Mathématiques", "Salle 103", "Marie Dupont", "course"),
                ("3e A", 2, "09:00", "10:00", "SVT", "Labo 2", "Marie Dupont", "lab"),
                ("3e A", 3, "08:00", "09:30", "Français", "Salle 204", "Karim Benali", "course"),
                ("3e A", 5, "08:00", "09:00", "Brevet blanc — Histoire", "Salle Poly", "Karim Benali", "exam"),
            ]
            TimetableSlot.objects.bulk_create(
                [
                    TimetableSlot(
                        group=groups[g],
                        day_of_week=d,
                        start_time=st,
                        end_time=et,
                        subject=sub,
                        room=room,
                        teacher_name=tn,
                        slot_type=st_type,
                    )
                    for g, d, st, et, sub, room, tn, st_type in slots_data
                ]
            )

        if not Question.objects.exists():
            sample_questions = [
                ("Quelle fraction est égale à 0,5 ?", "Mathématiques", "facile", 2, "manuelle", ["1/4", "1/2", "2/3", "5/100"], 1, "0,5 = 1/2."),
                ("Combien font 1/4 + 1/2 ?", "Mathématiques", "facile", 2, "manuelle", ["2/6", "3/4", "1/8", "2/4"], 1, "1/4 + 2/4 = 3/4."),
                ("Dans un triangle rectangle de côtés 3 et 4, quelle est l’hypoténuse ?", "Mathématiques", "moyen", 2, "import_csv", ["4", "5", "6", "7"], 1, "√(3²+4²) = 5."),
                ("À quelle température l’eau pure bout-elle au niveau de la mer ?", "Physique-Chimie", "facile", 1, "import_csv", ["0 °C", "50 °C", "100 °C", "120 °C"], 2, "100 °C à pression normale."),
                ("Quel gaz les plantes absorbent-elles pendant la photosynthèse ?", "SVT", "moyen", 2, "pdf", ["Dioxygène", "Dioxyde de carbone", "Diazote", "Hélium"], 1, "Le CO₂."),
                ("En quelle année a eu lieu la prise de la Bastille ?", "Histoire", "facile", 2, "bibliotheque", ["1776", "1789", "1799", "1815"], 1, "14 juillet 1789."),
            ]
            created_qs = []
            for prompt, subject, diff, pts, src, opts, correct_idx, exp in sample_questions:
                q = Question.objects.create(
                    prompt=prompt,
                    subject=subject,
                    difficulty=diff,
                    points=pts,
                    source=src,
                    explanation=exp,
                )
                Choice.objects.bulk_create(
                    [
                        Choice(question=q, label=opt, is_correct=(i == correct_idx), position=i)
                        for i, opt in enumerate(opts)
                    ]
                )
                created_qs.append(q)

            if not Quiz.objects.exists():
                qz = Quiz.objects.create(
                    title="Les fractions et les décimaux",
                    description="Test live sur les fractions simples et écritures décimales.",
                    subject="Mathématiques",
                    grade_level="5e",
                    group=groups["5e B"],
                    assessment_type=Quiz.AssessmentType.TEST,
                    status=Quiz.Status.PUBLISHED,
                    scheduled_start_at=datetime(2027, 1, 11, 11, 30, tzinfo=timezone.utc),
                    duration_minutes=20,
                    points_per_question_default=2,
                    passing_score_percent=50,
                )
                for idx, q in enumerate(created_qs[:3]):
                    QuizQuestion.objects.create(quiz=qz, question=q, position=idx)

        self.stdout.write(self.style.SUCCESS("QuizArena demo data seeded successfully."))
