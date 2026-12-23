import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader, Panel, ProgressBar, scoreTone, StatusBadge } from "@/components/qa/kit";
import { listStudentHistory } from "@/lib/api/analytics";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { computeSubjectPerformances, recommendRevisionsBySubject } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/eleve/plan")({
  head: () => seo("Study Plan", "Revision priorities based on your actual graded results."),
  component: Plan,
});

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

function Plan() {
  const { profile } = useAuth();
  const { dict, format, formatError } = useI18n();

  const historyQuery = useQuery({
    queryKey: ["student", "history", profile?.id],
    queryFn: () => listStudentHistory(profile!.id),
    enabled: Boolean(profile?.id),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    enabled: Boolean(profile?.id),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  // Strictly derived from actual graded attempts (`submitted` & `score_percent !== null`)
  const priorities = computeSubjectPerformances(historyQuery.data ?? []);
  const recommendedRevisions = recommendRevisionsBySubject(quizzesQuery.data ?? [], priorities);
  const weakSubjectsCount = priorities.filter((p) => p.needsImprovement).length;

  const isLoading = historyQuery.isLoading || quizzesQuery.isLoading;
  const loadError = historyQuery.error ?? quizzesQuery.error;

  const handleRetry = () => {
    void historyQuery.refetch();
    void quizzesQuery.refetch();
  };

  const trackRef = useRef<HTMLUListElement>(null);
  const [scrollState, setScrollState] = useState({ canPrev: false, canNext: false });

  const syncArrows = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setScrollState({
      canPrev: el.scrollLeft > 4,
      canNext: el.scrollLeft < el.scrollWidth - el.clientWidth - 4,
    });
  }, []);

  useEffect(() => {
    syncArrows();
    window.addEventListener("resize", syncArrows);
    return () => window.removeEventListener("resize", syncArrows);
  }, [syncArrows, recommendedRevisions.length]);

  const scrollRevisions = (direction: "prev" | "next") => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.75));
    el.scrollBy({ left: direction === "next" ? step : -step, behavior: "smooth" });
  };

  return (
    <>
      <PageHeader title={dict.plan.title} subtitle={dict.plan.subtitle} />
      {isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {dict.plan.loading}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
            {formatError(loadError)}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={handleRetry}>
            <RefreshCw className="size-3.5" strokeWidth={1.75} />
            {dict.common.retry}
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Top: Subjects section — full content width, unchanged */}
          <Panel title={dict.plan.prioritiesTitle} className="w-full">
            {priorities.length === 0 ? (
              <p className="text-muted-foreground">{dict.plan.emptyPriorities}</p>
            ) : (
              <ul className="divide-y">
                {priorities.map((p) => {
                  const tone = scoreTone(p.average);
                  const priorityLabel =
                    tone === "danger"
                      ? dict.plan.priorityHigh
                      : tone === "warning"
                        ? dict.plan.priorityMedium
                        : dict.plan.priorityGood;
                  return (
                    <li key={p.subject} className="space-y-2 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-foreground">{p.subject}</p>
                            <StatusBadge tone={tone}>{priorityLabel}</StatusBadge>
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {format(dict.plan.gradedCount, { count: p.count })}
                          </p>
                        </div>
                        <StatusBadge tone={tone}>{p.average} %</StatusBadge>
                      </div>
                      <ProgressBar
                        value={p.average}
                        tone={tone}
                        label={format(dict.plan.subjectScoreLabel, {
                          subject: p.subject,
                          score: p.average,
                        })}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {/* Bottom: Suggested Revisions — horizontal carousel with side arrows */}
          <section aria-labelledby="recommended-revisions-heading" className="w-full">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-[10px] bg-surface-tint-2 text-primary-text">
                <BookOpen className="size-4" strokeWidth={1.75} />
              </span>
              <h2
                id="recommended-revisions-heading"
                className="text-xl font-bold tracking-tight text-foreground"
              >
                {dict.plan.openRevisionsTitle}
              </h2>
              {recommendedRevisions.length > 0 ? (
                <span className="rounded-full bg-surface-tint-2 px-2.5 py-0.5 text-xs font-semibold text-primary-text tabular-nums">
                  {recommendedRevisions.length}
                </span>
              ) : null}
            </div>

            {priorities.length === 0 ? (
              <div className="rounded-[14px] border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
                {dict.plan.awaitingGradesRevisions}
              </div>
            ) : weakSubjectsCount === 0 ? (
              <div className="flex items-start gap-2.5 rounded-[14px] border border-success/30 bg-success-soft px-5 py-4 text-sm text-success-text">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
                <p>{dict.plan.allStrongRevisions}</p>
              </div>
            ) : recommendedRevisions.length === 0 ? (
              <div className="rounded-[14px] border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
                {dict.plan.emptyRevisions}
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <CarouselArrow
                  direction="prev"
                  onClick={() => scrollRevisions("prev")}
                  disabled={!scrollState.canPrev}
                  label={dict.studentDashboard.prevQuizzes}
                />

                <ul
                  ref={trackRef}
                  onScroll={syncArrows}
                  className="flex min-w-0 flex-1 snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {recommendedRevisions.map(({ quiz, subjectAverage }) => {
                    const tone = scoreTone(subjectAverage);
                    return (
                      <li
                        key={quiz.id}
                        className="flex w-[240px] shrink-0 snap-start flex-col rounded-[16px] border border-border bg-card p-5 shadow-[0_4px_16px_-10px_rgba(32,51,84,0.14)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 sm:w-[258px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            {quiz.subject}
                          </span>
                          <StatusBadge tone={tone}>{subjectAverage} %</StatusBadge>
                        </div>

                        <h3 className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">
                          {quiz.title}
                        </h3>

                        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <BookOpen className="size-3.5 shrink-0" strokeWidth={1.75} />
                          <span>
                            {quiz.question_count === 1
                              ? dict.common.questionSingle
                              : format(dict.common.questions, { count: quiz.question_count })}
                          </span>
                        </p>

                        <div className="mt-auto pt-4">
                          <Button asChild size="sm" variant="outline" className="w-full">
                            <Link to="/eleve/consignes" search={{ quizId: quiz.id }}>
                              {dict.plan.practiceBtn}
                            </Link>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <CarouselArrow
                  direction="next"
                  onClick={() => scrollRevisions("next")}
                  disabled={!scrollState.canNext}
                  label={dict.studentDashboard.nextQuizzes}
                />
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
