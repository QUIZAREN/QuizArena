import type {
  AssessmentType,
  AttemptStatus,
  QuestionDifficulty,
  QuestionSource,
  QuizStatus,
} from "@/lib/supabase/database.types";

/** Canonical Computer Science modules and school grade levels. */
export const SUBJECTS = [
  "Algorithmique",
  "Architecture des ordinateurs",
  "Programmation Web",
  "Bases de données",
  "Réseaux informatiques",
  "Systèmes d'exploitation",
  "Structures de données",
] as const;

export const GRADE_LEVELS = ["6e", "5e", "4e", "3e", "Seconde", "Première", "Terminale"] as const;

/** Fixed Test timing constants (mandatory business rules). */
export const TEST_EARLY_OPEN_MINUTES = 15;
export const TEST_COUNTDOWN_SECONDS = 3;
export const TEST_QUESTION_DURATION_SECONDS = 25;

/** Mandatory gamification rule: 100 accumulated earned points per level. */
export const POINTS_PER_LEVEL = 100;

export const ASSESSMENT_TYPE_LABELS: Record<AssessmentType, string> = {
  revision: "Révision",
  devoir: "Devoir",
  test: "Test",
};

export const ASSESSMENT_TYPE_DESCRIPTIONS: Record<AssessmentType, string> = {
  revision:
    "Ouvert à tous les élèves une fois publié, sans échéance, minuteur strict ni SmartGuard.",
  devoir:
    "Réservé aux destinataires choisis, avec période de disponibilité, minuteur personnel et SmartGuard.",
  test: "Épreuve synchronisée : salle d’attente 15 min avant, 3 s de décompte, 25 s par question.",
};

export const QUIZ_STATUS_LABELS: Record<QuizStatus, string> = {
  draft: "Brouillon",
  published: "Publié",
  archived: "Archivé",
};

export const ATTEMPT_STATUS_LABELS: Record<AttemptStatus | "not_started", string> = {
  not_started: "Non commencé",
  in_progress: "En cours",
  submitted: "Remis",
  expired: "Expiré",
};

export const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  facile: "Facile",
  moyen: "Moyen",
  difficile: "Difficile",
};

export const SOURCE_LABELS: Record<QuestionSource, string> = {
  manuelle: "Manuelle",
  bibliotheque: "Bibliothèque",
  import_csv: "Import CSV",
  import_json: "Import JSON",
  pdf: "PDF",
};

/** Computes level progress strictly using 100 accumulated earned points per level. */
export function computeLevelProgress(totalEarnedPoints: number): {
  level: number;
  pointsInCurrentLevel: number;
  pointsToNextLevel: number;
  progressPercent: number;
} {
  const safePoints = Math.max(0, Math.floor(totalEarnedPoints));
  const level = Math.floor(safePoints / POINTS_PER_LEVEL) + 1;
  const pointsInCurrentLevel = safePoints % POINTS_PER_LEVEL;
  const pointsToNextLevel = POINTS_PER_LEVEL - pointsInCurrentLevel;
  const progressPercent = Math.round((pointsInCurrentLevel / POINTS_PER_LEVEL) * 100);
  return {
    level,
    pointsInCurrentLevel,
    pointsToNextLevel,
    progressPercent,
  };
}

/** Converts percentage score (0–100) to French /20 grade rounded to 1 decimal. */
export function percentToOutOfTwenty(scorePercent: number): number {
  const clamped = Math.max(0, Math.min(100, scorePercent));
  return Math.round((clamped / 5) * 10) / 10;
}

/** Confirmed French /20-equivalent score distribution bands. */
export const SCORE_DISTRIBUTION_BANDS = [
  { key: "0-9", label: "0–9", minPercent: 0, maxPercent: 49.999 },
  { key: "10-11", label: "10–11", minPercent: 50, maxPercent: 59.999 },
  { key: "12-13", label: "12–13", minPercent: 60, maxPercent: 69.999 },
  { key: "14-15", label: "14–15", minPercent: 70, maxPercent: 79.999 },
  { key: "16-20", label: "16–20", minPercent: 80, maxPercent: 100 },
] as const;

