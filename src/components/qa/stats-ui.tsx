import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Calendar, type LucideIcon } from "lucide-react";

import type { TeacherResultRow } from "@/lib/api/analytics";
import type { ClassWithMembers } from "@/lib/api/classes";
import { percentToOutOfTwenty } from "@/lib/domain/assessment";
import { cn } from "@/lib/utils";
import { StatusBadge, type Tone } from "./kit";

export type StatsPeriod = "7d" | "30d" | "90d" | "all";

export const STATS_PERIOD_OPTIONS: { value: StatsPeriod; label: string }[] = [
  { value: "7d", label: "7 jours" },
  { value: "30d", label: "30 jours" },
  { value: "90d", label: "90 jours" },
  { value: "all", label: "Tout" },
];

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  return reduced;
}

export function AnimatedNumber({
  value,
  suffix = "",
  durationMs = 450,
  locale = "fr-FR",
}: {
  value: number;
  suffix?: string;
  durationMs?: number;
  locale?: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (
      reducedMotion ||
      typeof window === "undefined" ||
      typeof requestAnimationFrame !== "function"
    ) {
      setDisplay(value);
      return undefined;
    }

    let rafId = 0;
    const start = performance.now();
    const from = 0;
    const delta = value - from;

    if (delta === 0) {
      setDisplay(value);
      return undefined;
    }

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + delta * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, reducedMotion]);

  return (
    <span className="tabular-nums">
      {display.toLocaleString(locale)}
      {suffix}
    </span>
  );
}

