import { createFileRoute, Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { PageHeader, StatusBadge, statusTone } from "@/components/qa/kit";
import { quizEleve } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/quiz")({
  head: () => seo("Quiz disponibles", "Tous les quiz ouverts ou à venir pour votre classe."),
  component: QuizDisponibles,
});

function QuizDisponibles() {
  return (
    <>
      <PageHeader title="Quiz disponibles" subtitle={`${quizEleve.length} quiz pour la classe de 5e B`} />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {quizEleve.map((q) => (
          <article key={q.titre} className="flex flex-col rounded-[14px] border bg-card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="neutral">{q.matiere}</StatusBadge>
              <StatusBadge tone={statusTone(q.statut)}>{q.statut}</StatusBadge>
            </div>
            <h2 className="mt-4 font-semibold">{q.titre}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{q.details}</p>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">{q.echeance}</p>
            <Button asChild variant="outline" className="mt-auto w-full">
              <Link to="/eleve/consignes">Voir les consignes</Link>
            </Button>
          </article>
        ))}
      </div>
    </>
  );
}