export function getScoreBandKey(scorePercent: number): string {
  const s = Math.max(0, Math.min(100, scorePercent));
  if (s < 50) return "0-9";
  if (s < 60) return "10-11";
  if (s < 70) return "12-13";
  if (s < 80) return "14-15";
  return "16-20";
}

export function computeScoreDistribution(scores: readonly number[]) {
  const counts = new Map<string, number>();
  for (const band of SCORE_DISTRIBUTION_BANDS) counts.set(band.key, 0);
  for (const score of scores) {
    const key = getScoreBandKey(score);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return SCORE_DISTRIBUTION_BANDS.map((band) => ({
    label: band.label,
    min_percent: Math.floor(band.minPercent),
    max_percent: Math.floor(band.maxPercent),
    count: counts.get(band.key) ?? 0,
  }));
}

/** Student availability label & state computed from canonical timestamps. */
export type StudentQuizAvailability =
  | "open"
  | "in_progress"
  | "upcoming"
  | "waiting_room"
  | "live"
  | "closed"
  | "completed"
  | "expired";

export interface StudentQuizTimingInput {
  assessment_type: AssessmentType;
  available_from: string | null;
  deadline_at: string | null;
  scheduled_start_at: string | null;
  early_open_minutes: number | null;
  countdown_seconds: number | null;
  question_duration_seconds: number | null;
  question_count: number;
  max_attempts: number;
  attempts_used: number;
  in_progress_attempt_id: string | null;
  latest_attempt: {
    status: AttemptStatus;
  } | null;
}

export function resolveStudentQuizAvailability(
  quiz: StudentQuizTimingInput,
  nowMs: number,
): {
  state: StudentQuizAvailability;
  label: string;
  canStartOrResume: boolean;
} {
  if (quiz.in_progress_attempt_id) {
    if (quiz.assessment_type === "test" && quiz.scheduled_start_at) {
      const startMs = new Date(quiz.scheduled_start_at).getTime();
      if (nowMs < startMs) {
        return { state: "waiting_room", label: "Salle d’attente ouverte", canStartOrResume: true };
      }
      const endMs =
        startMs +
        (quiz.countdown_seconds ?? TEST_COUNTDOWN_SECONDS) * 1000 +
        quiz.question_count *
          (quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS) *
          1000;
      if (nowMs < endMs) {
        return { state: "live", label: "En direct", canStartOrResume: true };
      }
      return { state: "completed", label: "Terminé", canStartOrResume: false };
    }
    return { state: "in_progress", label: "Reprendre", canStartOrResume: true };
  }

  if (quiz.attempts_used >= quiz.max_attempts) {
    if (quiz.latest_attempt?.status === "expired") {
      return { state: "expired", label: "Expiré", canStartOrResume: false };
    }
    return { state: "completed", label: "Terminé", canStartOrResume: false };
  }

  if (quiz.assessment_type === "revision") {
    return { state: "open", label: "Ouvert", canStartOrResume: true };
  }

  if (quiz.assessment_type === "devoir") {
    const startMs = quiz.available_from ? new Date(quiz.available_from).getTime() : null;
    const deadlineMs = quiz.deadline_at ? new Date(quiz.deadline_at).getTime() : null;
    if (startMs !== null && nowMs < startMs) {
      return { state: "upcoming", label: "Bientôt", canStartOrResume: false };
    }
    if (deadlineMs !== null && nowMs >= deadlineMs) {
      return { state: "closed", label: "Clôturé", canStartOrResume: false };
    }
    return { state: "open", label: "Ouvert", canStartOrResume: true };
  }

  // Test
  if (!quiz.scheduled_start_at) {
    return { state: "upcoming", label: "Non planifié", canStartOrResume: false };
  }
  const startMs = new Date(quiz.scheduled_start_at).getTime();
  const earlyMs = startMs - (quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES) * 60_000;
  const countdownMs = (quiz.countdown_seconds ?? TEST_COUNTDOWN_SECONDS) * 1000;
  const qDurMs = (quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS) * 1000;
  const endMs = startMs + countdownMs + quiz.question_count * qDurMs;

  if (nowMs < earlyMs) {
    return { state: "upcoming", label: "À venir", canStartOrResume: false };
  }
  if (nowMs < startMs) {
    return { state: "waiting_room", label: "Salle d’attente ouverte", canStartOrResume: true };
  }
  if (nowMs < endMs) {
    return { state: "live", label: "En direct", canStartOrResume: true };
  }
  return { state: "closed", label: "Terminé", canStartOrResume: false };
}

/**
 * Pure server-authoritative timeline calculator for synchronized Test mode.
 * Used both for client tick interpolation (anchored to server clock offset)
 * and unit tests.
 */
export type TestPhase = "too_early" | "waiting" | "countdown" | "active" | "finished";

export function computeTestTimeline(params: {
  scheduledStartMs: number;
  questionCount: number;
  nowMs: number;
  earlyOpenMinutes?: number;
  countdownSeconds?: number;
  questionDurationSeconds?: number;
}): {
  phase: TestPhase;
  openAtMs: number;
  questionsStartAtMs: number;
  endsAtMs: number;
  waitingRemainingSeconds: number;
  countdownRemainingSeconds: number;
  activeQuestionIndex: number | null;
  questionRemainingSeconds: number | null;
} {
  const earlyOpenMinutes = params.earlyOpenMinutes ?? TEST_EARLY_OPEN_MINUTES;
  const countdownSeconds = params.countdownSeconds ?? TEST_COUNTDOWN_SECONDS;
  const questionDurationSeconds = params.questionDurationSeconds ?? TEST_QUESTION_DURATION_SECONDS;

  const openAtMs = params.scheduledStartMs - earlyOpenMinutes * 60_000;
  const questionsStartAtMs = params.scheduledStartMs + countdownSeconds * 1000;
  const endsAtMs = questionsStartAtMs + params.questionCount * questionDurationSeconds * 1000;

  if (params.nowMs < openAtMs) {
    return {
      phase: "too_early",
      openAtMs,
      questionsStartAtMs,
      endsAtMs,
      waitingRemainingSeconds: Math.max(
        0,
        Math.ceil((params.scheduledStartMs - params.nowMs) / 1000),
      ),
      countdownRemainingSeconds: countdownSeconds,
      activeQuestionIndex: null,
      questionRemainingSeconds: null,
    };
  }
  if (params.nowMs < params.scheduledStartMs) {
    return {
      phase: "waiting",
      openAtMs,
      questionsStartAtMs,
      endsAtMs,
      waitingRemainingSeconds: Math.max(
        0,
        Math.ceil((params.scheduledStartMs - params.nowMs) / 1000),
      ),
      countdownRemainingSeconds: countdownSeconds,
      activeQuestionIndex: null,
      questionRemainingSeconds: null,
    };
  }
  if (params.nowMs < questionsStartAtMs) {
    return {
      phase: "countdown",
      openAtMs,
      questionsStartAtMs,
      endsAtMs,
      waitingRemainingSeconds: 0,
      countdownRemainingSeconds: Math.max(0, Math.ceil((questionsStartAtMs - params.nowMs) / 1000)),
      activeQuestionIndex: null,
      questionRemainingSeconds: null,
    };
  }
  if (params.nowMs < endsAtMs && params.questionCount > 0) {
    const elapsedMs = params.nowMs - questionsStartAtMs;
    const qDurMs = questionDurationSeconds * 1000;
    const index = Math.min(params.questionCount - 1, Math.floor(elapsedMs / qDurMs));
    const qElapsedMs = elapsedMs - index * qDurMs;
    const qRemaining = Math.max(0, Math.ceil((qDurMs - qElapsedMs) / 1000));
    return {
      phase: "active",
      openAtMs,
      questionsStartAtMs,
      endsAtMs,
      waitingRemainingSeconds: 0,
      countdownRemainingSeconds: 0,
      activeQuestionIndex: index,
      questionRemainingSeconds: qRemaining,
    };
  }

  return {
    phase: "finished",
    openAtMs,
    questionsStartAtMs,
    endsAtMs,
    waitingRemainingSeconds: 0,
    countdownRemainingSeconds: 0,
    activeQuestionIndex: null,
    questionRemainingSeconds: null,
  };
}

/**
 * Computes effective personal Devoir expiration timestamp:
 * min(startedAt + duration, globalDeadline).
 */
export function computeDevoirExpiresAtMs(params: {
  startedAtMs: number;
  durationSeconds: number;
  deadlineAtMs: number;
}): number {
  return Math.min(params.startedAtMs + params.durationSeconds * 1000, params.deadlineAtMs);
}

/** SmartGuard is strictly disabled for Révision, active for Devoir and Test. */
export function isSmartGuardRequired(assessmentType: AssessmentType): boolean {
  return assessmentType !== "revision";
}

export function formatDateTimeFr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "—";
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0 && rem > 0) return `${m} min ${String(rem).padStart(2, "0")} s`;
  if (m > 0) return `${m} min`;
  return `${rem} s`;
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Threshold below which a subject is considered needing improvement (0–49 red, 50–74 orange, 75–100 green). */
export const SUBJECT_IMPROVEMENT_THRESHOLD = 75;

