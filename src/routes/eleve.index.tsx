import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Atom,
  BookOpen,
  Calculator,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Globe,
  GraduationCap,
  Languages,
  Landmark,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import {
  AssessmentTypeBadge,
  ProgressBar,
  scoreTone,
  StatusBadge,
  statusTone,
} from "@/components/qa/kit";
import { Button } from "@/components/ui/button";
import { djangoStudentApi, type DjangoStudentQuizItem } from "@/lib/api/django-student";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTimeFr, formatDurationSeconds } from "@/lib/domain/assessment";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/eleve/")({
  head: () =>
    seo("Student Dashboard", "Your level, points, upcoming tests, and available quizzes."),
  component: AccueilEleve,
});

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function getSubjectIcon(subject: string): LucideIcon {
  const s = subject.toLowerCase();
  if (s.includes("math")) return Calculator;
  if (s.includes("phys") || s.includes("chim")) return Atom;
  if (s.includes("svt") || s.includes("bio")) return FlaskConical;
  if (s.includes("hist")) return Landmark;
  if (s.includes("géo") || s.includes("geo")) return Globe;
  if (s.includes("ang") || s.includes("eng") || s.includes("fran")) return Languages;
  return BookOpen;
}

function getFirstName(fullName: string | null | undefined): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return "Student";
  return trimmed.split(/\s+/)[0] ?? "Student";
}

function getCardActionLabel(quiz: DjangoStudentQuizItem): string {
  const state = quiz.availability.state;
  if (state === "waiting_room") return "Waiting room";
  if (state === "live") return "Join test";
  if (state === "in_progress") return "Resume";
  if (state === "open") return "Start";
  if (
    state === "completed" &&
    quiz.latest_attempt?.status === "submitted" &&
    quiz.show_correction
  ) {
    return "Correction";
  }
  return "Details";
}

function formatTestSchedule(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "TBD", time: "—" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "TBD", time: "—" };
  return {
    date: d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
  };
}

function getQuizMeta(quiz: DjangoStudentQuizItem): string {
  if (quiz.assessment_type === "devoir") {
    return `${formatDurationSeconds(quiz.duration_seconds)} · ${formatDateTimeFr(quiz.deadline_at)}`;
  }
  return `${quiz.attempts_used} / ${quiz.max_attempts} attempt${quiz.max_attempts > 1 ? "s" : ""}`;
}

/* -------------------------------------------------------------------------- */
/* Circular Progress Stat (matches the two circles beside the welcome card)   */
/* -------------------------------------------------------------------------- */

