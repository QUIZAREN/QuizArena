import fs from "node:fs";
import path from "node:path";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AnimatedNumber,
  PeriodFilterPills,
  StatsKpiCard,
  buildClassComparisonSeries,
  buildQuizComparisonSeries,
  buildQuizPeriodSummary,
  buildScoreEvolutionSeries,
  computeMaxGradeOutOfTwenty,
  filterResultsByPeriod,
} from "@/components/qa/stats-ui";
import type { TeacherResultRow } from "@/lib/api/analytics";
import type { ClassWithMembers } from "@/lib/api/classes";
import { fr } from "@/lib/i18n/locales/fr";
import { routeTree } from "@/routeTree.gen";

const enseignantLayoutSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.tsx"),
  "utf8",
);
const resultsListSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.resultats-eleves.tsx"),
  "utf8",
);
const studentProfileSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.fiche-eleve.tsx"),
  "utf8",
);
const classementSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.classement.tsx"),
  "utf8",
);
const succesSource = fs.readFileSync(
  path.resolve(__dirname, "../routes/enseignant.succes.tsx"),
  "utf8",
);

describe("Teacher Suivi et résultats navigation & pages", () => {
  it("exposes exactly the 6 expected entries in the Suivi et résultats sidebar group", () => {
    expect(fr.nav.teacher.monitoring).toBe("Suivi des épreuves");
    expect(fr.nav.teacher.resultsHome).toBe("Tableau de bord des résultats");
    expect(fr.nav.teacher.studentResults).toBe("Résultats des élèves");
    expect(fr.nav.teacher.analytics).toBe("Analyses et progression");
    expect(fr.nav.teacher.leaderboard).toBe("Classement et distinctions");
    expect(fr.nav.teacher.export).toBe("Export des résultats");

    const expectedRoutes = [
      "/enseignant/suivi",
      "/enseignant/resultats",
      "/enseignant/resultats-eleves",
      "/enseignant/analyses",
      "/enseignant/classement",
      "/enseignant/export",
    ];
    for (const r of expectedRoutes) {
      expect(enseignantLayoutSource).toContain(`to: "${r}"`);
    }

    expect(enseignantLayoutSource).not.toContain("/enseignant/fiche-eleve");
    expect(enseignantLayoutSource).not.toContain("/enseignant/succes");
  });

  it("matches all 6 statistics routes plus student profile with real studentId", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const urls = [
      "/enseignant/suivi",
      "/enseignant/resultats",
      "/enseignant/resultats-eleves",
      "/enseignant/analyses",
      "/enseignant/classement",
      "/enseignant/export",
      "/enseignant/fiche-eleve?studentId=11111111-1111-1111-1111-111111111111",
      "/enseignant/succes",
    ];
    for (const url of urls) {
      const matches = router.matchRoutes(url);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });

  it("links student results directly to /enseignant/fiche-eleve with real student_id", () => {
    expect(resultsListSource).toContain('to="/enseignant/fiche-eleve"');
    expect(resultsListSource).toContain("search={{ studentId: r.student_id }}");
  });

  it("includes required individual student statistics sections and merges levels into classement", () => {
    expect(studentProfileSource).toContain("Informations générales & progression");
    expect(studentProfileSource).toContain("Évolution des performances");
    expect(studentProfileSource).toContain("Points forts");
    expect(studentProfileSource).toContain("Points à renforcer");
    expect(studentProfileSource).toContain("Historique des épreuves");

    expect(classementSource).toContain("Niveaux et progression");
    expect(classementSource).toContain("Leaderboard");
    expect(succesSource).toContain('<Navigate to="/enseignant/classement" replace />');
  });
});

function makeResult(overrides: Partial<TeacherResultRow>): TeacherResultRow {
  return {
    attempt_id: "a-1",
    quiz_id: "q-1",
    quiz_title: "Quiz Algèbre",
    subject: "Mathématiques",
    assessment_type: "devoir",
    passing_score_percent: 50,
    student_id: "s-1",
    student_name: "Lina",
    student_grade: "5e",
    status: "submitted",
    score_percent: 80,
    earned_points: 8,
    total_points: 10,
    correct_count: 4,
    incorrect_count: 1,
    unanswered_count: 0,
    duration_elapsed_seconds: 120,
    submitted_at: "2026-12-20T10:00:00Z",
    expired_at: null,
    started_at: "2026-12-20T09:58:00Z",
    smartguard_count: 0,
    smartguard_penalized_count: 0,
    smartguard_invalidated_count: 0,
    has_fraud_suspicion: false,
    ...overrides,
  };
}

