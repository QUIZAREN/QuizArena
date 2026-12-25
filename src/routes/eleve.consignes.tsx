import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import {
  AssessmentTypeBadge,
  PageHeader,
  Panel,
  StatusBadge,
  statusTone,
} from "@/components/qa/kit";
import { clearStagedCameraHandoff, useCameraMonitor } from "@/hooks/use-camera-monitor";
import { startOrResumeAttempt } from "@/lib/api/attempts";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import {
  isSmartGuardRequired,
  resolveStudentQuizAvailability,
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
} from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type ConsignesSearch = { quizId?: string };

export const Route = createFileRoute("/eleve/consignes")({
  validateSearch: (search: Record<string, unknown>): ConsignesSearch => {
    const quizId = searchText(search["quizId"]);
    return quizId ? { quizId } : {};
  },
  head: () =>
    seo("Quiz Instructions", "Read the rules and timing details before starting your assessment."),
  component: Consignes,
});

function Consignes() {
  const { quizId } = Route.useSearch();
  const navigate = useNavigate();
  const {
    dict,
    format,
    formatAssessmentType,
    formatDateTime,
    formatDuration,
    formatStatus,
    formatError,
  } = useI18n();
  const cameraMonitor = useCameraMonitor({
    enabled: Boolean(quizId),
    autoStart: false,
  });

  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    refetchInterval: 15_000,
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => startOrResumeAttempt(id),
    onSuccess: (payload) => {
      void navigate({
        to: "/passer-le-quiz",
        search: { quizId: payload.quiz.id, attemptId: payload.attempt.id },
      });
    },
    onError: (err) => {
      clearStagedCameraHandoff();
      toast.error(formatError(err));
    },
  });

  if (!quizId) {
    return (
      <Panel className="max-w-[560px]">
        <h1 className="text-xl font-bold tracking-tight">{dict.instructions.noneTitle}</h1>
        <p className="mt-2 text-muted-foreground">{dict.instructions.noneDesc}</p>
        <Button asChild className="mt-5">
          <Link to="/eleve/quiz">{dict.instructions.browseBtn}</Link>
        </Button>
      </Panel>
    );
  }

  if (quizzesQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {dict.instructions.loading}
      </div>
    );
  }

  const quiz = (quizzesQuery.data ?? []).find((q) => q.id === quizId);
  if (!quiz) {
    return (
      <Panel className="max-w-[560px]">
        <h1 className="text-xl font-bold tracking-tight">{dict.instructions.notFoundTitle}</h1>
        <p className="mt-2 text-muted-foreground">{dict.instructions.notFoundDesc}</p>
        <Button asChild className="mt-5" variant="outline">
          <Link to="/eleve/quiz">← {dict.instructions.backToQuizzes}</Link>
        </Button>
      </Panel>
    );
  }

  const serverNowMs = new Date(quiz.server_now).getTime();
  const av = resolveStudentQuizAvailability(quiz, serverNowMs);
  const attemptsLeft = Math.max(0, quiz.max_attempts - quiz.attempts_used);

  const rules =
    quiz.assessment_type === "revision"
      ? dict.instructions.revisionRules
      : quiz.assessment_type === "devoir"
        ? dict.instructions.homeworkRules
        : dict.instructions.testRules.map((line) =>
            format(line, {
              early: quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES,
              countdown: quiz.countdown_seconds ?? TEST_COUNTDOWN_SECONDS,
              duration: quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS,
            }),
          );

  const facts: [string, string][] = [
    [dict.instructions.type, formatAssessmentType(quiz.assessment_type)],
    [dict.instructions.questions, String(quiz.question_count)],
    [dict.instructions.totalPoints, format(dict.common.points, { count: quiz.total_points })],
  ];

  if (quiz.assessment_type === "devoir") {
    facts.push([dict.instructions.opens, formatDateTime(quiz.available_from)]);
    facts.push([dict.instructions.deadline, formatDateTime(quiz.deadline_at)]);
    facts.push([dict.instructions.personalDuration, formatDuration(quiz.duration_seconds)]);
    facts.push([
      dict.instructions.attemptsLeft,
      String(quiz.in_progress_attempt_id ? attemptsLeft + 1 : attemptsLeft),
    ]);
  } else if (quiz.assessment_type === "test") {
    facts.push([dict.instructions.scheduledStart, formatDateTime(quiz.scheduled_start_at)]);
    facts.push([
      dict.instructions.waitingRoom,
      format(dict.instructions.earlyOpenMinutes, {
        minutes: quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES,
      }),
    ]);
    facts.push([
      dict.instructions.perQuestion,
      `${quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS} s`,
    ]);
    facts.push([dict.instructions.attempt, dict.instructions.singleAttempt]);
  } else {
    facts.push([
      dict.instructions.attemptsLeft,
      String(quiz.in_progress_attempt_id ? attemptsLeft + 1 : attemptsLeft),
    ]);
    facts.push([dict.instructions.smartguard, dict.instructions.disabled]);
  }

  return (
    <>
      <PageHeader
        title={dict.instructions.title}
        subtitle={`${quiz.title} · ${quiz.subject}`}
        actions={
          <div className="flex items-center gap-2">
            <AssessmentTypeBadge type={quiz.assessment_type} />
            <StatusBadge tone={statusTone(av.label)}>{formatStatus(av.label)}</StatusBadge>
          </div>
        }
      />
      {quiz.description ? (
        <p className="mb-5 max-w-3xl text-muted-foreground">{quiz.description}</p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title={dict.instructions.beforeStart}>
          <ol className="space-y-3">
            {rules.map((r, i) => (
              <li key={r} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-primary-text">
                  {i + 1}
                </span>
                <span>{r}</span>
              </li>
            ))}
          </ol>
          {quiz.assessment_type !== "revision" ? (
            <p className="mt-5 flex items-start gap-2 rounded-[10px] bg-surface-tint-2 px-4 py-3 text-sm text-muted-foreground">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-primary-text"
                strokeWidth={1.75}
              />
              <span>{dict.instructions.smartguardPrivacy}</span>
            </p>
          ) : null}
        </Panel>
        <div className="space-y-4">
          <Panel className="h-fit">
            <dl className="divide-y">
              {facts.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <Button
              className="mt-4 w-full"
              disabled={
                !av.canStartOrResume || startMutation.isPending || cameraMonitor.isRequesting
              }
              onClick={async () => {
                if (isSmartGuardRequired(quiz.assessment_type)) {
                  if (cameraMonitor.status !== "Active") {
                    await cameraMonitor.requestCamera();
                  }
                  cameraMonitor.handoffStream();
                } else {
                  cameraMonitor.stopCamera();
                }
                startMutation.mutate(quiz.id);
              }}
            >
              {startMutation.isPending || cameraMonitor.isRequesting ? (
                <Loader2 className="animate-spin" />
              ) : null}
              {av.state === "in_progress"
                ? dict.instructions.resumeBtn
                : av.state === "waiting_room"
                  ? dict.instructions.waitingBtn
                  : av.state === "live"
                    ? dict.instructions.liveBtn
                    : av.canStartOrResume
                      ? dict.instructions.startBtn
                      : formatStatus(av.label)}
            </Button>
            <Button asChild variant="outline" className="mt-2 w-full">
              <Link to="/eleve/quiz">← {dict.instructions.backToQuizzes}</Link>
            </Button>
          </Panel>

          {isSmartGuardRequired(quiz.assessment_type) ? (
            <CameraMonitorPanel
              compact
              videoRef={cameraMonitor.videoRef}
              status={cameraMonitor.status}
              framesAvailable={cameraMonitor.framesAvailable}
              error={cameraMonitor.error}
              isRequesting={cameraMonitor.isRequesting}
              onRequestCamera={() => void cameraMonitor.requestCamera()}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
