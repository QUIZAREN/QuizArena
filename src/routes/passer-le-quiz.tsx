import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Clock } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ProgressBar, Ring } from "@/components/qa/kit";
import { useSmartGuard } from "@/hooks/use-smartguard";
import { quizEnCours } from "@/data/sample";
import { countAnswered, formatTime, isTimeCritical, scorePercent, type Answers } from "@/lib/quiz";
import { getSmartGuardEventLabel } from "@/lib/smartguard";
import { cn } from "@/lib/utils";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/passer-le-quiz")({
  head: () =>
    seo(
      "Passer le quiz",
      "Répondez aux questions avant la fin du temps, puis remettez votre quiz.",
    ),
  component: PasserLeQuiz,
});

const letters = ["A", "B", "C", "D", "E", "F"];
const { questions } = quizEnCours;
const total = questions.length;

function PasserLeQuiz() {
  const [stage, setStage] = useState<"quiz" | "confirm" | "done">("quiz");
  const [answers, setAnswers] = useState<Answers>({});
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(quizEnCours.dureeSecondes);
  const [dismissedWarningId, setDismissedWarningId] = useState<string | null>(null);
  const { quizAreaRef, latestBehavioralViolation } = useSmartGuard({
    enabled: stage === "quiz" || stage === "confirm",
    elapsedQuizTime: quizEnCours.dureeSecondes - left,
    quizStage: stage,
  });

  useEffect(() => {
    if (stage === "done") return undefined;
    const id = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  useEffect(() => {
    if (left === 0) setStage("done");
  }, [left]);

  const answered = countAnswered(answers, total);
  const blank = total - answered;
  const critical = isTimeCritical(left);
  const warning =
    latestBehavioralViolation?.id !== dismissedWarningId ? latestBehavioralViolation : null;
  const smartGuardWarning = warning ? (
    <Alert role="status" aria-live="polite" className="mb-5 border-border bg-muted text-foreground">
      <AlertTriangle className="size-4 text-muted-foreground" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <AlertTitle>Activité détectée</AlertTitle>
          <AlertDescription>{getSmartGuardEventLabel(warning.eventType)}.</AlertDescription>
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

  if (stage === "done") {
    const score = scorePercent(
      questions.map((q) => q.correcte),
      answers,
    );
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-[460px] rounded-[14px] border bg-card p-8 text-center">
          <div className="flex justify-center">
            <Ring value={score} label="Score" size={168} stroke={13} />
          </div>
          <h1 className="mt-6 text-[26px] leading-tight font-bold tracking-tight">Quiz remis</h1>
          <p className="mt-1 text-muted-foreground">
            {quizEnCours.titre} · {answered} sur {total} répondues
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/eleve">Accueil</Link>
            </Button>
            <Button asChild>
              <Link to="/eleve/performances">Voir mes performances</Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  const timer = (
    <span
      role="timer"
      aria-label="Temps restant"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold tabular-nums",
        critical ? "bg-danger-soft text-danger-text" : "bg-muted text-foreground",
      )}
    >
      <Clock className="size-4" />
      {formatTime(left)}
    </span>
  );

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
          <p className="mt-1 text-muted-foreground">{quizEnCours.titre}</p>
          {smartGuardWarning}
          <div className="mt-6 grid grid-cols-2 gap-4">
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
            <Button variant="outline" onClick={() => setStage("quiz")}>
              Revenir aux questions
            </Button>
            <Button onClick={() => setStage("done")}>Remettre le quiz</Button>
          </div>
        </div>
      </main>
    );
  }

  const question = questions[index];
  if (!question) return null;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b bg-card">
        <div className="mx-auto grid h-16 max-w-[1100px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 md:px-10">
          <div className="min-w-0">
            <p className="truncate font-semibold">{quizEnCours.titre}</p>
            <Link
              to="/eleve/consignes"
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              ← Quitter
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
        <ProgressBar value={(answered / total) * 100} label="Avancement du quiz" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div>
            <section className="rounded-[14px] border bg-card p-6 md:p-8">
              <p className="text-sm font-medium text-muted-foreground">
                Question {index + 1} sur {total}
              </p>
              <h1 className="mt-2 text-[22px] leading-snug font-semibold tracking-tight">
                {question.texte}
              </h1>
              <div className="mt-6 space-y-3" role="radiogroup" aria-label="Réponses">
                {question.choix.map((c, k) => {
                  const selected = answers[index] === k;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setAnswers((prev) => ({ ...prev, [index]: k }))}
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
                      <span className="font-medium">{c}</span>
                    </button>
                  );
                })}
              </div>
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

          <aside className="h-fit rounded-[14px] border bg-card p-6">
            <h2 className="text-base font-semibold">Questions</h2>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {questions.map((_, k) => {
                const done = answers[k] !== undefined;
                return (
                  <button
                    key={k}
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
          </aside>
        </div>
      </main>
    </div>
  );
}
