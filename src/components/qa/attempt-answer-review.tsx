import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MinusCircle,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import { Panel, StatusBadge } from "@/components/qa/kit";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getAttemptCorrection, type CorrectionItem } from "@/lib/api/attempts";
import { formatDurationSeconds } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import {
  getSmartGuardEventCategory,
  getSmartGuardEventLabel,
  type SmartGuardEventType,
} from "@/lib/smartguard";
import { cn } from "@/lib/utils";

const letters = ["A", "B", "C", "D", "E", "F"];

export const FRAUD_SUSPICION_LABEL = "Invalide – Suspicion de fraude";
export const SMARTGUARD_PENALIZED_LABEL = "Pénalisé SmartGuard";

export function AttemptSmartGuardSummaryBadge({
  hasFraudSuspicion,
  penalizedCount,
}: {
  hasFraudSuspicion: boolean;
  penalizedCount: number;
}) {
  if (hasFraudSuspicion) {
    return <StatusBadge tone="danger">{FRAUD_SUSPICION_LABEL}</StatusBadge>;
  }
  if (penalizedCount > 0) {
    return <StatusBadge tone="warning">{SMARTGUARD_PENALIZED_LABEL}</StatusBadge>;
  }
  return null;
}

export function AnswerCorrectionCard({ item, index }: { item: CorrectionItem; index: number }) {
  const sgStatus = item.smartguard_status ?? "valid";
  const isPenalized = sgStatus === "penalized";
  const isInvalidated = sgStatus === "invalidated";
  const hasPenalty = isPenalized || isInvalidated;
  const displayedPoints = hasPenalty ? 0 : item.earned_points;
  const allEvents = item.smartguard_events ?? [];
  const behavioralEvents = allEvents.filter(
    (ev) => getSmartGuardEventCategory(ev.event_type as SmartGuardEventType) === "behavioral",
  );
  const events = behavioralEvents.length > 0 ? behavioralEvents : allEvents;
  const violationCount = item.smartguard_violation_count ?? events.length;

  return (
    <Panel
      className={cn(
        isInvalidated && "border-danger/60 bg-danger-soft/15",
        isPenalized && "border-warning/60 bg-warning-soft/15",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          Question {index + 1} · {displayedPoints} / {item.points} pt
          {item.points > 1 ? "s" : ""}
          {hasPenalty ? " (score ramené à 0 par SmartGuard)" : ""}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {isInvalidated ? (
            <StatusBadge tone="danger">
              <ShieldAlert className="mr-1 size-3.5" /> {FRAUD_SUSPICION_LABEL}
            </StatusBadge>
          ) : isPenalized ? (
            <StatusBadge tone="warning">
              <AlertTriangle className="mr-1 size-3.5" /> {SMARTGUARD_PENALIZED_LABEL} (0 pt)
            </StatusBadge>
          ) : null}

          {!hasPenalty ? (
            item.is_correct ? (
              <StatusBadge tone="success">
                <CheckCircle2 className="mr-1 size-3.5" /> Correcte
              </StatusBadge>
            ) : item.is_unanswered ? (
              <StatusBadge tone="neutral">
                <MinusCircle className="mr-1 size-3.5" /> Sans réponse
              </StatusBadge>
            ) : (
              <StatusBadge tone="danger">
                <XCircle className="mr-1 size-3.5" /> Incorrecte
              </StatusBadge>
            )
          ) : null}
        </div>
      </div>

      <p className="mt-2 font-semibold">{item.prompt}</p>

      {hasPenalty ? (
        <div
          role="note"
          className={cn(
            "mt-3 rounded-[9px] border px-3.5 py-2.5 text-sm",
            isInvalidated
              ? "border-danger/30 bg-danger-soft text-danger-text"
              : "border-warning/30 bg-warning-soft text-warning-text",
          )}
        >
          <p className="font-semibold">
            {isInvalidated
              ? `Réponse invalidée — 2e+ violation SmartGuard détectée pendant l’épreuve (${violationCount} sur cette question)`
              : "Réponse pénalisée à 0 pt (1re violation SmartGuard de la tentative)"}
          </p>
          {item.smartguard_reason ? (
            <p className="mt-0.5">Motif principal : {item.smartguard_reason}</p>
          ) : null}
          {events.length > 0 ? (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
              {events.map((ev) => (
                <li key={ev.id}>
                  {getSmartGuardEventLabel(ev.event_type as SmartGuardEventType)} · à{" "}
                  {formatDurationSeconds(ev.elapsed_quiz_seconds)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <ul className="mt-3 space-y-2">
        {item.choices.map((c, k) => {
          const picked = item.selected_choice_id === c.id;
          return (
            <li
              key={c.id}
              className={cn(
                "flex items-center justify-between gap-3 rounded-[9px] border px-3 py-2 text-sm",
                c.is_correct && "border-success bg-success-soft text-success-text",
                picked && !c.is_correct && "border-danger bg-danger-soft text-danger-text",
              )}
            >
              <span>
                <strong>{letters[k]}.</strong> {c.label}
              </span>
              <span className="shrink-0 text-xs font-medium">
                {c.is_correct ? "Bonne réponse" : picked ? "Réponse choisie" : ""}
              </span>
            </li>
          );
        })}
      </ul>

      {item.explanation ? (
        <p className="mt-3 rounded-[9px] bg-muted px-3 py-2 text-sm text-muted-foreground">
          {item.explanation}
        </p>
      ) : null}
    </Panel>
  );
}

export function TeacherAttemptReviewDialog({
  attemptId,
  studentName,
  quizTitle,
  scorePercent,
  open,
  onOpenChange,
}: {
  attemptId: string | null;
  studentName: string;
  quizTitle: string;
  scorePercent: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const reviewQuery = useQuery({
    queryKey: ["teacher", "attempt-review", attemptId],
    queryFn: () => getAttemptCorrection(attemptId!),
    enabled: Boolean(open && attemptId),
  });

  const data = reviewQuery.data;
  const unattributedEvents = (data?.smartguard_events ?? []).filter(
    (ev) =>
      !ev.question_id &&
      getSmartGuardEventCategory(ev.event_type as SmartGuardEventType) === "behavioral",
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto rounded-[14px]">
        <DialogHeader>
          <DialogTitle>
            Copie de {studentName} — {quizTitle}
          </DialogTitle>
          <DialogDescription>
            {scorePercent !== null ? `Score final : ${scorePercent} %` : "Tentative non notée"}
            {(data?.smartguard_violation_count ?? 0) > 0
              ? ` · ${data?.smartguard_violation_count} violation${(data?.smartguard_violation_count ?? 0) > 1 ? "s" : ""} SmartGuard sur l’épreuve`
              : ""}
            {data?.has_fraud_suspicion ? ` · ${FRAUD_SUSPICION_LABEL}` : ""}
          </DialogDescription>
        </DialogHeader>

        {reviewQuery.isLoading ? (
          <div className="flex items-center gap-2 py-10 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement des réponses de l’élève…
          </div>
        ) : reviewQuery.isError ? (
          <p
            role="alert"
            className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
          >
            {toFrenchErrorMessage(reviewQuery.error)}
          </p>
        ) : !data?.allowed ? (
          <p className="text-sm text-muted-foreground">
            Les réponses détaillées ne sont pas disponibles pour cette tentative (tentative expirée
            ou non remise).
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <AttemptSmartGuardSummaryBadge
                hasFraudSuspicion={Boolean(data.has_fraud_suspicion)}
                penalizedCount={data.smartguard_penalized_count ?? 0}
              />
            </div>
            {unattributedEvents.length > 0 ? (
              <Panel className="border-warning/50 bg-warning-soft/20">
                <p className="text-sm font-semibold text-warning-text">
                  Événements SmartGuard détectés hors question ({unattributedEvents.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                  {unattributedEvents.map((ev) => (
                    <li key={ev.id}>
                      {getSmartGuardEventLabel(ev.event_type as SmartGuardEventType)} · à{" "}
                      {formatDurationSeconds(ev.elapsed_quiz_seconds)}
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
            {data.items.map((item, idx) => (
              <AnswerCorrectionCard key={item.question_id} item={item} index={idx} />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