export interface SubjectPerformanceInput {
  subject: string;
  status: AttemptStatus;
  score_percent: number | null;
}

export interface SubjectPerformance {
  subject: string;
  average: number;
  count: number;
  needsImprovement: boolean;
}

/**
 * Computes per-subject performance strictly from actual graded attempts
 * (`status === "submitted"` and `score_percent !== null`).
 * Incomplete, ungraded, and expired attempts are always excluded.
 * Sorted from lowest average (highest priority) to highest.
 */
export function computeSubjectPerformances(
  attempts: readonly SubjectPerformanceInput[],
): SubjectPerformance[] {
  const bySubject = new Map<string, number[]>();
  for (const attempt of attempts) {
    if (attempt.status !== "submitted" || attempt.score_percent === null) continue;
    const subject = attempt.subject?.trim();
    if (!subject || subject === "—") continue;
    const list = bySubject.get(subject) ?? [];
    list.push(Math.max(0, Math.min(100, attempt.score_percent)));
    bySubject.set(subject, list);
  }

  return Array.from(bySubject.entries())
    .map(([subject, scores]) => {
      const average = Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);
      return {
        subject,
        average,
        count: scores.length,
        needsImprovement: average < SUBJECT_IMPROVEMENT_THRESHOLD,
      };
    })
    .sort((a, b) => a.average - b.average || a.subject.localeCompare(b.subject));
}

