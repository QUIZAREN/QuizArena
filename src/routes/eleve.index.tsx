import { createFileRoute, Link } from "@tanstack/react-router";

import { PageHeader, Panel, ProgressBar, Ring, StatusBadge } from "@/components/qa/kit";
import { quizEleve } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/")({
  head: () => seo("Accueil élève", "Votre moyenne, vos points et les quiz à faire cette semaine."),
  component: AccueilEleve,
});

function AccueilEleve() {
  return (
    <>
      <PageHeader title="Bonjour, Chloé" subtitle="Deux quiz vous attendent cette semaine." />
      <Panel>
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
          <Ring value={86} label="Moyenne" />
          <div className="w-full min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xl font-bold tracking-tight">2 450 points</p>
              <StatusBadge tone="primary">Niveau 8</StatusBadge>
            </div>
            <div className="mt-3">
              <ProgressBar value={82} label="Progression vers le niveau 9" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Encore 550 points avant le niveau 9.</p>
          </div>
        </div>
      </Panel>
      <Panel
        title="Quiz à faire"
        className="mt-5"
        action={
          <Link to="/eleve/quiz" className="text-sm font-medium text-primary-text hover:underline">
            Tous les quiz
          </Link>
        }
      >
        <ul className="divide-y">
          {quizEleve.slice(0, 3).map((q) => (
            <li key={q.titre} className="py-3 first:pt-0 last:pb-0">
              <Link to="/eleve/consignes" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{q.titre}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {q.matiere} · {q.details}
                  </span>
                </span>
                <StatusBadge tone={q.statut === "Bientôt" ? "warning" : "primary"}>{q.echeance}</StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
