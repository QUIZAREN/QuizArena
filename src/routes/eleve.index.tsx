import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Atom,
  Award,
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
  Landmark,
  Languages,
  Layers,
  Loader2,
  RefreshCw,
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
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/eleve/")({
  head: () =>
    seo("QuizArena — Student Dashboard", "Your level, points, tests, and available quizzes."),
  component: AccueilEleve,
});

/* -------------------------------------------------------------------------- */
/* Helpers (monochromatic Vanilla Ice + Blueberry Blue card surface tints)    */
/* -------------------------------------------------------------------------- */

const SURFACE_TINTS = [
  "bg-surface-tint-1",
  "bg-surface-tint-2",
  "bg-surface-tint-3",
  "bg-surface-tint-4",
] as const;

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

function getFirstName(fullName: string | null | undefined, fallback: string): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return fallback;
  return trimmed.split(/\s+/)[0] ?? fallback;
}

/* -------------------------------------------------------------------------- */
/* Circular Progress Stat (two circles beside the welcome banner)             */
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
      className="group relative flex size-[132px] shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-[0_8px_24px_-14px_rgba(32,51,84,0.2)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_14px_28px_-14px_rgba(32,51,84,0.28)]"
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
        <Icon
          className="mb-1 size-4 text-primary-text transition-transform duration-200 group-hover:scale-110"
          strokeWidth={1.75}
        />
        <span className="text-[21px] leading-none font-bold tracking-tight text-foreground tabular-nums">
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
        "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-[0_4px_14px_-8px_rgba(32,51,84,0.22)] transition-all duration-200",
        "hover:border-primary/45 hover:bg-primary-soft hover:text-primary-text",
        "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
        "disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-border disabled:hover:bg-card disabled:hover:text-foreground",
      )}
    >
      <Icon className="size-5" strokeWidth={1.75} />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Dashboard Page                                                             */
/* -------------------------------------------------------------------------- */

