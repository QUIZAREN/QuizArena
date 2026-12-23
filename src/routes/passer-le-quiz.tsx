import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Clock, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import {
  AnswerCorrectionCard,
  AttemptSmartGuardSummaryBadge,
  FRAUD_SUSPICION_LABEL,
  SMARTGUARD_PENALIZED_LABEL,
} from "@/components/qa/attempt-answer-review";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import { AssessmentTypeBadge, Panel, ProgressBar, Ring, StatusBadge } from "@/components/qa/kit";
import { useCameraMonitor } from "@/hooks/use-camera-monitor";
import { useFaceDetection } from "@/hooks/use-face-detection";
import { useObjectDetection } from "@/hooks/use-object-detection";
import { useSmartGuard } from "@/hooks/use-smartguard";
import {
  getAttemptCorrection,
  getAttemptState,
  recordSmartGuardEvent,
  saveAttemptAnswer,
  startOrResumeAttempt,
  submitAttempt,
  type AttemptStatePayload,
  type CorrectionPayload,
} from "@/lib/api/attempts";
import { useAuth } from "@/lib/auth/auth-context";
import { RequireRole } from "@/lib/auth/route-guard";
import {
  computeTestTimeline,
  formatDateTimeFr,
  formatDurationSeconds,
  isSmartGuardRequired,
  percentToOutOfTwenty,
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { formatTime, isTimeCritical } from "@/lib/quiz";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";
import { getSmartGuardEventLabel, isSmartGuardPenalizableEvent } from "@/lib/smartguard";
import { cn } from "@/lib/utils";

type RunnerSearch = { quizId?: string; attemptId?: string };

export const Route = createFileRoute("/passer-le-quiz")({
  validateSearch: (search: Record<string, unknown>): RunnerSearch => {
    const out: RunnerSearch = {};
    const quizId = searchText(search["quizId"]);
    const attemptId = searchText(search["attemptId"]);
    if (quizId) out.quizId = quizId;
    if (attemptId) out.attemptId = attemptId;
    return out;
  },
  head: () => seo("Passer le quiz", "Répondez aux questions et remettez votre évaluation."),
  component: PasserLeQuizPage,
});

const letters = ["A", "B", "C", "D", "E", "F"];

function PasserLeQuizPage() {
  return (
    <RequireRole allowedRoles={["student"]} loginRole="eleve">
      <PasserLeQuizRunner />
    </RequireRole>
  );
}

function PasserLeQuizRunner() {
  const { quizId, attemptId } = Route.useSearch();
  const queryClient = useQueryClient();
  const { refreshProfile } = useAuth();
  const [state, setState] = useState<AttemptStatePayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<"quiz" | "confirm" | "done">("quiz");
  const [submitting, setSubmitting] = useState(false);
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);
  const [dismissedWarningId, setDismissedWarningId] = useState<string | null>(null);
  const [correction, setCorrection] = useState<CorrectionPayload | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [attemptViolationCount, setAttemptViolationCount] = useState(0);
  const [questionPenaltyMap, setQuestionPenaltyMap] = useState<
    Record<string, "penalized" | "invalidated">
  >({});

  const reportedViolationIdsRef = useRef<Set<string>>(new Set());
  const lastSyncKeyRef = useRef<string>("");
  const syncInFlightRef = useRef(false);
  const invalidatedAttemptKeyRef = useRef<string>("");

  const invalidateStudentProgress = useCallback(
    (attemptIdValue: string, statusValue: string) => {
      const key = `${attemptIdValue}:${statusValue}`;
      if (invalidatedAttemptKeyRef.current === key) return;
      invalidatedAttemptKeyRef.current = key;
      void queryClient.invalidateQueries({ queryKey: ["student"] });
      void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      void refreshProfile();
    },
    [queryClient, refreshProfile],
  );

  const applyServerState = useCallback(
    (payload: AttemptStatePayload) => {
      const serverMs = new Date(payload.server_now).getTime();
      if (!Number.isNaN(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
        setNowMs(Date.now());
      }
      setState(payload);
      setAnswers((prev) => ({ ...prev, ...payload.answers }));
      if (typeof payload.attempt.smartguard_violation_count === "number") {
        setAttemptViolationCount((prev) =>
          Math.max(prev, payload.attempt.smartguard_violation_count ?? 0),
        );
      }
      if (payload.phase === "submitted" || payload.phase === "expired") {
        setStage("done");
        invalidateStudentProgress(payload.attempt.id, payload.phase);
      }
    },
    [invalidateStudentProgress],
  );

  // Initial load / resume (refresh never resets timer)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        if (!attemptId && !quizId) {
          throw new Error("Aucun quiz sélectionné.");
        }
        const payload = attemptId
          ? await getAttemptState(attemptId)
          : await startOrResumeAttempt(quizId!);
        if (!cancelled) applyServerState(payload);
      } catch (err) {
        if (!cancelled) setLoadError(toFrenchErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [attemptId, quizId, applyServerState]);

  const syncedNowMs = nowMs + clockOffsetMs;

  // Determine server-aligned local tick for timers & Test timeline
  const testTimeline =
    state?.quiz.assessment_type === "test" && state.quiz.scheduled_start_at
      ? computeTestTimeline({
          scheduledStartMs: new Date(state.quiz.scheduled_start_at).getTime(),
          questionCount: state.quiz.question_count,
          nowMs: syncedNowMs,
          earlyOpenMinutes: state.quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES,
          countdownSeconds: state.quiz.countdown_seconds ?? TEST_COUNTDOWN_SECONDS,
          questionDurationSeconds:
            state.quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS,
        })
      : null;

  const devoirSecondsLeft =
    state?.quiz.assessment_type === "devoir" && state.attempt.expires_at
      ? Math.max(0, Math.ceil((new Date(state.attempt.expires_at).getTime() - syncedNowMs) / 1000))
      : null;

  const elapsedQuizSeconds = state
    ? Math.max(0, Math.floor((syncedNowMs - new Date(state.attempt.started_at).getTime()) / 1000))
    : 0;

  const isSmartGuardPhase =
    state !== null &&
    isSmartGuardRequired(state.quiz.assessment_type) &&
    state.attempt.status === "in_progress" &&
    ((state.quiz.assessment_type === "devoir" && (stage === "quiz" || stage === "confirm")) ||
      (state.quiz.assessment_type === "test" &&
        (testTimeline?.phase === "active" || state.phase === "active")));

  const { quizAreaRef, violations, latestBehavioralViolation } = useSmartGuard({
    enabled: isSmartGuardPhase,
    elapsedQuizTime: elapsedQuizSeconds,
    quizStage: stage,
  });

  const isCameraMonitorActive =
    state !== null &&
    isSmartGuardRequired(state.quiz.assessment_type) &&
    state.attempt.status === "in_progress" &&
    stage !== "done";

  const {
    videoRef: cameraVideoRef,
    status: cameraStatus,
    framesAvailable: cameraFramesAvailable,
    error: cameraError,
    isRequesting: cameraRequesting,
    requestCamera,
    stopCamera,
  } = useCameraMonitor({
    enabled: isCameraMonitorActive,
    autoStart: true,
  });

  const { faceStatus, attentionStatus, detectionError } = useFaceDetection({
    enabled: isCameraMonitorActive && cameraStatus === "Active" && cameraFramesAvailable,
    framesAvailable: cameraFramesAvailable,
    videoRef: cameraVideoRef,
    onFaceAbsent: () => {
      toast.warning("SmartGuard : aucun visage détecté devant la caméra.");
    },
    onAttentionAlert: (event) => {
      toast.warning(
        event.type === "head_turned"
          ? "SmartGuard : orientation de la tête détournée détectée."
          : "SmartGuard : regard détourné de l’écran détecté.",
      );
    },
  });

  const { objectStatus, detectedObject, objectDetectionError } = useObjectDetection({
    enabled: isCameraMonitorActive && cameraStatus === "Active" && cameraFramesAvailable,
    framesAvailable: cameraFramesAvailable,
    videoRef: cameraVideoRef,
    onObjectDetected: (event) => {
      toast.warning(`SmartGuard : objet détecté (${event.object.label}).`);
    },
  });

  // Persist SmartGuard events idempotently (neutral metadata only, zero clipboard/answers/passwords)
  useEffect(() => {
    if (!state || !isSmartGuardRequired(state.quiz.assessment_type)) return;
    const activeQuestionId =
      stage === "quiz"
        ? state.quiz.assessment_type === "test"
          ? (state.questions.find((q) => q.position === (testTimeline?.activeQuestionIndex ?? 0))
              ?.id ??
            state.questions[0]?.id ??
            null)
          : (state.questions[index]?.id ?? null)
        : null;

    let added = 0;
    for (const v of violations) {
      if (reportedViolationIdsRef.current.has(v.id)) continue;
      reportedViolationIdsRef.current.add(v.id);

      // Preventive blocked actions (copy/paste/cut/context_menu/restricted_shortcut)
      // are already blocked by the app: record for technical monitoring only,
      // never warn, increment violation count, or penalize answers.
      if (isSmartGuardPenalizableEvent(v.eventType)) {
        added += 1;
        const nextCount = attemptViolationCount + added;
        const label = getSmartGuardEventLabel(v.eventType);

        if (nextCount >= 2) {
          toast.error(
            `${FRAUD_SUSPICION_LABEL} (${nextCount}e violation SmartGuard) : ${label}. Cette réponse est invalidée et l’enseignant sera notifié.`,
          );
        } else {
          toast.warning(
            `Avertissement SmartGuard (1re violation) : ${label}. Cette question est pénalisée à 0 pt.`,
          );
        }

        if (activeQuestionId) {
          setQuestionPenaltyMap((prev) => ({
            ...prev,
            [activeQuestionId]:
              prev[activeQuestionId] === "invalidated" || nextCount >= 2
                ? "invalidated"
                : "penalized",
          }));
        }
      }

      void recordSmartGuardEvent(state.attempt.id, v, activeQuestionId).catch(() => {
        // Non-blocking: never interrupt the quiz attempt if telemetry write fails.
      });
    }

    if (added > 0) {
      setAttemptViolationCount((prev) => prev + added);
    }
  }, [state, violations, stage, index, testTimeline?.activeQuestionIndex, attemptViolationCount]);

  // 250ms tick for smooth Test countdown & 1s Devoir timer
  useEffect(() => {
    if (!state || stage === "done") return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [state, stage]);

  // Sync with server helper
  const syncFromServer = useCallback(async () => {
    if (!state || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      const fresh = await getAttemptState(state.attempt.id);
      applyServerState(fresh);
    } catch {
      // Retry on next tick/transition
    } finally {
      syncInFlightRef.current = false;
    }
  }, [state, applyServerState]);

  // Devoir expiration: DO NOT auto-submit or grade — let server transition to 'expired'
  useEffect(() => {
    if (
      state?.quiz.assessment_type === "devoir" &&
      state.attempt.status === "in_progress" &&
      devoirSecondsLeft === 0
    ) {
      const key = `devoir-expired-${state.attempt.id}`;
      if (lastSyncKeyRef.current !== key) {
        lastSyncKeyRef.current = key;
        void syncFromServer();
      }
    }
  }, [state, devoirSecondsLeft, syncFromServer]);

  // Test phase & question transitions driven strictly by shared server timeline
  useEffect(() => {
    if (state?.quiz.assessment_type !== "test" || !testTimeline) return;
    const serverPhase = state.phase;
    const localPhase = testTimeline.phase;
    const localIdx = testTimeline.activeQuestionIndex;
    const serverIdx = state.timing.active_question_index;

    const needsSync =
      (localPhase === "waiting" && serverPhase === "too_early") ||
      (localPhase === "countdown" && serverPhase !== "countdown") ||
      (localPhase === "active" && (serverPhase !== "active" || localIdx !== serverIdx)) ||
      (localPhase === "finished" && state.attempt.status === "in_progress");

    if (needsSync) {
      const key = `test-${localPhase}-${localIdx ?? "none"}`;
      if (lastSyncKeyRef.current !== key) {
        lastSyncKeyRef.current = key;
        void syncFromServer();
      }
    }
  }, [state, testTimeline, syncFromServer]);

  // Re-sync on reconnection (online event)
  useEffect(() => {
    if (!state) return undefined;
    const onOnline = () => void syncFromServer();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [state, syncFromServer]);

  // Load correction after submission if enabled
  useEffect(() => {
    if (!state || state.attempt.status !== "submitted" || !state.quiz.show_correction) return;
    void getAttemptCorrection(state.attempt.id)
      .then(setCorrection)
      .catch(() => setCorrection(null));
  }, [state]);

  const handleSelectAnswer = async (questionId: string, choiceId: string) => {
    if (!state || state.attempt.status !== "in_progress") return;
    setAnswers((prev) => ({ ...prev, [questionId]: choiceId }));
    setSavingQuestionId(questionId);
    try {
      const res = await saveAttemptAnswer(state.attempt.id, questionId, choiceId);
      if (!res.saved) {
        if (
          res.reason === "expired" ||
          res.reason === "submitted" ||
          res.reason === "question_locked"
        ) {
          await syncFromServer();
          if (res.reason === "expired") {
            toast.error("Temps écoulé : votre tentative a expiré sans remise automatique.");
          } else if (res.reason === "question_locked") {
            toast("La question active a changé selon le calendrier du test.");
          }
        }
      }
    } catch (err) {
      toast.error(toFrenchErrorMessage(err));
    } finally {
      setSavingQuestionId(null);
    }
  };

  const handleSubmit = async () => {
    if (!state || submitting) return;
    setSubmitting(true);
    try {
      const updated = await submitAttempt(state.attempt.id);
      stopCamera();
      applyServerState(updated);
      if (updated.attempt.status === "expired") {
        toast.error("Temps écoulé : la tentative a expiré sans être notée.");
      } else {
        toast.success("Évaluation remise !");
      }
    } catch (err) {
      toast.error(toFrenchErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
          <span>Chargement de votre évaluation…</span>
        </div>
      </div>
    );
  }

  if (loadError || !state) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[480px] text-center">
          <AlertTriangle className="mx-auto size-10 text-warning-text" />
          <h1 className="mt-3 text-xl font-bold tracking-tight">Impossible d’ouvrir le quiz</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {loadError ?? "Aucune tentative active trouvée."}
          </p>
          <Button asChild className="mt-6">
            <Link to="/eleve/quiz">← Retour aux quiz disponibles</Link>
          </Button>
        </Panel>
      </main>
    );
  }

  const warning =
    latestBehavioralViolation?.id !== dismissedWarningId ? latestBehavioralViolation : null;
  const isFraudAlert = attemptViolationCount >= 2;
  const smartGuardWarning = warning ? (
    <Alert
      role="status"
      aria-live="polite"
      className={cn(
        "mb-5",
        isFraudAlert
          ? "border-danger/40 bg-danger-soft text-danger-text"
          : "border-warning/40 bg-warning-soft text-warning-text",
      )}
    >
      <AlertTriangle className="size-4" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <AlertTitle>
            {isFraudAlert
              ? `${FRAUD_SUSPICION_LABEL} (${attemptViolationCount} violations SmartGuard)`
              : "Avertissement SmartGuard (1re violation)"}
          </AlertTitle>
          <AlertDescription>
            {getSmartGuardEventLabel(warning.eventType)}.{" "}
            {isFraudAlert
              ? "La réponse associée à cette violation est invalidée et votre enseignant en est informé."
              : "La question active est pénalisée à 0 point. Une 2e violation invalidera la réponse."}
          </AlertDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Masquer l’avertissement"
          onClick={() => setDismissedWarningId(warning.id)}
        >
          <span aria-hidden="true">×</span>
        </Button>
      </div>
    </Alert>
  ) : null;

  // ---------------------------------------------------------------------------
  // EXPIRED STATE (Devoir personal timer or global deadline elapsed)
  // ---------------------------------------------------------------------------
  if (state.attempt.status === "expired") {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-[500px] rounded-[14px] border bg-card p-8 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-danger-soft text-danger-text">
            <Clock className="size-7" />
          </div>
          <div className="mt-4 flex justify-center">
            <AssessmentTypeBadge type={state.quiz.assessment_type} />
          </div>
          <h1 className="mt-3 text-[26px] leading-tight font-bold tracking-tight">
            Tentative expirée
          </h1>
          <p className="mt-2 text-muted-foreground">
            Le temps imparti ou la date limite globale pour <strong>{state.quiz.title}</strong> a
            été atteint. Conformément au règlement du devoir, cette tentative n’a pas été remise
            automatiquement et n’est pas notée.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/eleve">Accueil</Link>
            </Button>
            <Button asChild>
              <Link to="/eleve/quiz">Mes quiz disponibles</Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  // SUBMITTED / GRADED STATE + OPTIONAL CORRECTION
  // ---------------------------------------------------------------------------
  if (state.attempt.status === "submitted") {
    const score = state.attempt.score_percent ?? 0;
    const note20 = percentToOutOfTwenty(score);
    return (
      <main className="mx-auto max-w-[820px] px-4 py-10 md:px-10">
        <div className="rounded-[14px] border bg-card p-8 text-center">
          <div className="flex justify-center">
            <Ring value={score} label="Score" size={168} stroke={13} />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <AssessmentTypeBadge type={state.quiz.assessment_type} />
            <StatusBadge tone="primary">{note20} / 20</StatusBadge>
            <AttemptSmartGuardSummaryBadge
              hasFraudSuspicion={Boolean(correction?.has_fraud_suspicion)}
              penalizedCount={correction?.smartguard_penalized_count ?? 0}
            />
          </div>
          <h1 className="mt-3 text-[26px] leading-tight font-bold tracking-tight">Quiz remis</h1>
          <p className="mt-1 text-muted-foreground">
            {state.quiz.title} · {state.attempt.earned_points ?? 0} /{" "}
            {state.attempt.total_points ?? 0} pts ·{" "}
            {formatDurationSeconds(state.attempt.duration_elapsed_seconds)}
          </p>
          <div className="mx-auto mt-6 grid max-w-[420px] grid-cols-3 gap-3 text-sm">
            <div className="rounded-[9px] border bg-success-soft/50 p-3">
              <p className="text-muted-foreground">Correctes</p>
              <p className="mt-1 text-xl font-bold text-success-text">
                {state.attempt.correct_count ?? 0}
              </p>
            </div>
            <div className="rounded-[9px] border bg-danger-soft/50 p-3">
              <p className="text-muted-foreground">Incorrectes</p>
              <p className="mt-1 text-xl font-bold text-danger-text">
                {state.attempt.incorrect_count ?? 0}
              </p>
            </div>
            <div className="rounded-[9px] border bg-muted p-3">
              <p className="text-muted-foreground">Vides</p>
              <p className="mt-1 text-xl font-bold">{state.attempt.unanswered_count ?? 0}</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/eleve">Accueil</Link>
            </Button>
            <Button asChild>
              <Link to="/eleve/performances">Voir mes performances</Link>
            </Button>
          </div>
        </div>

        {correction?.allowed && correction.items.length > 0 ? (
          <section className="mt-8 space-y-4">
            <h2 className="text-lg font-semibold">Correction détaillée</h2>
            {correction.items.map((item, idx) => (
              <AnswerCorrectionCard key={item.question_id} item={item} index={idx} />
            ))}
          </section>
        ) : state.quiz.show_correction === false ? (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            La correction détaillée n’est pas affichée pour cette évaluation.
          </p>
        ) : null}
      </main>
    );
  }

  // ---------------------------------------------------------------------------
  // TEST MODE: TOO EARLY / WAITING ROOM / 3-SECOND COUNTDOWN / LOCKED 25s RUNNER
  // ---------------------------------------------------------------------------
  if (state.quiz.assessment_type === "test" && testTimeline) {
    if (testTimeline.phase === "too_early" || testTimeline.phase === "waiting") {
      return (
        <main className="flex min-h-screen items-center justify-center px-4 py-10">
          <div className="w-full max-w-[520px] rounded-[14px] border bg-card p-8 text-center">
            <div className="flex justify-center">
              <AssessmentTypeBadge type="test" />
            </div>
            <h1 className="mt-4 text-[26px] leading-tight font-bold tracking-tight">
              {testTimeline.phase === "waiting"
                ? "Salle d’attente du test"
                : "Test pas encore ouvert"}
            </h1>
            <p className="mt-2 font-medium">{state.quiz.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Début synchronisé prévu le {formatDateTimeFr(state.quiz.scheduled_start_at)}.
            </p>
            <div className="my-6 inline-flex items-center gap-2 rounded-full bg-primary-soft px-6 py-3 text-2xl font-bold text-primary-text tabular-nums">
              <Clock className="size-6" />
              {formatTime(testTimeline.waitingRemainingSeconds)}
            </div>
            <p className="text-sm text-muted-foreground">
              Les questions restent strictement masquées jusqu’à l’heure de départ. Un décompte de 3
              secondes précédera la première question (25 secondes par question, avance
              automatique).
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/eleve/quiz">← Retour aux quiz</Link>
            </Button>
          </div>
        </main>
      );
    }

    if (testTimeline.phase === "countdown") {
      return (
        <main className="flex min-h-screen items-center justify-center px-4 py-10">
          <div className="w-full max-w-[420px] rounded-[14px] border bg-card p-10 text-center">
            <p className="text-sm font-medium text-muted-foreground">Le test commence dans</p>
            <p className="mt-4 text-7xl font-bold text-primary tabular-nums">
              {Math.max(1, testTimeline.countdownRemainingSeconds)}
            </p>
            <p className="mt-4 text-sm text-muted-foreground">Préparez-vous…</p>
          </div>
        </main>
      );
    }

    if (testTimeline.phase === "finished") {
      return (
        <main className="flex min-h-screen items-center justify-center px-4 py-10">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
            <span>Finalisation et correction du test…</span>
          </div>
        </main>
      );
    }

    // Active synchronized Test question
    const activeIdx = testTimeline.activeQuestionIndex ?? 0;
    const question =
      state.questions.find((q) => q.position === activeIdx) ?? state.questions[0] ?? null;
    const qLeft = testTimeline.questionRemainingSeconds ?? TEST_QUESTION_DURATION_SECONDS;

    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-20 border-b bg-card">
          <div className="mx-auto flex h-16 max-w-[900px] items-center justify-between gap-3 px-4 md:px-10">
            <div className="flex min-w-0 items-center gap-2.5">
              <AssessmentTypeBadge type="test" />
              <p className="truncate font-semibold">{state.quiz.title}</p>
            </div>
            <span
              role="timer"
              aria-label="Temps restant pour la question"
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold tabular-nums",
                qLeft <= 5
                  ? "bg-danger-soft text-danger-text"
                  : "bg-primary-soft text-primary-text",
              )}
            >
              <Clock className="size-4" />
              {qLeft} s
            </span>
          </div>
        </header>

        <main ref={quizAreaRef} className="mx-auto max-w-[1100px] px-4 py-6 md:px-10 md:py-8">
          {smartGuardWarning}
          <ProgressBar
            value={((activeIdx + 1) / Math.max(1, state.quiz.question_count)) * 100}
            label="Avancement du test"
          />
          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div>
              {!question ? (
                <Panel className="text-center">
                  <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" />
                  <p className="mt-2 text-sm text-muted-foreground">
                    Synchronisation de la question active…
                  </p>
                </Panel>
              ) : (
                <section className="rounded-[14px] border bg-card p-6 md:p-8">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-muted-foreground">
                      Question {activeIdx + 1} sur {state.quiz.question_count}
                    </p>
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck className="size-3.5" /> Synchronisé serveur
                    </span>
                  </div>
                  <h1 className="mt-2 text-[22px] leading-snug font-semibold tracking-tight">
                    {question.prompt}
                  </h1>
                  <div className="mt-6 space-y-3" role="radiogroup" aria-label="Réponses">
                    {question.choices.map((c, k) => {
                      const selected = answers[question.id] === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => void handleSelectAnswer(question.id, c.id)}
                          className={cn(
                            "flex w-full cursor-pointer items-center gap-3 rounded-[9px] border px-4 py-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                            selected ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
                          )}
                        >
                          <span
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                              selected
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-foreground",
                            )}
                          >
                            {letters[k]}
                          </span>
                          <span className="font-medium">{c.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-5 text-sm text-muted-foreground">
                    Passage automatique à la question suivante à la fin du décompte. Aucune
                    navigation manuelle n’est autorisée.
                    {savingQuestionId === question.id ? " Enregistrement…" : ""}
                  </p>
                </section>
              )}
            </div>
            <aside className="h-fit space-y-4">
              <CameraMonitorPanel
                compact
                videoRef={cameraVideoRef}
                status={cameraStatus}
                framesAvailable={cameraFramesAvailable}
                error={cameraError}
                isRequesting={cameraRequesting}
                faceStatus={faceStatus}
                attentionStatus={attentionStatus}
                objectStatus={objectStatus}
                detectedObject={detectedObject}
                detectionError={detectionError ?? objectDetectionError}
                onRequestCamera={() => void requestCamera()}
              />
            </aside>
          </div>
        </main>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RÉVISION & DEVOIR RUNNER (free navigation; timer + SmartGuard on Devoir only)
  // ---------------------------------------------------------------------------
  const questions = state.questions;
  const total = questions.length;
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  const blank = total - answered;
  const isDevoir = state.quiz.assessment_type === "devoir";
  const critical = isDevoir && devoirSecondsLeft !== null && isTimeCritical(devoirSecondsLeft);

  const timer =
    isDevoir && devoirSecondsLeft !== null ? (
      <span
        role="timer"
        aria-label="Temps restant"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold tabular-nums",
          critical ? "bg-danger-soft text-danger-text" : "bg-muted text-foreground",
        )}
      >
        <Clock className="size-4" />
        {formatTime(devoirSecondsLeft)}
      </span>
    ) : null;

  if (stage === "confirm") {
    return (
      <main ref={quizAreaRef} className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-[520px] rounded-[14px] border bg-card p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[26px] leading-tight font-bold tracking-tight">
              Confirmer la remise
            </h1>
            {timer}
          </div>
          <p className="mt-1 text-muted-foreground">{state.quiz.title}</p>
          <div className="mt-4">{smartGuardWarning}</div>
          {isDevoir ? (
            <div className="mt-4">
              <CameraMonitorPanel
                compact
                videoRef={cameraVideoRef}
                status={cameraStatus}
                framesAvailable={cameraFramesAvailable}
                error={cameraError}
                isRequesting={cameraRequesting}
                faceStatus={faceStatus}
                attentionStatus={attentionStatus}
                objectStatus={objectStatus}
                detectedObject={detectedObject}
                detectionError={detectionError ?? objectDetectionError}
                onRequestCamera={() => void requestCamera()}
              />
            </div>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="rounded-[9px] border p-4">
              <p className="text-sm text-muted-foreground">Répondues</p>
              <p className="mt-1 text-[30px] leading-none font-bold">{answered}</p>
            </div>
            <div className="rounded-[9px] border p-4">
              <p className="text-sm text-muted-foreground">Sans réponse</p>
              <p className="mt-1 text-[30px] leading-none font-bold">{blank}</p>
            </div>
          </div>
          {blank > 0 ? (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-[9px] bg-warning-soft px-4 py-3 text-warning-text"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {blank === 1
                  ? "Une question est restée sans réponse. Elle ne rapportera aucun point."
                  : `${blank} questions sont restées sans réponse. Elles ne rapporteront aucun point.`}
              </span>
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setStage("quiz")} disabled={submitting}>
              Revenir aux questions
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : null}
              Remettre le quiz
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const question = questions[index];
  if (!question) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <Panel className="max-w-[460px] text-center">
          <p className="text-muted-foreground">Aucune question disponible pour ce quiz.</p>
          <Button asChild className="mt-4" variant="outline">
            <Link to="/eleve/quiz">← Retour</Link>
          </Button>
        </Panel>
      </main>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-card">
        <div className="mx-auto grid h-16 max-w-[1100px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 md:px-10">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <AssessmentTypeBadge type={state.quiz.assessment_type} />
              <p className="truncate font-semibold">{state.quiz.title}</p>
            </div>
            <Link
              to="/eleve/consignes"
              search={{ quizId: state.quiz.id }}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              ← Consignes
            </Link>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {timer}
            <Button onClick={() => setStage("confirm")}>Remettre</Button>
          </div>
        </div>
      </header>

      <main ref={quizAreaRef} className="mx-auto max-w-[1100px] px-4 py-6 md:px-10 md:py-8">
        {smartGuardWarning}
        <ProgressBar value={(answered / Math.max(1, total)) * 100} label="Avancement du quiz" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div>
            <section className="rounded-[14px] border bg-card p-6 md:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-muted-foreground">
                  Question {index + 1} sur {total} · {question.points} pt
                  {question.points > 1 ? "s" : ""}
                </p>
                {questionPenaltyMap[question.id] === "invalidated" ? (
                  <StatusBadge tone="danger">{FRAUD_SUSPICION_LABEL}</StatusBadge>
                ) : questionPenaltyMap[question.id] === "penalized" ? (
                  <StatusBadge tone="warning">{SMARTGUARD_PENALIZED_LABEL} (0 pt)</StatusBadge>
                ) : null}
              </div>
              <h1 className="mt-2 text-[22px] leading-snug font-semibold tracking-tight">
                {question.prompt}
              </h1>
              <div className="mt-6 space-y-3" role="radiogroup" aria-label="Réponses">
                {question.choices.map((c, k) => {
                  const selected = answers[question.id] === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void handleSelectAnswer(question.id, c.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-[9px] border px-4 py-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                        selected ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                          selected
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {letters[k]}
                      </span>
                      <span className="font-medium">{c.label}</span>
                    </button>
                  );
                })}
              </div>
              {savingQuestionId === question.id ? (
                <p className="mt-3 text-xs text-muted-foreground">Enregistrement…</p>
              ) : null}
            </section>
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={index === 0}
                onClick={() => setIndex((i) => i - 1)}
              >
                Précédent
              </Button>
              {index < total - 1 ? (
                <Button onClick={() => setIndex((i) => i + 1)}>Suivant</Button>
              ) : (
                <Button onClick={() => setStage("confirm")}>Terminer</Button>
              )}
            </div>
          </div>

          <aside className="h-fit space-y-4">
            <div className="rounded-[14px] border bg-card p-6">
              <h2 className="text-base font-semibold">Questions</h2>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {questions.map((q, k) => {
                  const done = answers[q.id] !== undefined;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-label={`Question ${k + 1}${done ? ", répondue" : ""}`}
                      aria-current={k === index ? "true" : undefined}
                      onClick={() => setIndex(k)}
                      className={cn(
                        "h-10 cursor-pointer rounded-[9px] border text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                        done
                          ? "border-foreground bg-foreground text-background"
                          : "bg-card hover:bg-muted",
                        k === index && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                      )}
                    >
                      {k + 1}
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                {answered} sur {total} répondues
              </p>
              {isDevoir ? (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5" /> SmartGuard actif
                </p>
              ) : null}
            </div>
            {isDevoir ? (
              <CameraMonitorPanel
                compact
                videoRef={cameraVideoRef}
                status={cameraStatus}
                framesAvailable={cameraFramesAvailable}
                error={cameraError}
                isRequesting={cameraRequesting}
                faceStatus={faceStatus}
                attentionStatus={attentionStatus}
                objectStatus={objectStatus}
                detectedObject={detectedObject}
                detectionError={detectionError ?? objectDetectionError}
                onRequestCamera={() => void requestCamera()}
              />
            ) : null}
          </aside>
        </div>
      </main>
    </div>
  );
}
