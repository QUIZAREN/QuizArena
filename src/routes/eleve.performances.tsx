import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { AttemptSmartGuardSummaryBadge } from "@/components/qa/attempt-answer-review";
import { Leaderboard } from "@/components/qa/gamification";
import {
  AssessmentTypeBadge,
  DataTable,
  PageHeader,
  Panel,
  ProgressBar,
  scoreTone,
  StatusBadge,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { getLeaderboard, listStudentHistory } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import { computeLevelProgress } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/performances")({
  head: () => seo("My Performance", "Your quiz history, level progression, and class leaderboard."),
  component: Performances,
});

function Performances() {
  const { profile } = useAuth();
  const {
    dict,
    dateLocale,
    format,
    formatDateTime,
    formatDuration,
    formatAttemptStatus,
    formatError,
  } = useI18n();

  const historyQuery = useQuery({
    queryKey: ["student", "history", profile?.id],
    queryFn: () => listStudentHistory(profile!.id),
    enabled: Boolean(profile?.id),
  });
  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", "student"],
    queryFn: () => getLeaderboard(null),
    enabled: Boolean(profile?.id),
  });

  const history = historyQuery.data ?? [];
  const graded = history.filter((h) => h.status === "submitted" && h.score_percent !== null);
  const average =
    graded.length > 0
      ? Math.round(graded.reduce((sum, h) => sum + (h.score_percent ?? 0), 0) / graded.length)
      : 0;
  const levelInfo = computeLevelProgress(profile?.total_earned_points ?? 0);

  return (
    <>
      <PageHeader
        title={dict.performances.title}
        subtitle={format(dict.performances.subtitle, { avg: average, count: graded.length })}
      />
      <Panel className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{dict.performances.globalProgress}</p>
            <p className="mt-1 text-xl font-bold tracking-tight">
              {format(dict.performances.pointsEarned, {
                points: (profile?.total_earned_points ?? 0).toLocaleString(dateLocale),
              })}
            </p>
          </div>
          <StatusBadge tone="primary">
            {dict.common.level} {levelInfo.level}
          </StatusBadge>
        </div>
        <div className="mt-3">
          <ProgressBar value={levelInfo.progressPercent} label={dict.performances.progressAria} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {format(dict.performances.remaining, {
            points: levelInfo.pointsToNextLevel,
            nextLevel: levelInfo.level + 1,
          })}
        </p>
      </Panel>

      <h2 className="mb-3 text-base font-semibold">{dict.performances.historyTitle}</h2>
      {historyQuery.isLoading ? (
        <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {dict.performances.loadingHistory}
        </div>
      ) : historyQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {formatError(historyQuery.error)}
        </p>
      ) : (
        <DataTable minWidth={720}>
          <thead>
            <tr>
              <th className={thCls}>{dict.performances.colQuiz}</th>
              <th className={thCls}>{dict.performances.colType}</th>
              <th className={thCls}>{dict.performances.colStatus}</th>
              <th className={thCls}>{dict.performances.colScore}</th>
              <th className={thCls}>{dict.performances.colDuration}</th>
              <th className={thCls}>{dict.performances.colDate}</th>
              <th className={thCls}>
                <span className="sr-only">{dict.performances.colCorrection}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.attempt_id}>
                <td className={`${tdCls} font-medium`}>{h.quiz_title}</td>
                <td className={tdCls}>
                  <AssessmentTypeBadge type={h.assessment_type} />
                </td>
                <td className={tdCls}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone={statusTone(h.status)}>
                      {formatAttemptStatus(h.status)}
                    </StatusBadge>
                    <AttemptSmartGuardSummaryBadge
                      hasFraudSuspicion={h.has_fraud_suspicion}
                      penalizedCount={h.smartguard_penalized_count}
                    />
                  </div>
                </td>
                <td className={tdCls}>
                  {h.status === "submitted" && h.score_percent !== null ? (
                    <div className="flex items-center gap-3">
                      <span className="w-14 shrink-0 font-medium whitespace-nowrap tabular-nums">
                        {h.score_percent} %
                      </span>
                      <div className="w-24">
                        <ProgressBar
                          value={h.score_percent}
                          tone={scoreTone(h.score_percent)}
                          label={`${dict.performances.colScore}: ${h.quiz_title}`}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {dict.performances.notGraded}
                    </span>
                  )}
                </td>
                <td className={`${tdCls} text-sm text-muted-foreground tabular-nums`}>
                  {formatDuration(h.duration_elapsed_seconds)}
                </td>
                <td className={`${tdCls} text-sm text-muted-foreground`}>
                  {formatDateTime(h.submitted_at ?? h.expired_at)}
                </td>
                <td className={`${tdCls} text-right`}>
                  {h.status === "submitted" && h.show_correction ? (
                    <Link
                      to="/passer-le-quiz"
                      search={{ quizId: h.quiz_id, attemptId: h.attempt_id }}
                      className="text-sm font-medium text-primary-text hover:underline"
                    >
                      {dict.performances.correctionLink}
                    </Link>
                  ) : null}
                </td>
              </tr>
            ))}
            {history.length === 0 ? (
              <tr>
                <td colSpan={7} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  {dict.performances.emptyHistory}
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}

      <h2 className="mt-8 mb-3 text-base font-semibold">{dict.performances.leaderboardTitle}</h2>
      {leaderboardQuery.isLoading ? (
        <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {dict.performances.loadingLeaderboard}
        </div>
      ) : leaderboardQuery.isError ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {formatError(leaderboardQuery.error)}
        </p>
      ) : (
        <Leaderboard rows={leaderboardQuery.data ?? []} />
      )}
    </>
  );
}