function AccueilEleve() {
  const { session, profile } = useAuth();
  const {
    dict,
    dateLocale,
    format,
    formatDate,
    formatTimeOfDay,
    formatDateTime,
    formatDuration,
    formatStatus,
    formatError,
  } = useI18n();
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
      toast.error(formatError(err) || dict.studentDashboard.startError);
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

  const getCardActionLabel = (quiz: DjangoStudentQuizItem): string => {
    const state = quiz.availability.state;
    if (state === "waiting_room") return dict.studentDashboard.actionWaitingRoom;
    if (state === "live") return dict.studentDashboard.actionJoinTest;
    if (state === "in_progress") return dict.studentDashboard.actionResume;
    if (state === "open") return dict.studentDashboard.actionStart;
    if (
      state === "completed" &&
      quiz.latest_attempt?.status === "submitted" &&
      quiz.show_correction
    ) {
      return dict.studentDashboard.actionCorrection;
    }
    return dict.studentDashboard.actionDetails;
  };

  const getQuizMeta = (quiz: DjangoStudentQuizItem): string => {
    if (quiz.assessment_type === "devoir") {
      return `${formatDuration(quiz.duration_seconds)} · ${formatDateTime(quiz.deadline_at)}`;
    }
    const tpl =
      quiz.max_attempts > 1
        ? dict.studentDashboard.attemptsMeta
        : dict.studentDashboard.attemptMetaSingle;
    return format(tpl, { used: quiz.attempts_used, max: quiz.max_attempts });
  };

  // Real student identity & gamification progress
  const resolvedName = dashboardQuery.data?.profile.full_name ?? profile?.full_name;
  const firstName = getFirstName(resolvedName, dict.roles.studentSpace);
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

  const testsLabel =
    activeTestsCount === 1
      ? dict.studentDashboard.testCountOne
      : format(dict.studentDashboard.testCountMany, { count: activeTestsCount });
  const quizzesLabel =
    activeQuizzesCount === 1
      ? dict.studentDashboard.quizCountOne
      : format(dict.studentDashboard.quizCountMany, { count: activeQuizzesCount });

  return (
    <div className="space-y-9">
      {/* ------------------------------------------------------------------ */}
      {/* B. Welcome Section (Wide Banner + Two Circular Stat Rings)         */}
      {/* ------------------------------------------------------------------ */}
      <section
        aria-label={dict.studentDashboard.pageTitle}
        className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,1fr)_auto]"
      >
        <div className="relative overflow-hidden rounded-[22px] border border-banner-border bg-banner px-7 py-7 text-banner-foreground shadow-[0_14px_34px_-18px_rgba(12,22,40,0.55)] sm:px-9 sm:py-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 -right-12 size-48 rounded-full bg-banner-foreground/8"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-24 -bottom-16 size-36 rounded-full bg-banner-foreground/6"
          />

          <div className="relative z-10 flex items-center justify-between gap-6">
            <div className="min-w-0 max-w-xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-banner-foreground/12 px-3 py-1 text-xs font-semibold tracking-wide ring-1 ring-banner-foreground/15">
                <GraduationCap className="size-3.5" strokeWidth={1.75} />
                {dict.studentDashboard.badge}
              </span>
              <h1 className="mt-3 text-[28px] leading-tight font-bold tracking-tight sm:text-[32px]">
                {format(dict.studentDashboard.hello, { name: firstName })}
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed text-banner-foreground/82">
                {isLoading
                  ? dict.studentDashboard.loadingSummary
                  : format(dict.studentDashboard.summaryLine, {
                      tests: testsLabel,
                      quizzes: quizzesLabel,
                    })}
              </p>
            </div>

            <div
              aria-hidden="true"
              className="hidden size-20 shrink-0 items-center justify-center rounded-2xl bg-banner-foreground/10 ring-1 ring-banner-foreground/18 sm:flex"
            >
              <BookOpen className="size-9 text-banner-foreground" strokeWidth={1.6} />
            </div>
          </div>
        </div>

        {/* Two circular elements representing Level & Points */}
        <div className="flex items-center justify-center gap-4 sm:gap-5 lg:justify-end">
          <CircularStat
            value={format(dict.common.levelShort, { level })}
            label={dict.studentDashboard.levelLabel}
            hint={format(dict.studentDashboard.levelHint, {
              percent: levelPercent,
              nextLevel: level + 1,
            })}
            percent={levelPercent}
            strokeClass="stroke-chart-1"
            icon={Trophy}
          />
          <CircularStat
            value={totalPoints.toLocaleString(dateLocale)}
            label={dict.studentDashboard.pointsLabel}
            hint={format(dict.studentDashboard.pointsHint, {
              remaining: pointsToNext,
              nextLevel: level + 1,
            })}
            percent={levelPercent}
            strokeClass="stroke-chart-2"
            icon={Award}
          />
        </div>
      </section>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
            {formatError(loadError) || dict.studentDashboard.loadError}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={handleRetry}>
            <RefreshCw className="size-3.5" strokeWidth={1.75} />
            {dict.common.retry}
          </Button>
        </div>
      ) : null}

      {/* ------------------------------------------------------------------ */}
      {/* C. Tests Section (3 Horizontal Cards + Left/Right Carousel Arrows) */}
      {/* ------------------------------------------------------------------ */}
      <section aria-labelledby="dashboard-tests-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-surface-tint-1 text-primary-text">
              <ClipboardCheck className="size-4" strokeWidth={1.75} />
            </span>
            <h2
              id="dashboard-tests-heading"
              className="text-xl font-bold tracking-tight text-foreground"
            >
              {dict.studentDashboard.testsTitle}
            </h2>
            <span className="rounded-full bg-surface-tint-2 px-2.5 py-0.5 text-xs font-semibold text-primary-text tabular-nums">
              {tests.length}
            </span>
          </div>
          <Link
            to="/eleve/quiz"
            className="group inline-flex items-center gap-1 text-sm font-semibold text-primary-text transition-colors hover:underline"
          >
            {dict.common.viewAll}
            <ArrowRight
              className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
              strokeWidth={1.75}
            />
          </Link>
        </div>

        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 rounded-[18px] border bg-card px-6 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {dict.studentDashboard.loadingTests}
          </div>
        ) : tests.length === 0 ? (
          <div className="rounded-[18px] border border-border bg-surface-tint-2/60 px-6 py-10 text-center">
            <ClipboardCheck className="mx-auto size-8 text-primary-text/70" strokeWidth={1.6} />
            <p className="mt-2 font-semibold text-foreground">
              {dict.studentDashboard.emptyTestsTitle}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {dict.studentDashboard.emptyTestsDesc}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <CarouselArrow
                direction="prev"
                label={dict.studentDashboard.prevTests}
                disabled={safeTestStart === 0}
                onClick={() => setTestStartIndex((i) => Math.max(0, i - 1))}
              />

              <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleTests.map((test, idx) => {
                  const SubjectIcon = getSubjectIcon(test.subject);
                  const tint = SURFACE_TINTS[(safeTestStart + idx) % SURFACE_TINTS.length];
                  const isStarting = startingQuizId === test.id;
                  const urgency = test.priority?.urgency;
                  const isUrgent = urgency === "urgent";
                  const isExpired =
                    urgency === "expired" ||
                    test.availability.state === "expired" ||
                    test.availability.state === "closed";
                  const isCompleted =
                    urgency === "completed" || test.availability.state === "completed";

                  const urgencyLabel =
                    urgency === "urgent"
                      ? dict.urgency.urgent
                      : urgency === "due_soon"
                        ? dict.urgency.dueSoon
                        : urgency === "completed"
                          ? dict.urgency.completed
                          : urgency === "expired"
                            ? dict.urgency.expired
                            : urgency === "upcoming"
                              ? dict.urgency.upcoming
                              : formatStatus(test.availability.label);

                  const urgencyTone =
                    isUrgent || isExpired
                      ? "urgent"
                      : isCompleted
                        ? "success"
                        : urgency === "due_soon"
                          ? "warning"
                          : statusTone(test.availability.label);

                  return (
                    <button
                      key={test.id}
                      type="button"
                      disabled={isStarting}
                      onClick={() => handleCardClick(test)}
                      className={cn(
                        "group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[18px] border bg-card text-left",
                        isUrgent
                          ? "border-urgent/40"
                          : isCompleted
                            ? "border-success/35"
                            : isExpired
                              ? "border-danger/30 opacity-85"
                              : "border-border",
                        "shadow-[0_4px_18px_-10px_rgba(32,51,84,0.16)] transition-all duration-200",
                        "hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_14px_28px_-14px_rgba(32,51,84,0.24)]",
                        "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                        "disabled:cursor-wait disabled:opacity-75",
                      )}
                    >
                      {/* Monochromatic tinted header strip using Blueberry Blue / Vanilla Ice */}
                      <div
                        className={cn(
                          "relative flex w-full items-start justify-between gap-3 overflow-hidden px-5 pt-5 pb-4",
                          tint,
                        )}
                      >
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-6 -right-6 size-20 rounded-full bg-primary/10"
                        />
                        <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card text-primary-text shadow-[0_2px_8px_-4px_rgba(32,51,84,0.16)] transition-transform duration-200 group-hover:scale-105">
                          <SubjectIcon className="size-5" strokeWidth={1.75} />
                        </span>
                        <span className="relative z-10">
                          <StatusBadge tone={urgencyTone}>{urgencyLabel}</StatusBadge>
                        </span>
                      </div>

                      <div className="flex w-full flex-1 flex-col p-5">
                        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                          {test.subject}
                        </p>
                        <h3 className="mt-1 line-clamp-2 text-[16px] leading-snug font-semibold text-foreground">
                          {test.title}
                        </h3>

                        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="size-3.5 shrink-0" strokeWidth={1.75} />
                            {formatDate(test.scheduled_start_at)}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="size-3.5 shrink-0" strokeWidth={1.75} />
                            {formatTimeOfDay(test.scheduled_start_at)}
                          </span>
                        </div>

                        <div className="mt-auto pt-5">
                          <div className="flex items-center justify-between border-t pt-3.5 text-xs text-muted-foreground">
                            <span className="font-medium">
                              {test.question_count === 1
                                ? dict.common.questionSingle
                                : format(dict.common.questions, { count: test.question_count })}
                            </span>
                            {isExpired ? (
                              <span className="font-semibold text-danger-text">
                                {dict.urgency.expired}
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 font-semibold",
                                  isCompleted ? "text-success-text" : "text-primary-text",
                                )}
                              >
                                {isStarting ? (
                                  <>
                                    <Loader2 className="size-3.5 animate-spin" />
                                    {dict.studentDashboard.opening}
                                  </>
                                ) : (
                                  <>
                                    {getCardActionLabel(test)}
                                    <ArrowRight
                                      className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                                      strokeWidth={1.75}
                                    />
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <CarouselArrow
                direction="next"
                label={dict.studentDashboard.nextTests}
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
                        : "w-1.5 bg-border hover:bg-primary/50",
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
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-surface-tint-3 text-primary-text">
              <Layers className="size-4" strokeWidth={1.75} />
            </span>
            <h2
              id="dashboard-quizzes-heading"
              className="text-xl font-bold tracking-tight text-foreground"
            >
              {dict.studentDashboard.quizzesTitle}
            </h2>
            <span className="rounded-full bg-surface-tint-2 px-2.5 py-0.5 text-xs font-semibold text-primary-text tabular-nums">
              {quizzes.length}
            </span>
          </div>
          <Link
            to="/eleve/quiz"
            className="group inline-flex items-center gap-1 text-sm font-semibold text-primary-text transition-colors hover:underline"
          >
            {dict.common.viewAll}
            <ArrowRight
              className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
              strokeWidth={1.75}
            />
          </Link>
        </div>

        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 rounded-[18px] border bg-card px-6 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {dict.studentDashboard.loadingQuizzes}
          </div>
        ) : quizzes.length === 0 ? (
          <div className="rounded-[18px] border border-border bg-surface-tint-2/60 px-6 py-10 text-center">
            <Layers className="mx-auto size-8 text-primary-text/70" strokeWidth={1.6} />
            <p className="mt-2 font-semibold text-foreground">
              {dict.studentDashboard.emptyQuizzesTitle}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {dict.studentDashboard.emptyQuizzesDesc}
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <CarouselArrow
              direction="prev"
              label={dict.studentDashboard.prevQuizzes}
              disabled={!quizScrollState.canPrev}
              onClick={() => scrollQuizzes("prev")}
            />

            <div
              ref={quizTrackRef}
              onScroll={syncQuizArrows}
              className="flex min-w-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {quizzes.map((quiz, idx) => {
                const QuizIcon = getSubjectIcon(quiz.subject);
                const tint = SURFACE_TINTS[(idx + 1) % SURFACE_TINTS.length];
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
                      "group flex w-[238px] shrink-0 snap-start cursor-pointer flex-col overflow-hidden rounded-[18px] border border-border bg-card text-left sm:w-[252px]",
                      "shadow-[0_4px_18px_-10px_rgba(32,51,84,0.16)] transition-all duration-200",
                      "hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[0_14px_28px_-14px_rgba(32,51,84,0.24)]",
                      "focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                      "disabled:cursor-wait disabled:opacity-75",
                    )}
                  >
                    {/* Monochromatic tinted visual top band */}
                    <div
                      className={cn(
                        "relative flex h-24 w-full items-center justify-center overflow-hidden px-4",
                        tint,
                      )}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-8 -left-6 size-24 rounded-full bg-primary/8"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-5 -right-5 size-16 rounded-full bg-primary/10"
                      />
                      <span className="absolute top-3 left-3 z-10">
                        <AssessmentTypeBadge type={quiz.assessment_type} />
                      </span>
                      <span className="relative z-10 flex size-11 items-center justify-center rounded-2xl border border-border/70 bg-card text-primary-text shadow-[0_4px_12px_-6px_rgba(32,51,84,0.18)] transition-transform duration-200 group-hover:scale-105">
                        <QuizIcon className="size-5" strokeWidth={1.75} />
                      </span>
                    </div>

                    <div className="flex w-full flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          {quiz.subject}
                        </p>
                        <StatusBadge tone={statusTone(quiz.availability.label)}>
                          {formatStatus(quiz.availability.label)}
                        </StatusBadge>
                      </div>

                      <h3 className="mt-2 line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">
                        {quiz.title}
                      </h3>

                      <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <BookOpen className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="line-clamp-2">
                          {quiz.question_count === 1
                            ? dict.common.questionSingle
                            : format(dict.common.questions, { count: quiz.question_count })}{" "}
                          · {getQuizMeta(quiz)}
                        </span>
                      </p>

                      <div className="mt-auto pt-4">
                        {submittedScore !== null ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                              <span>{dict.studentDashboard.lastScore}</span>
                              <span className="font-semibold text-foreground tabular-nums">
                                {submittedScore} %
                              </span>
                            </div>
                            <ProgressBar
                              value={submittedScore}
                              tone={scoreTone(submittedScore)}
                              label={`${dict.studentDashboard.lastScore}: ${quiz.title}`}
                            />
                          </div>
                        ) : (
                          <div className="flex items-center justify-between border-t pt-3 text-xs font-semibold text-primary-text">
                            {isStarting ? (
                              <span className="inline-flex items-center gap-1">
                                <Loader2 className="size-3.5 animate-spin" />
                                {dict.studentDashboard.opening}
                              </span>
                            ) : quiz.availability.state === "expired" ||
                              quiz.availability.state === "closed" ? (
                              <span className="font-medium text-muted-foreground">
                                {formatStatus(quiz.availability.label)}
                              </span>
                            ) : (
                              <>
                                <span>{getCardActionLabel(quiz)}</span>
                                <ArrowRight
                                  className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                                  strokeWidth={1.75}
                                />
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
              label={dict.studentDashboard.nextQuizzes}
              disabled={!quizScrollState.canNext}
              onClick={() => scrollQuizzes("next")}
            />
          </div>
        )}
      </section>
    </div>
  );
}