export function StatsKpiCard({
  label,
  value,
  numericValue,
  suffix = "",
  hint,
  icon: Icon,
  tone = "primary",
  trendLabel,
  trendTone = "neutral",
  delayMs = 0,
}: {
  label: string;
  value?: string | undefined;
  numericValue?: number | null | undefined;
  suffix?: string | undefined;
  hint?: string | undefined;
  icon?: LucideIcon | undefined;
  tone?: "primary" | "success" | "warning" | "danger" | undefined;
  trendLabel?: string | undefined;
  trendTone?: Tone | undefined;
  delayMs?: number | undefined;
}) {
  const iconToneMap = {
    primary: "bg-primary-soft text-primary-text",
    success: "bg-success-soft text-success-text",
    warning: "bg-warning-soft text-warning-text",
    danger: "bg-danger-soft text-danger-text",
  };

  return (
    <div
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
      className={cn(
        "qa-fade-up qa-card-hover relative overflow-hidden rounded-[14px] border bg-gradient-to-br from-card via-card to-primary-soft/20 p-5 shadow-xs",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {Icon ? (
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
              iconToneMap[tone],
            )}
            aria-hidden="true"
          >
            <Icon className="size-4.5" strokeWidth={1.85} />
          </span>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[30px] leading-none font-bold tracking-tight">
          {numericValue !== undefined && numericValue !== null ? (
            <AnimatedNumber value={numericValue} suffix={suffix} />
          ) : (
            (value ?? "—")
          )}
        </p>
        {trendLabel ? <StatusBadge tone={trendTone}>{trendLabel}</StatusBadge> : null}
      </div>
      {hint ? <p className="mt-2.5 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const barFillTone: Record<Tone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  urgent: "bg-urgent",
  neutral: "bg-foreground/60",
  faint: "bg-muted-foreground/50",
};

export function AnimatedProgressBar({
  value,
  tone = "primary",
  label,
  className,
}: {
  value: number;
  tone?: Tone;
  label?: string;
  className?: string;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const [width, setWidth] = useState(reducedMotion ? clamped : 0);

  useEffect(() => {
    if (reducedMotion) {
      setWidth(clamped);
      return undefined;
    }
    const id = window.setTimeout(() => setWidth(clamped), 40);
    return () => window.clearTimeout(id);
  }, [clamped, reducedMotion]);

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn(
          "h-full rounded-full",
          !reducedMotion && "transition-[width] duration-500 ease-out",
          barFillTone[tone],
        )}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

export function PeriodFilterPills({
  value,
  onChange,
}: {
  value: StatsPeriod;
  onChange: (next: StatsPeriod) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filtrer par période"
      className="inline-flex flex-wrap items-center gap-1 rounded-[11px] border bg-card p-1"
    >
      <span className="hidden items-center gap-1.5 px-2 text-xs font-medium text-muted-foreground sm:inline-flex">
        <Calendar className="size-3.5" /> Période
      </span>
      {STATS_PERIOD_OPTIONS.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-2xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function StatsSkeletonGrid({ cards = 4 }: { cards?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Chargement des statistiques">
      <div
        className={cn(
          "grid gap-4 sm:grid-cols-2",
          cards >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3",
        )}
      >
        {Array.from({ length: cards }).map((_, idx) => (
          <div key={idx} className="h-32 animate-pulse rounded-[14px] border bg-card/80 p-5">
            <div className="h-4 w-28 rounded bg-muted" />
            <div className="mt-4 h-8 w-20 rounded bg-muted" />
            <div className="mt-3 h-3 w-36 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-[14px] border bg-card/80 p-6" />
        <div className="h-72 animate-pulse rounded-[14px] border bg-card/80 p-6" />
      </div>
    </div>
  );
}

export function StatsEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="qa-fade-up flex flex-col items-center justify-center rounded-[14px] border border-dashed bg-card/60 px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-text">
        <BarChart3 className="size-6" />
      </span>
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pure aggregation helpers (100% real Supabase TeacherResultRow[] data)
// ---------------------------------------------------------------------------

export function filterResultsByPeriod(
  rows: readonly TeacherResultRow[],
  period: StatsPeriod,
  nowMs = Date.now(),
): TeacherResultRow[] {
  if (period === "all") return [...rows];
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;

  return rows.filter((r) => {
    const raw = r.submitted_at ?? r.expired_at ?? r.started_at;
    const ts = new Date(raw).getTime();
    return Number.isFinite(ts) && ts >= cutoffMs;
  });
}

export interface ScoreEvolutionPoint {
  dateKey: string;
  label: string;
  average: number;
  note20: number;
  count: number;
}

export function buildScoreEvolutionSeries(
  rows: readonly TeacherResultRow[],
): ScoreEvolutionPoint[] {
  const graded = rows.filter((r) => r.status === "submitted" && r.score_percent !== null);
  const byDay = new Map<string, { ts: number; sum: number; count: number }>();

  for (const r of graded) {
    const raw = r.submitted_at ?? r.started_at;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) continue;
    const dateKey = d.toISOString().slice(0, 10);
    const cur = byDay.get(dateKey) ?? { ts: d.getTime(), sum: 0, count: 0 };
    cur.sum += r.score_percent ?? 0;
    cur.count += 1;
    byDay.set(dateKey, cur);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, { ts, sum, count }]) => {
      const average = Math.round(sum / count);
      const label = new Date(ts).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "short",
      });
      return {
        dateKey,
        label,
        average,
        note20: percentToOutOfTwenty(average),
        count,
      };
    });
}

export interface QuizComparisonPoint {
  quizId: string;
  title: string;
  shortTitle: string;
  average: number;
  passRate: number;
  submittedCount: number;
}

export function buildQuizComparisonSeries(
  rows: readonly TeacherResultRow[],
): QuizComparisonPoint[] {
  const byQuiz = new Map<string, { title: string; sum: number; passed: number; count: number }>();

  for (const r of rows) {
    if (r.status !== "submitted" || r.score_percent === null) continue;
    const cur = byQuiz.get(r.quiz_id) ?? { title: r.quiz_title, sum: 0, passed: 0, count: 0 };
    cur.sum += r.score_percent;
    if (r.score_percent >= r.passing_score_percent) cur.passed += 1;
    cur.count += 1;
    byQuiz.set(r.quiz_id, cur);
  }

  return Array.from(byQuiz.entries()).map(([quizId, info]) => ({
    quizId,
    title: info.title,
    shortTitle: info.title.length > 18 ? `${info.title.slice(0, 16)}…` : info.title,
    average: Math.round(info.sum / info.count),
    passRate: Math.round((info.passed / info.count) * 100),
    submittedCount: info.count,
  }));
}

export interface GroupComparisonPoint {
  classId: string;
  name: string;
  average: number;
  passRate: number;
  submittedCount: number;
}

export function buildClassComparisonSeries(
  classes: readonly ClassWithMembers[],
  rows: readonly TeacherResultRow[],
): GroupComparisonPoint[] {
  const graded = rows.filter((r) => r.status === "submitted" && r.score_percent !== null);
  const out: GroupComparisonPoint[] = [];

  for (const cls of classes) {
    const memberIds = new Set(cls.members.map((m) => m.student_id));
    const clsRows = graded.filter((r) => memberIds.has(r.student_id));
    if (clsRows.length === 0) continue;

    const sum = clsRows.reduce((acc, r) => acc + (r.score_percent ?? 0), 0);
    const passed = clsRows.filter((r) => (r.score_percent ?? 0) >= r.passing_score_percent).length;
    out.push({
      classId: cls.id,
      name: cls.name,
      average: Math.round(sum / clsRows.length),
      passRate: Math.round((passed / clsRows.length) * 100),
      submittedCount: clsRows.length,
    });
  }

  return out.sort((a, b) => b.average - a.average);
}

export function computeMaxGradeOutOfTwenty(
  rows: readonly TeacherResultRow[],
  quizId: string,
): { maxScorePercent: number; maxGrade20: number } | null {
  const graded = rows.filter(
    (r) => r.quiz_id === quizId && r.status === "submitted" && r.score_percent !== null,
  );
  if (graded.length === 0) return null;

  const maxScorePercent = Math.max(...graded.map((r) => r.score_percent ?? 0));
  return {
    maxScorePercent,
    maxGrade20: percentToOutOfTwenty(maxScorePercent),
  };
}

export interface QuizPeriodSummary {
  submittedCount: number;
  expiredCount: number;
  averageScore: number;
  distribution: {
    label: string;
    min_percent: number;
    max_percent: number;
    count: number;
  }[];
}

export function buildQuizPeriodSummary(
  rows: readonly TeacherResultRow[],
  quizId: string,
): QuizPeriodSummary {
  const quizRows = rows.filter((r) => r.quiz_id === quizId);
  const submitted = quizRows.filter((r) => r.status === "submitted" && r.score_percent !== null);
  const expiredCount = quizRows.filter((r) => r.status === "expired").length;
  const submittedCount = submitted.length;
  const averageScore =
    submittedCount > 0
      ? Math.round(submitted.reduce((sum, r) => sum + (r.score_percent ?? 0), 0) / submittedCount)
      : 0;

  const bands = [
    { label: "0–9", min_percent: 0, max_percent: 49, count: 0 },
    { label: "10–11", min_percent: 50, max_percent: 59, count: 0 },
    { label: "12–13", min_percent: 60, max_percent: 69, count: 0 },
    { label: "14–15", min_percent: 70, max_percent: 79, count: 0 },
    { label: "16–20", min_percent: 80, max_percent: 100, count: 0 },
  ];

  for (const r of submitted) {
    const score = r.score_percent ?? 0;
    if (score < 50) bands[0]!.count += 1;
    else if (score < 60) bands[1]!.count += 1;
    else if (score < 70) bands[2]!.count += 1;
    else if (score < 80) bands[3]!.count += 1;
    else bands[4]!.count += 1;
  }

  return {
    submittedCount,
    expiredCount,
    averageScore,
    distribution: bands,
  };
}
