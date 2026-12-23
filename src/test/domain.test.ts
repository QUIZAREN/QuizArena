import { describe, expect, it } from "vitest";

import {
  computeDevoirExpiresAtMs,
  computeLevelProgress,
  computeScoreDistribution,
  computeSubjectPerformances,
  computeTestTimeline,
  getScoreBandKey,
  isSmartGuardRequired,
  percentToOutOfTwenty,
  recommendRevisionsBySubject,
  resolveStudentQuizAvailability,
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
} from "@/lib/domain/assessment";
import { scoreTone } from "@/components/qa/kit";
import { parseQuestionsCsv, parseQuestionsJson } from "@/lib/domain/import-parser";

describe("gamification level rule (100 accumulated earned points per level)", () => {
  it("computes levels accurately at boundaries", () => {
    expect(computeLevelProgress(0)).toEqual({
      level: 1,
      pointsInCurrentLevel: 0,
      pointsToNextLevel: 100,
      progressPercent: 0,
    });
    expect(computeLevelProgress(99)).toEqual({
      level: 1,
      pointsInCurrentLevel: 99,
      pointsToNextLevel: 1,
      progressPercent: 99,
    });
    expect(computeLevelProgress(100)).toEqual({
      level: 2,
      pointsInCurrentLevel: 0,
      pointsToNextLevel: 100,
      progressPercent: 0,
    });
    expect(computeLevelProgress(2450)).toEqual({
      level: 25,
      pointsInCurrentLevel: 50,
      pointsToNextLevel: 50,
      progressPercent: 50,
    });
  });

  it("clamps negative points safely to 0", () => {
    expect(computeLevelProgress(-15).level).toBe(1);
    expect(computeLevelProgress(-15).pointsInCurrentLevel).toBe(0);
  });
});

describe("French /20 score distribution bands", () => {
  it("converts percentages to /20 accurately", () => {
    expect(percentToOutOfTwenty(0)).toBe(0);
    expect(percentToOutOfTwenty(50)).toBe(10);
    expect(percentToOutOfTwenty(75)).toBe(15);
    expect(percentToOutOfTwenty(100)).toBe(20);
  });

  it("classifies scores into confirmed contiguous bands", () => {
    expect(getScoreBandKey(0)).toBe("0-9");
    expect(getScoreBandKey(49)).toBe("0-9");
    expect(getScoreBandKey(50)).toBe("10-11");
    expect(getScoreBandKey(59)).toBe("10-11");
    expect(getScoreBandKey(60)).toBe("12-13");
    expect(getScoreBandKey(69)).toBe("12-13");
    expect(getScoreBandKey(70)).toBe("14-15");
    expect(getScoreBandKey(79)).toBe("14-15");
    expect(getScoreBandKey(80)).toBe("16-20");
    expect(getScoreBandKey(100)).toBe("16-20");
  });

  it("computes counts across all 5 bands", () => {
    const dist = computeScoreDistribution([10, 49, 50, 65, 72, 80, 95, 100]);
    expect(dist.map((b) => [b.label, b.count])).toEqual([
      ["0–9", 2],
      ["10–11", 1],
      ["12–13", 1],
      ["14–15", 1],
      ["16–20", 3],
    ]);
  });
});

describe("SmartGuard assessment gating", () => {
  it("disables SmartGuard for Révision and enables it for Devoir and Test", () => {
    expect(isSmartGuardRequired("revision")).toBe(false);
    expect(isSmartGuardRequired("devoir")).toBe(true);
    expect(isSmartGuardRequired("test")).toBe(true);
  });
});

describe("Devoir personal timer & global deadline rules", () => {
  it("uses personal duration when it ends before the global deadline", () => {
    const start = Date.parse("2026-12-21T10:00:00Z");
    const deadline = Date.parse("2026-12-21T12:00:00Z");
    expect(
      computeDevoirExpiresAtMs({
        startedAtMs: start,
        durationSeconds: 1800,
        deadlineAtMs: deadline,
      }),
    ).toBe(Date.parse("2026-12-21T10:30:00Z"));
  });

  it("caps personal timer at the global deadline when starting late", () => {
    const start = Date.parse("2026-12-21T11:50:00Z");
    const deadline = Date.parse("2026-12-21T12:00:00Z");
    expect(
      computeDevoirExpiresAtMs({
        startedAtMs: start,
        durationSeconds: 1800,
        deadlineAtMs: deadline,
      }),
    ).toBe(deadline);
  });
});