function CircularStat({
  value,
  label,
  hint,
  percent,
  strokeClass,
  icon: Icon,
}: {
  value: string;
  label: string;
  hint: string;
  percent: number;
  strokeClass: string;
  icon: LucideIcon;
}) {
  const size = 132;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div
      className="group relative flex size-[132px] shrink-0 items-center justify-center rounded-full border bg-card shadow-[0_6px_24px_-12px_rgba(0,0,0,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(0,0,0,0.18)]"
      role="img"
      aria-label={`${label}: ${value} (${hint})`}
      title={hint}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-muted"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          className={cn("transition-all duration-500", strokeClass)}
        />
      </svg>
      <div className="relative z-10 flex flex-col items-center justify-center px-3 text-center">
        <Icon className="mb-1 size-4 text-muted-foreground transition-transform duration-200 group-hover:scale-110" />
        <span className="text-[22px] leading-none font-bold tracking-tight text-foreground tabular-nums">
          {value}
        </span>
        <span className="mt-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Carousel Arrow Button                                                      */
/* -------------------------------------------------------------------------- */

function CarouselArrow({
  direction,
  onClick,
  disabled,
  label,
}: {
  direction: "prev" | "next";
  onClick: () => void;
  disabled: boolean;
  label: string;
}) {
  const Icon = direction === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border bg-card text-foreground shadow-[0_4px_14px_-6px_rgba(0,0,0,0.14)] transition-all duration-200",
        "hover:border-primary/40 hover:bg-primary-soft hover:text-primary-text hover:shadow-[0_8px_18px_-8px_rgba(0,0,0,0.18)]",
        "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
        "disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-card disabled:hover:text-foreground disabled:hover:shadow-[0_4px_14px_-6px_rgba(0,0,0,0.14)]",
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Dashboard Page                                                             */
/* -------------------------------------------------------------------------- */

function AccueilEleve() {
  const { session, profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accessToken = session?.access_token ?? "";

  const dashboardQuery = useQuery({
    queryKey: ["student", "django", "dashboard", session?.user.id],
    queryFn: () => djangoStudentApi.getDashboard(accessToken),
    enabled: Boolean(accessToken),
    refetchInterval: 30_000,
  });

  const quizzesQuery = useQuery({
    queryKey: ["student", "django", "quizzes", session?.user.id],
    queryFn: () => djangoStudentApi.listQuizzes(accessToken),
    enabled: Boolean(accessToken),
    refetchInterval: 30_000,
  });

  const [startingQuizId, setStartingQuizId] = useState<string | null>(null);

  const startMutation = useMutation({
    mutationFn: (quizId: string) => djangoStudentApi.startOrResumeAttempt(accessToken, quizId),
    onMutate: (quizId) => setStartingQuizId(quizId),
    onSuccess: (payload) => {
      void queryClient.invalidateQueries({ queryKey: ["student", "django"] });
      void navigate({
        to: "/passer-le-quiz",
        search: { quizId: payload.quiz.id, attemptId: payload.attempt.id },
      });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to start this quiz.");
      void queryClient.invalidateQueries({ queryKey: ["student", "django"] });
    },
    onSettled: () => setStartingQuizId(null),
  });

  const handleCardClick = (quiz: DjangoStudentQuizItem) => {
    if (startMutation.isPending) return;

    if (quiz.availability.can_start_or_resume) {
      startMutation.mutate(quiz.id);
      return;
    }

    if (
      quiz.latest_attempt?.status === "submitted" &&
      quiz.latest_attempt.id &&
      quiz.show_correction
    ) {
      void navigate({
        to: "/passer-le-quiz",
        search: { quizId: quiz.id, attemptId: quiz.latest_attempt.id },
      });
      return;
    }

    void navigate({
      to: "/eleve/consignes",
      search: { quizId: quiz.id },
    });
  };

  // Real student identity & gamification progress from Django Student API
  const resolvedName = dashboardQuery.data?.profile.full_name ?? profile?.full_name;
  const firstName = getFirstName(resolvedName);
  const levelProgress = dashboardQuery.data?.level_progress;
  const level = levelProgress?.level ?? 1;
  const levelPercent = levelProgress?.progress_percent ?? 0;
  const totalPoints = levelProgress?.total_earned_points ?? profile?.total_earned_points ?? 0;
  const pointsToNext = levelProgress?.points_to_next_level ?? 100;

  // Separate real Tests from real Quizzes (Revision & Homework)
  const allQuizzes = quizzesQuery.data?.quizzes ?? [];
  const tests = allQuizzes.filter((q) => q.assessment_type === "test");
  const quizzes = allQuizzes.filter((q) => q.assessment_type !== "test");

  const activeTestsCount = tests.filter(
    (t) => t.availability.can_start_or_resume || t.availability.state === "upcoming",
  ).length;
  const activeQuizzesCount = quizzes.filter(
    (q) => q.availability.can_start_or_resume || q.availability.state === "upcoming",
  ).length;

  // Tests carousel: stepped 3-card window on desktop
  const [testStartIndex, setTestStartIndex] = useState(0);
  const visibleTestCount = 3;
  const maxTestIndex = Math.max(0, tests.length - visibleTestCount);
  const safeTestStart = Math.min(testStartIndex, maxTestIndex);
  const visibleTests = tests.slice(safeTestStart, safeTestStart + visibleTestCount);

  // Quizzes carousel: smooth horizontal scroll strip with working arrows
  const quizTrackRef = useRef<HTMLDivElement>(null);
  const [quizScrollState, setQuizScrollState] = useState({ canPrev: false, canNext: false });

  const syncQuizArrows = useCallback(() => {
    const el = quizTrackRef.current;
    if (!el) return;
    setQuizScrollState({
      canPrev: el.scrollLeft > 4,
      canNext: el.scrollLeft < el.scrollWidth - el.clientWidth - 4,
    });
  }, []);

  useEffect(() => {
    syncQuizArrows();
    window.addEventListener("resize", syncQuizArrows);
    return () => window.removeEventListener("resize", syncQuizArrows);
  }, [syncQuizArrows, quizzes.length]);

  const scrollQuizzes = (direction: "prev" | "next") => {
    const el = quizTrackRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction === "next" ? step : -step, behavior: "smooth" });
  };

  const isLoading = dashboardQuery.isLoading || quizzesQuery.isLoading;
  const loadError = quizzesQuery.error ?? dashboardQuery.error;

  const handleRetry = () => {
    void dashboardQuery.refetch();
    void quizzesQuery.refetch();
  };

  return (
    <div className="space-y-9">
      {/* ------------------------------------------------------------------ */}
      {/* B. Welcome Section (Wide Banner + Two Circular Stat Rings)         */}
      {/* ------------------------------------------------------------------ */}
      <section
        aria-label="Welcome summary"
        className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto]"
      >
        <div className="relative overflow-hidden rounded-[22px] bg-primary px-7 py-7 text-primary-foreground shadow-[0_12px_32px_-16px_rgba(0,0,0,0.32)] sm:px-9 sm:py-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-10 size-44 rounded-full bg-primary-foreground/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-20 -bottom-14 size-32 rounded-full bg-primary-foreground/10"
          />

          <div className="relative z-10 flex items-center justify-between gap-6">
            <div className="min-w-0 max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-foreground/15 px-3 py-1 text-xs font-semibold tracking-wide">
                <Sparkles className="size-3.5" />
                QuizArena Student
              </span>
              <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight sm:text-[32px]">
                Hello, {firstName}!
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed text-primary-foreground/85">
                {isLoading ? (
                  "Loading your tests and quizzes…"
                ) : (
                  <>
                    Welcome back! You have{" "}
                    <span className="font-semibold text-primary-foreground">
                      {activeTestsCount} {activeTestsCount === 1 ? "test" : "tests"}
                    </span>{" "}
                    and{" "}
                    <span className="font-semibold text-primary-foreground">
                      {activeQuizzesCount} {activeQuizzesCount === 1 ? "quiz" : "quizzes"}
                    </span>{" "}
                    ready or upcoming.
                  </>
                )}
              </p>
            </div>

            <div
              aria-hidden="true"
              className="hidden size-20 shrink-0 items-center justify-center rounded-2xl bg-primary-foreground/15 ring-1 ring-primary-foreground/20 sm:flex"
            >
              <GraduationCap className="size-10 text-primary-foreground" />
            </div>
          </div>
        </div>

        {/* Two circular elements representing Level & Points */}
        <div className="flex items-center justify-center gap-4 sm:gap-5 lg:justify-end">
          <CircularStat
            value={`Lv. ${level}`}
            label="Level"
            hint={`${levelPercent}% toward Level ${level + 1}`}
            percent={levelPercent}
            strokeClass="stroke-primary"
            icon={Trophy}
          />
          <CircularStat
            value={totalPoints.toLocaleString("fr-FR")}
            label="Points"
            hint={`${pointsToNext} pts remaining to reach Level ${level + 1}`}
            percent={levelPercent}
            strokeClass="stroke-primary"
            icon={Sparkles}
          />
        </div>
      </section>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            {loadError instanceof Error ? loadError.message : "Failed to load student data."}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={handleRetry}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {/* ------------------------------------------------------------------ */}
      {/* C. Tests Section (3 Horizontal Cards + Left/Right Carousel Arrows) */}
      {/* ------------------------------------------------------------------ */}
      <section aria-labelledby="dashboard-tests-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-muted text-foreground">
              <ClipboardCheck className="size-4" />
            </span>
            <h2
              id="dashboard-tests-heading"
              className="text-xl font-bold tracking-tight text-foreground"
            >
              Tests
            </h2>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
              {tests.length}
            </span>
          </div>
          <Link
            to="/eleve/quiz"
            className="group inline-flex items-center gap-1 text-sm font-semibold text-primary-text transition-colors hover:underline"
          >
            View all
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 rounded-[18px] border bg-card px-6 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading your assigned tests…
          </div>
        ) : tests.length === 0 ? (
          <div className="rounded-[18px] border bg-card px-6 py-10 text-center">
            <ClipboardCheck className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 font-medium text-foreground">No tests assigned yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Tests scheduled by your teachers will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <CarouselArrow
                direction="prev"
                label="Previous tests"
                disabled={safeTestStart === 0}
                onClick={() => setTestStartIndex((i) => Math.max(0, i - 1))}
              />

              <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleTests.map((test) => {
                  const SubjectIcon = getSubjectIcon(test.subject);
                  const schedule = formatTestSchedule(test.scheduled_start_at);
                  const isStarting = startingQuizId === test.id;

                  return (
                    <button
                      key={test.id}
                      type="button"
                      disabled={isStarting}
                      onClick={() => handleCardClick(test)}
                      className={cn(
                        "group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[18px] border bg-card p-5 text-left",
                        "shadow-[0_2px_12px_-6px_rgba(0,0,0,0.08)] transition-all duration-200",
                        "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.14)]",
                        "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                        "disabled:cursor-wait disabled:opacity-75",
                      )}
                    >
                      {/* Clean card top row (no decorative colored background) */}
                      <div className="flex w-full items-start justify-between gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-muted text-foreground/80">
                          <SubjectIcon className="size-5" />
                        </span>
                        <StatusBadge tone={statusTone(test.availability.label)}>
                          {test.availability.label}
                        </StatusBadge>
                      </div>

                      <div className="mt-4 flex flex-1 flex-col w-full">
                        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                          {test.subject}
                        </p>
                        <h3 className="mt-1 line-clamp-2 text-[16px] leading-snug font-semibold text-foreground">
                          {test.title}
                        </h3>

                        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="size-3.5 shrink-0" />
                            {schedule.date}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="size-3.5 shrink-0" />
                            {schedule.time}
                          </span>
                        </div>

                        <div className="mt-auto pt-5">
                          <div className="flex items-center justify-between border-t pt-3.5 text-xs text-muted-foreground">
                            <span className="font-medium">
                              {test.question_count} question{test.question_count > 1 ? "s" : ""}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-primary-text">
                              {isStarting ? (
                                <>
                                  <Loader2 className="size-3.5 animate-spin" />
                                  Opening…
                                </>
                              ) : (
                                <>
                                  {getCardActionLabel(test)}
                                  <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <CarouselArrow
                direction="next"
                label="Next tests"
                disabled={safeTestStart >= maxTestIndex}
                onClick={() => setTestStartIndex((i) => Math.min(maxTestIndex, i + 1))}
              />
            </div>

            {maxTestIndex > 0 ? (
              <div className="mt-4 flex items-center justify-center gap-1.5" aria-hidden="true">
                {Array.from({ length: maxTestIndex + 1 }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setTestStartIndex(idx)}
                    className={cn(
                      "h-1.5 cursor-pointer rounded-full transition-all duration-200",
                      idx === safeTestStart
                        ? "w-6 bg-primary"
                        : "w-1.5 bg-border hover:bg-muted-foreground/40",
                    )}
                  />
                ))}
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* D. Quizzes Section (Horizontal Carousel + Left/Right Arrows)       */}
      {/* ------------------------------------------------------------------ */}
      <section aria-labelledby="dashboard-quizzes-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-muted text-foreground">
              <Layers className="size-4" />
            </span>
            <h2
              id="dashboard-quizzes-heading"
              className="text-xl font-bold tracking-tight text-foreground"
            >
              Quizzes
            </h2>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
              {quizzes.length}
            </span>
          </div>
          <Link
            to="/eleve/quiz"
            className="group inline-flex items-center gap-1 text-sm font-semibold text-primary-text transition-colors hover:underline"
          >
            View all
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 rounded-[18px] border bg-card px-6 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading your available quizzes…
          </div>
        ) : quizzes.length === 0 ? (
          <div className="rounded-[18px] border bg-card px-6 py-10 text-center">
            <Layers className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 font-medium text-foreground">No quizzes available yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Published revision quizzes and assigned homework will appear here.
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <CarouselArrow
              direction="prev"
              label="Previous quizzes"
              disabled={!quizScrollState.canPrev}
              onClick={() => scrollQuizzes("prev")}
            />

            <div
              ref={quizTrackRef}
              onScroll={syncQuizArrows}
              className="flex min-w-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {quizzes.map((quiz) => {
                const QuizIcon = getSubjectIcon(quiz.subject);
                const isStarting = startingQuizId === quiz.id;
                const submittedScore =
                  quiz.latest_attempt?.status === "submitted" &&
                  quiz.latest_attempt.score_percent !== null
                    ? quiz.latest_attempt.score_percent
                    : null;

                return (
                  <button
                    key={quiz.id}
                    type="button"
                    disabled={isStarting}
                    onClick={() => handleCardClick(quiz)}
                    className={cn(
                      "group flex w-[238px] shrink-0 snap-start cursor-pointer flex-col overflow-hidden rounded-[18px] border bg-card p-5 text-left sm:w-[252px]",
                      "shadow-[0_2px_12px_-6px_rgba(0,0,0,0.08)] transition-all duration-200",
                      "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.14)]",
                      "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                      "disabled:cursor-wait disabled:opacity-75",
                    )}
                  >
                    {/* Clean card header (no decorative colored background) */}
                    <div className="flex w-full items-start justify-between gap-2">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-muted text-foreground/80">
                        <QuizIcon className="size-5" />
                      </span>
                      <AssessmentTypeBadge type={quiz.assessment_type} />
                    </div>

                    <div className="mt-4 flex w-full flex-1 flex-col">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          {quiz.subject}
                        </p>
                        <StatusBadge tone={statusTone(quiz.availability.label)}>
                          {quiz.availability.label}
                        </StatusBadge>
                      </div>

                      <h3 className="mt-2 line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">
                        {quiz.title}
                      </h3>

                      <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <BookOpen className="mt-0.5 size-3.5 shrink-0" />
                        <span className="line-clamp-2">
                          {quiz.question_count} question{quiz.question_count > 1 ? "s" : ""} ·{" "}
                          {getQuizMeta(quiz)}
                        </span>
                      </p>

                      <div className="mt-auto pt-4">
                        {submittedScore !== null ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                              <span>Last score</span>
                              <span className="font-semibold text-foreground tabular-nums">
                                {submittedScore} %
                              </span>
                            </div>
                            <ProgressBar
                              value={submittedScore}
                              tone={scoreTone(submittedScore)}
                              label={`Last score: ${quiz.title}`}
                            />
                          </div>
                        ) : (
                          <div className="flex items-center justify-between border-t pt-3 text-xs font-semibold text-primary-text">
                            {isStarting ? (
                              <span className="inline-flex items-center gap-1">
                                <Loader2 className="size-3.5 animate-spin" />
                                Opening…
                              </span>
                            ) : quiz.availability.state === "expired" ||
                              quiz.availability.state === "closed" ? (
                              <span className="font-medium text-muted-foreground">
                                {quiz.availability.label}
                              </span>
                            ) : (
                              <>
                                <span>{getCardActionLabel(quiz)}</span>
                                <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <CarouselArrow
              direction="next"
              label="Next quizzes"
              disabled={!quizScrollState.canNext}
              onClick={() => scrollQuizzes("next")}
            />
          </div>
        )}
      </section>
    </div>
  );
}
