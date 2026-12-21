import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AssessmentTypeBadge,
  PageHeader,
  Panel,
  StatusBadge,
  statusTone,
} from "@/components/qa/kit";
import { startOrResumeAttempt } from "@/lib/api/attempts";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import {
  ASSESSMENT_TYPE_LABELS,
  formatDateTimeFr,
  formatDurationSeconds,
  resolveStudentQuizAvailability,
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type ConsignesSearch = { quizId?: string };

export const Route = createFileRoute("/eleve/consignes")({
  validateSearch: (search: Record<string, unknown>): ConsignesSearch => {
    const quizId = searchText(search["quizId"]);
    return quizId ? { quizId } : {};
  },
  head: () =>
    seo(
      "Consignes du quiz",
      "Lisez les consignes et les règles propres à votre révision, devoir ou test.",
    ),
  component: Consignes,
});

function Consignes() {
  const { quizId } = Route.useSearch();
  const navigate = useNavigate();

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
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  if (!quizId) {
    return (
      <Panel className="max-w-[560px]">
        <h1 className="text-xl font-bold tracking-tight">Aucun quiz sélectionné</h1>
        <p className="mt-2 text-muted-foreground">
          Choisissez une révision, un devoir ou un test depuis la liste de vos quiz disponibles.
        </p>
        <Button asChild className="mt-5">
          <Link to="/eleve/quiz">Voir mes quiz disponibles</Link>
        </Button>
      </Panel>
    );
  }

  if (quizzesQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement des consignes…
      </div>
    );
  }

  const quiz = (quizzesQuery.data ?? []).find((q) => q.id === quizId);
  if (!quiz) {
    return (
      <Panel className="max-w-[560px]">
        <h1 className="text-xl font-bold tracking-tight">Évaluation introuvable</h1>
        <p className="mt-2 text-muted-foreground">
          Ce quiz n’est pas publié ou ne vous est pas assigné.
        </p>
        <Button asChild className="mt-5" variant="outline">
          <Link to="/eleve/quiz">← Retour aux quiz disponibles</Link>
        </Button>
      </Panel>
    );
  }

  const serverNowMs = new Date(quiz.server_now).getTime();
  const av = resolveStudentQuizAvailability(quiz, serverNowMs);
  const attemptsLeft = Math.max(0, quiz.max_attempts - quiz.attempts_used);

  const rules =
    quiz.assessment_type === "revision"
      ? [
          "Cette révision est ouverte librement, sans échéance ni minuteur strict.",
          "SmartGuard n’est pas actif pendant une révision.",
          "Une seule réponse est correcte par question ; vous pouvez naviguer librement.",
          "Une question laissée vide ne rapporte aucun point, sans pénalité.",
          "Vos réponses sont corrigées côté serveur dès que vous remettez la révision.",
        ]
      : quiz.assessment_type === "devoir"
        ? [
            "Votre minuteur personnel démarre dès que vous commencez et continue même si vous actualisez la page.",
            "La tentative doit être remise avant la fin de votre minuteur personnel ET avant la date limite globale.",
            "Si votre minuteur personnel ou la date limite expire, la tentative est marquée comme expirée sans remise automatique ni notation.",
            "SmartGuard est actif pendant toute la tentative et lors de l’écran de confirmation (copier/coller/couper/clic droit bloqués, changements d’onglet ou sorties de plein écran signalés sans collecte de contenu).",
            "Une question laissée vide ne rapporte aucun point, sans pénalité.",
          ]
        : [
            `La salle d’attente ouvre ${quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES} minutes avant l’heure prévue. Les questions restent masquées jusqu’au démarrage.`,
            `Un compte à rebours de ${quiz.countdown_seconds ?? TEST_COUNTDOWN_SECONDS} secondes précède la première question.`,
            `Chaque question dure ${quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS} secondes et avance automatiquement.`,
            "Aucune navigation manuelle (précédent/suivant) n’est possible. Tous les élèves suivent le même calendrier serveur.",
            "En cas d’arrivée tardive, d’actualisation ou de reconnexion, vous retrouvez la question active et son temps restant.",
            "SmartGuard est actif pendant l’épreuve (aucun contenu du presse-papiers ni mot de passe n’est collecté).",
          ];

  const facts: [string, string][] = [
    ["Type", ASSESSMENT_TYPE_LABELS[quiz.assessment_type]],
    ["Questions", String(quiz.question_count)],
    ["Points totaux", `${quiz.total_points} pts`],
  ];

  if (quiz.assessment_type === "devoir") {
    facts.push(["Ouverture", formatDateTimeFr(quiz.available_from)]);
    facts.push(["Date limite", formatDateTimeFr(quiz.deadline_at)]);
    facts.push(["Durée personnelle", formatDurationSeconds(quiz.duration_seconds)]);
    facts.push([
      "Tentatives restantes",
      String(quiz.in_progress_attempt_id ? attemptsLeft + 1 : attemptsLeft),
    ]);
  } else if (quiz.assessment_type === "test") {
    facts.push(["Début prévu", formatDateTimeFr(quiz.scheduled_start_at)]);
    facts.push([
      "Salle d’attente",
      `${quiz.early_open_minutes ?? TEST_EARLY_OPEN_MINUTES} min avant`,
    ]);
    facts.push([
      "Par question",
      `${quiz.question_duration_seconds ?? TEST_QUESTION_DURATION_SECONDS} s`,
    ]);
    facts.push(["Tentative", "1 unique"]);
  } else {
    facts.push([
      "Tentatives restantes",
      String(quiz.in_progress_attempt_id ? attemptsLeft + 1 : attemptsLeft),
    ]);
    facts.push(["SmartGuard", "Désactivé"]);
  }

  return (
    <>
      <PageHeader
        title="Consignes"
        subtitle={`${quiz.title} · ${quiz.subject}`}
        actions={
          <div className="flex items-center gap-2">
            <AssessmentTypeBadge type={quiz.assessment_type} />
            <StatusBadge tone={statusTone(av.label)}>{av.label}</StatusBadge>
          </div>
        }
      />
      {quiz.description ? (
        <p className="mb-5 max-w-3xl text-muted-foreground">{quiz.description}</p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Avant de commencer">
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
            <p className="mt-5 flex items-start gap-2 rounded-[9px] bg-muted px-4 py-3 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <span>
                Protection SmartGuard : aucune donnée personnelle, aucun contenu du presse-papiers
                et aucun mot de passe n’est jamais collecté.
              </span>
            </p>
          ) : null}
        </Panel>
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
            disabled={!av.canStartOrResume || startMutation.isPending}
            onClick={() => startMutation.mutate(quiz.id)}
          >
            {startMutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {av.state === "in_progress"
              ? "Reprendre la tentative"
              : av.state === "waiting_room"
                ? "Entrer en salle d’attente"
                : av.state === "live"
                  ? "Rejoindre le test en direct"
                  : av.canStartOrResume
                    ? "Commencer"
                    : av.label}
          </Button>
          <Button asChild variant="outline" className="mt-2 w-full">
            <Link to="/eleve/quiz">← Retour aux quiz</Link>
          </Button>
        </Panel>
      </div>
    </>
  );
}