describe("Test synchronized server-authoritative timeline", () => {
  const scheduledStartMs = Date.parse("2026-12-21T14:00:00Z");
  const questionCount = 4;

  it("uses fixed mandatory constants (15 min / 3 s / 25 s)", () => {
    expect(TEST_EARLY_OPEN_MINUTES).toBe(15);
    expect(TEST_COUNTDOWN_SECONDS).toBe(3);
    expect(TEST_QUESTION_DURATION_SECONDS).toBe(25);
  });

  it("blocks access before waiting room opens", () => {
    const tl = computeTestTimeline({
      scheduledStartMs,
      questionCount,
      nowMs: scheduledStartMs - 16 * 60_000,
    });
    expect(tl.phase).toBe("too_early");
    expect(tl.activeQuestionIndex).toBeNull();
  });

  it("opens waiting room exactly 15 minutes before start with questions hidden", () => {
    const tl = computeTestTimeline({
      scheduledStartMs,
      questionCount,
      nowMs: scheduledStartMs - 15 * 60_000,
    });
    expect(tl.phase).toBe("waiting");
    expect(tl.waitingRemainingSeconds).toBe(900);
    expect(tl.activeQuestionIndex).toBeNull();
  });

  it("shows 3-second countdown immediately at scheduled start", () => {
    const tl = computeTestTimeline({
      scheduledStartMs,
      questionCount,
      nowMs: scheduledStartMs + 500,
    });
    expect(tl.phase).toBe("countdown");
    expect(tl.countdownRemainingSeconds).toBe(3);
    expect(tl.activeQuestionIndex).toBeNull();
  });

  it("lands late entrants and reconnections on the exact active question & remaining time", () => {
    // 3s countdown + 25s (Q1) + 10s into Q2 = +38s after scheduled start
    const tl = computeTestTimeline({
      scheduledStartMs,
      questionCount,
      nowMs: scheduledStartMs + 38_000,
    });
    expect(tl.phase).toBe("active");
    expect(tl.activeQuestionIndex).toBe(1);
    expect(tl.questionRemainingSeconds).toBe(15);
  });

  it("marks Test finished once all 25s slots elapse", () => {
    const tl = computeTestTimeline({
      scheduledStartMs,
      questionCount,
      nowMs: scheduledStartMs + 3_000 + questionCount * 25_000,
    });
    expect(tl.phase).toBe("finished");
    expect(tl.activeQuestionIndex).toBeNull();
  });
});

describe("resolveStudentQuizAvailability", () => {
  const base = {
    available_from: null,
    deadline_at: null,
    scheduled_start_at: null,
    early_open_minutes: null,
    countdown_seconds: null,
    question_duration_seconds: null,
    question_count: 5,
    max_attempts: 2,
    attempts_used: 0,
    in_progress_attempt_id: null,
    latest_attempt: null,
  };

  it("always keeps published Révision open when attempts remain", () => {
    expect(
      resolveStudentQuizAvailability({ ...base, assessment_type: "revision" }, Date.now()),
    ).toEqual({ state: "open", label: "Ouvert", canStartOrResume: true });
  });

  it("reflects expired Devoir attempts honestly", () => {
    expect(
      resolveStudentQuizAvailability(
        {
          ...base,
          assessment_type: "devoir",
          max_attempts: 1,
          attempts_used: 1,
          latest_attempt: { status: "expired" },
        },
        Date.now(),
      ),
    ).toEqual({ state: "expired", label: "Expiré", canStartOrResume: false });
  });

  it("resumes in-progress Devoir", () => {
    expect(
      resolveStudentQuizAvailability(
        { ...base, assessment_type: "devoir", in_progress_attempt_id: "att-1" },
        Date.now(),
      ),
    ).toEqual({ state: "in_progress", label: "Reprendre", canStartOrResume: true });
  });

  it("shows waiting room for Test inside 15-minute early access window", () => {
    const now = Date.parse("2026-12-21T13:50:00Z");
    expect(
      resolveStudentQuizAvailability(
        {
          ...base,
          assessment_type: "test",
          max_attempts: 1,
          scheduled_start_at: "2026-12-21T14:00:00Z",
          early_open_minutes: 15,
          countdown_seconds: 3,
          question_duration_seconds: 25,
        },
        now,
      ),
    ).toEqual({ state: "waiting_room", label: "Salle d’attente ouverte", canStartOrResume: true });
  });
});