describe("Statistics Dashboard aggregations & animated UI", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("filters results by period accurately using real timestamps", () => {
    const now = new Date("2026-12-23T12:00:00Z").getTime();
    const rows = [
      makeResult({ attempt_id: "recent", submitted_at: "2026-12-21T10:00:00Z" }),
      makeResult({ attempt_id: "month", submitted_at: "2026-12-01T10:00:00Z" }),
      makeResult({ attempt_id: "old", submitted_at: "2026-08-01T10:00:00Z" }),
    ];

    expect(filterResultsByPeriod(rows, "7d", now).map((r) => r.attempt_id)).toEqual(["recent"]);
    expect(filterResultsByPeriod(rows, "30d", now).map((r) => r.attempt_id)).toEqual([
      "recent",
      "month",
    ]);
    expect(filterResultsByPeriod(rows, "all", now)).toHaveLength(3);
  });

  it("computes real score evolution, quiz comparison, and class comparison series", () => {
    const rows = [
      makeResult({
        attempt_id: "a1",
        quiz_id: "q1",
        quiz_title: "Fractions",
        student_id: "s1",
        score_percent: 60,
        submitted_at: "2026-12-18T10:00:00Z",
      }),
      makeResult({
        attempt_id: "a2",
        quiz_id: "q1",
        quiz_title: "Fractions",
        student_id: "s2",
        score_percent: 40,
        submitted_at: "2026-12-18T11:00:00Z",
      }),
      makeResult({
        attempt_id: "a3",
        quiz_id: "q2",
        quiz_title: "Géométrie",
        student_id: "s1",
        score_percent: 90,
        submitted_at: "2026-12-20T10:00:00Z",
      }),
    ];

    const evo = buildScoreEvolutionSeries(rows);
    expect(evo).toHaveLength(2);
    expect(evo[0]?.average).toBe(50);
    expect(evo[1]?.average).toBe(90);

    const quizComp = buildQuizComparisonSeries(rows);
    expect(quizComp).toHaveLength(2);
    expect(quizComp.find((q) => q.quizId === "q1")).toMatchObject({
      average: 50,
      passRate: 50,
      submittedCount: 2,
    });

    // Respects per-quiz passing_score_percent (e.g. 70% threshold -> 60% does not pass)
    const strictRows = [
      makeResult({
        attempt_id: "s1",
        quiz_id: "q-strict",
        score_percent: 60,
        passing_score_percent: 70,
      }),
      makeResult({
        attempt_id: "s2",
        quiz_id: "q-strict",
        score_percent: 75,
        passing_score_percent: 70,
      }),
    ];
    expect(buildQuizComparisonSeries(strictRows)[0]?.passRate).toBe(50);

    const classes: ClassWithMembers[] = [
      {
        id: "c1",
        teacher_id: "t1",
        name: "5e A",
        grade_level: "5e",
        subject: "Mathématiques",
        description: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        members: [
          {
            membership_id: "m1",
            student_id: "s1",
            full_name: "Lina",
            email: "lina@ecole.fr",
            grade_level: "5e",
            joined_at: "2026-12-01T00:00:00Z",
          },
        ],
      },
    ];
    const groupComp = buildClassComparisonSeries(classes, rows);
    expect(groupComp).toHaveLength(1);
    expect(groupComp[0]).toMatchObject({
      name: "5e A",
      average: 75,
      passRate: 100,
      submittedCount: 2,
    });
  });

  it("renders KPI numbers immediately when prefers-reduced-motion is enabled and updates period pills", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );

    const onPeriodChange = vi.fn();
    render(
      <div>
        <AnimatedNumber value={84} suffix=" %" />
        <StatsKpiCard label="Moyenne" numericValue={75} suffix=" %" hint="2 copies" />
        <PeriodFilterPills value="all" onChange={onPeriodChange} />
      </div>,
    );

    expect(screen.getByText("84 %")).toBeInTheDocument();
    expect(screen.getByText("75 %")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "30 jours" }));
    expect(onPeriodChange).toHaveBeenCalledWith("30d");
  });

  it("computes Note maximale (/20) from submitted graded attempts only, excluding expired/ungraded", () => {
    const rows = [
      makeResult({ attempt_id: "a1", quiz_id: "q1", status: "submitted", score_percent: 70 }),
      makeResult({ attempt_id: "a2", quiz_id: "q1", status: "submitted", score_percent: 55 }),
      makeResult({
        attempt_id: "a3",
        quiz_id: "q1",
        status: "expired",
        score_percent: 100,
      }),
      makeResult({
        attempt_id: "a4",
        quiz_id: "q1",
        status: "submitted",
        score_percent: null,
      }),
      makeResult({ attempt_id: "a5", quiz_id: "q2", status: "submitted", score_percent: 95 }),
    ];

    expect(computeMaxGradeOutOfTwenty(rows, "q1")).toEqual({
      maxScorePercent: 70,
      maxGrade20: 14,
    });
    expect(computeMaxGradeOutOfTwenty(rows, "q-empty")).toBeNull();
  });

  it("computes period-filtered quiz summary and distribution bands", () => {
    const now = Date.UTC(2026, 11, 24, 12, 0, 0);
    const rows = [
      makeResult({
        attempt_id: "r1",
        quiz_id: "q1",
        status: "submitted",
        score_percent: 85,
        submitted_at: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
      }),
      makeResult({
        attempt_id: "r2",
        quiz_id: "q1",
        status: "submitted",
        score_percent: 45,
        submitted_at: new Date(now - 20 * 24 * 60 * 60 * 1000).toISOString(),
      }),
      makeResult({
        attempt_id: "r3",
        quiz_id: "q1",
        status: "expired",
        submitted_at: null,
        expired_at: new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    ];

    const last7d = filterResultsByPeriod(rows, "7d", now);
    const summary7d = buildQuizPeriodSummary(last7d, "q1");
    expect(summary7d.submittedCount).toBe(1);
    expect(summary7d.expiredCount).toBe(1);
    expect(summary7d.averageScore).toBe(85);
    expect(summary7d.distribution.find((b) => b.label === "16–20")?.count).toBe(1);
    expect(summary7d.distribution.find((b) => b.label === "0–9")?.count).toBe(0);

    const last30d = filterResultsByPeriod(rows, "30d", now);
    const summary30d = buildQuizPeriodSummary(last30d, "q1");
    expect(summary30d.submittedCount).toBe(2);
    expect(summary30d.averageScore).toBe(65);
    expect(summary30d.distribution.find((b) => b.label === "0–9")?.count).toBe(1);
    expect(summary30d.distribution.find((b) => b.label === "16–20")?.count).toBe(1);
  });
});
