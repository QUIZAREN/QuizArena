import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageHeader, Panel, StatusBadge, scoreTone } from "@/components/qa/kit";
import { listStudentHistory } from "@/lib/api/analytics";
import { listStudentQuizzes } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/plan")({
  head: () => seo("Plan de révision", "Suggestions de révision basées sur vos résultats réels."),
  component: Plan,
});

function Plan() {
  const { profile } = useAuth();
  const historyQuery = useQuery({
    queryKey: ["student", "history", profile?.id],
    queryFn: () => listStudentHistory(profile!.id),
    enabled: Boolean(profile?.id),
  });
  const quizzesQuery = useQuery({
    queryKey: ["student", "quizzes"],
    queryFn: listStudentQuizzes,
    enabled: Boolean(profile?.id),
  });

  const graded = (historyQuery.data ?? []).filter(
    (h) => h.status === "submitted" && h.score_percent !== null,
  );
  const bySubject = new Map<string, number[]>();
  for (const h of graded) {
    const arr = bySubject.get(h.subject) ?? [];
    arr.push(h.score_percent ?? 0);
    bySubject.set(h.subject, arr);
  }
  const priorities = Array.from(bySubject.entries())
    .map(([subject, scores]) => ({
      subject,
      average: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      count: scores.length,
    }))
    .sort((a, b) => a.average - b.average);

  const revisions = (quizzesQuery.data ?? []).filter((q) => q.assessment_type === "revision");

  return (
    <>
      <PageHeader
        title="Plan de révision"
        subtitle="Priorités calculées automatiquement à partir de vos tentatives notées."
      />
      {historyQuery.isLoading || quizzesQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Analyse de vos résultats…
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Panel title="Matières à travailler en priorité">
            {priorities.length === 0 ? (
              <p className="text-muted-foreground">
                Complétez votre premier quiz noté pour obtenir des recommandations personnalisées.
              </p>
            ) : (
              <ul className="divide-y">
                {priorities.map((p) => {
                  const tone = scoreTone(p.average);
                  return (
                    <li
                      key={p.subject}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium">{p.subject}</p>
                        <p className="text-sm text-muted-foreground">
                          {p.count} tentative{p.count > 1 ? "s" : ""} notée{p.count > 1 ? "s" : ""}
                        </p>
                      </div>
                      <StatusBadge tone={tone === "primary" ? "primary" : tone}>
                        {p.average} %
                      </StatusBadge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Révisions ouvertes" className="h-fit">
            {revisions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucune révision libre n’est encore publiée.
              </p>
            ) : (
              <ul className="space-y-3">
                {revisions.slice(0, 5).map((r) => (
                  <li key={r.id} className="rounded-[9px] border p-3">
                    <p className="font-medium">{r.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {r.subject} · {r.question_count} questions
                    </p>
                    <Button asChild size="sm" variant="outline" className="mt-2 w-full">
                      <Link to="/eleve/consignes" search={{ quizId: r.id }}>
                        Réviser
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