describe("question import parsers", () => {
  it("parses valid semicolon CSV rows and reports invalid rows", () => {
    const csv = [
      "question;reponse_1;reponse_2;reponse_3;bonne_reponse;matiere;difficulte;points",
      "Combien font 2+2 ?;3;4;5;2;Mathématiques;Facile;2",
      "Sans matière;A;B;;1;;Moyen;1",
    ].join("\n");

    const res = parseQuestionsCsv(csv);
    expect(res.questions).toHaveLength(1);
    expect(res.questions[0]?.prompt).toBe("Combien font 2+2 ?");
    expect(res.questions[0]?.choices.find((c) => c.is_correct)?.label).toBe("4");
    expect(res.errors).toHaveLength(1);
  });

  it("parses valid JSON questions and rejects multiple correct answers", () => {
    const json = JSON.stringify([
      {
        question: "Capitale de la France ?",
        matiere: "Géographie",
        difficulte: "Facile",
        points: 1,
        choices: [
          { label: "Lyon", is_correct: false },
          { label: "Paris", is_correct: true },
        ],
      },
      {
        question: "Invalide ?",
        matiere: "Histoire",
        choices: [
          { label: "A", is_correct: true },
          { label: "B", is_correct: true },
        ],
      },
    ]);

    const res = parseQuestionsJson(json);
    expect(res.questions).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
  });
});

describe("dynamic subject performance & revision recommendations", () => {
  it("maps 0-49 red (danger), 50-74 orange (warning), and 75-100 green (success)", () => {
    expect(scoreTone(0)).toBe("danger");
    expect(scoreTone(49)).toBe("danger");
    expect(scoreTone(50)).toBe("warning");
    expect(scoreTone(74)).toBe("warning");
    expect(scoreTone(75)).toBe("success");
    expect(scoreTone(100)).toBe("success");
  });

  it("excludes incomplete, ungraded, and expired attempts and re-ranks dynamically as scores improve", () => {
    const initial = computeSubjectPerformances([
      { subject: "English", status: "submitted", score_percent: 25 },
      { subject: "English", status: "expired", score_percent: null },
      { subject: "English", status: "in_progress", score_percent: 100 },
      { subject: "Mathematics", status: "submitted", score_percent: 65 },
      { subject: "Science", status: "submitted", score_percent: 85 },
    ]);

    expect(initial).toEqual([
      { subject: "English", average: 25, count: 1, needsImprovement: true },
      { subject: "Mathematics", average: 65, count: 1, needsImprovement: true },
      { subject: "Science", average: 85, count: 1, needsImprovement: false },
    ]);
    expect(scoreTone(initial[0]!.average)).toBe("danger");
    expect(scoreTone(initial[1]!.average)).toBe("warning");
    expect(scoreTone(initial[2]!.average)).toBe("success");

    const catalog = [
      {
        id: "rev-sci",
        title: "Science Review",
        subject: "Science",
        assessment_type: "revision" as const,
        status: "published" as const,
        question_count: 5,
      },
      {
        id: "rev-math",
        title: "Math Review",
        subject: "Mathematics",
        assessment_type: "revision" as const,
        status: "published" as const,
        question_count: 8,
      },
      {
        id: "rev-eng",
        title: "English Review",
        subject: "English",
        assessment_type: "revision" as const,
        status: "published" as const,
        question_count: 6,
      },
      {
        id: "hw-eng",
        title: "English Homework",
        subject: "English",
        assessment_type: "devoir" as const,
        status: "published" as const,
        question_count: 6,
      },
      {
        id: "rev-eng-draft",
        title: "English Draft",
        subject: "English",
        assessment_type: "revision" as const,
        status: "draft" as const,
        question_count: 6,
      },
    ];

    // Only published revisions for weak subjects (<75%), weakest first
    expect(recommendRevisionsBySubject(catalog, initial).map((r) => r.quiz.id)).toEqual([
      "rev-eng",
      "rev-math",
    ]);

    // English improves from 25% -> 85% average (e.g., new high graded attempt)
    const improved = computeSubjectPerformances([
      { subject: "English", status: "submitted", score_percent: 85 },
      { subject: "Mathematics", status: "submitted", score_percent: 65 },
      { subject: "Science", status: "submitted", score_percent: 85 },
    ]);
    expect(improved[0]).toEqual({
      subject: "Mathematics",
      average: 65,
      count: 1,
      needsImprovement: true,
    });
    expect(recommendRevisionsBySubject(catalog, improved).map((r) => r.quiz.id)).toEqual([
      "rev-math",
    ]);
  });
});
