import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { PageHeader, Panel, ProgressBar, SelectField, StatCard } from "@/components/qa/kit";
import { getQuizAnalytics, listTeacherResults } from "@/lib/api/analytics";
import { listTeacherQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { percentToOutOfTwenty } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/analyses")({
  head: () =>
    seo(
      "Analyses et progression",
      "Répartition des notes sur 20, questions difficiles et progression globale par évaluation.",
    ),
  component: Analyses,
});

function Analyses() {
  const { profile } = useAuth();
  const [selectedTitle, setSelectedTitle] = useState("");

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const quizzes = quizzesQuery.data ?? [];
  const selectedQuiz = quizzes.find((q) => q.title === selectedTitle) ?? quizzes[0] ?? null;

  const analyticsQuery = useQuery({
    queryKey: ["teacher", "analytics", selectedQuiz?.id],
    queryFn: () => getQuizAnalytics(selectedQuiz!.id),
    enabled: Boolean(selectedQuiz?.id),
  });

  const resultsQuery = useQuery({
    queryKey: ["teacher", "results", profile?.id],
    queryFn: () => listTeacherResults(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const byQuiz = new Map<string, { title: string; sum: number; count: number }>();
  for (const r of resultsQuery.data ?? []) {
    if (r.status !== "submitted" || r.score_percent === null) continue;
    const cur = byQuiz.get(r.quiz_id) ?? { title: r.quiz_title, sum: 0, count: 0 };
    cur.sum += r.score_percent;
    cur.count += 1;
    byQuiz.set(r.quiz_id, cur);
  }
  const quizProgression = Array.from(byQuiz.entries()).map(([id, info]) => ({
    quiz_id: id,
    title: info.title,
    average: Math.round(info.sum / info.count),
    count: info.count,
  }));

  const data = analyticsQuery.data;
  const maxCount = Math.max(1, ...(data?.distribution.map((d) => d.count) ?? [1]));

  return (
    <>
      <PageHeader
        title="Analyses et progression"
        subtitle="Répartition des notes (/20 : 0–9, 10–11, 12–13, 14–15, 16–20), questions difficiles et progression par évaluation."
      />
      {quizzes.length === 0 ? (
        <Panel>
          <p className="text-muted-foreground">Créez un quiz pour afficher ses analyses.</p>
        </Panel>
      ) : (
        <div className="space-y-5">
          <div className="max-w-md">
            <SelectField
              id="quiz-analytics"
              label="Quiz analysé"
              value={selectedQuiz?.title ?? ""}
              onValueChange={setSelectedTitle}
              options={quizzes.map((q) => q.title)}
            />
          </div>

          {analyticsQuery.isLoading ? (
            <div className="flex items-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Calcul des statistiques…
            </div>
          ) : analyticsQuery.isError || !data ? (
            <p
              role="alert"
              className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
            >
              {toFrenchErrorMessage(analyticsQuery.error)}
            </p>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-3">
                <StatCard
                  label="Copies remises"
                  value={String(data.submitted_count)}
                  hint={`${data.expired_count} expirée${data.expired_count > 1 ? "s" : ""} · ${data.in_progress_count} en cours`}
                />
                <StatCard
                  label="Moyenne"
                  value={data.submitted_count > 0 ? `${data.average_score} %` : "—"}
                  hint={
                    data.submitted_count > 0
                      ? `${Math.round((data.average_score / 5) * 10) / 10} / 20`
                      : "Aucune copie notée"
                  }
                />
                <StatCard
                  label="Taux de réussite"
                  value={data.submitted_count > 0 ? `${data.pass_rate} %` : "—"}
                  hint="Selon le seuil du quiz"
                />
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="Répartition des notes (/20)">
                  <div
                    className="flex h-56 items-end gap-3"
                    role="img"
                    aria-label={data.distribution.map((d) => `${d.label} : ${d.count}`).join(", ")}
                  >
                    {data.distribution.map((d) => (
                      <div
                        key={d.label}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                      >
                        <span className="text-sm font-semibold tabular-nums">{d.count}</span>
                        <div
                          className="w-full max-w-14 rounded-t-[9px] bg-primary"
                          style={{ height: `${Math.max(4, (d.count / maxCount) * 78)}%` }}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-3 border-t pt-2">
                    {data.distribution.map((d) => (
                      <span
                        key={d.label}
                        className="min-w-0 flex-1 text-center text-sm text-muted-foreground"
                      >
                        {d.label}
                      </span>
                    ))}
                  </div>
                </Panel>

                <Panel title="Questions les plus difficiles">
                  {data.question_stats.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune question associée.</p>
                  ) : (
                    <ul className="space-y-4">
                      {data.question_stats.slice(0, 6).map((h) => (
                        <li key={h.question_id}>
                          <div className="mb-1.5 flex items-baseline justify-between gap-3">
                            <span className="min-w-0 font-medium">{h.prompt}</span>
                            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                              {h.error_rate} % d’erreurs
                            </span>
                          </div>
                          <ProgressBar
                            value={h.error_rate}
                            tone="warning"
                            label={`Taux d’erreurs : ${h.prompt}`}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>

              <Panel title="Progression de la classe par évaluation">
                {quizProgression.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune copie notée pour comparer la progression entre évaluations.
                  </p>
                ) : (
                  <ul className="space-y-4">
                    {quizProgression.map((qp) => (
                      <li key={qp.quiz_id}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 font-medium">{qp.title}</span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {qp.average} % ({percentToOutOfTwenty(qp.average)}/20) · {qp.count}{" "}
                            copie
                            {qp.count > 1 ? "s" : ""}
                          </span>
                        </div>
                        <ProgressBar
                          value={qp.average}
                          label={`Moyenne de la classe : ${qp.title}`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </>
          )}
        </div>
      )}
    </>
  );
}