export interface RevisionQuizCandidate {
  id: string;
  title: string;
  subject: string;
  assessment_type: AssessmentType;
  status: QuizStatus;
  question_count: number;
}

export interface RecommendedRevision<T extends RevisionQuizCandidate = RevisionQuizCandidate> {
  quiz: T;
  subjectAverage: number;
  subjectAttemptCount: number;
}

/**
 * Recommends published revision quizzes strictly for subjects that need improvement
 * (`average < 75%`), ordered by lowest subject percentage first.
 */
export function recommendRevisionsBySubject<T extends RevisionQuizCandidate>(
  quizzes: readonly T[],
  subjectPerformances: readonly SubjectPerformance[],
): RecommendedRevision<T>[] {
  const perfBySubject = new Map<string, SubjectPerformance>();
  for (const perf of subjectPerformances) {
    if (perf.needsImprovement) {
      perfBySubject.set(perf.subject, perf);
    }
  }

  return quizzes
    .filter(
      (q) =>
        q.assessment_type === "revision" &&
        q.status === "published" &&
        perfBySubject.has(q.subject),
    )
    .map((quiz) => {
      const perf = perfBySubject.get(quiz.subject)!;
      return {
        quiz,
        subjectAverage: perf.average,
        subjectAttemptCount: perf.count,
      };
    })
    .sort(
      (a, b) =>
        a.subjectAverage - b.subjectAverage ||
        a.quiz.subject.localeCompare(b.quiz.subject) ||
        a.quiz.title.localeCompare(b.quiz.title),
    );
}
