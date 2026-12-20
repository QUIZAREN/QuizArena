import { createFileRoute, Link } from "@tanstack/react-router";

import { PageHeader, Panel, StatCard, StatusBadge, scoreTone } from "@/components/qa/kit";
import { resultats } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/resultats")({
  head: () => seo("Accueil résultats", "Moyenne de la classe, taux de réalisation et dernières copies remises."),
  component: AccueilResultats,
});

function AccueilResultats() {
  return (
    <>
      <PageHeader title="Résultats et performance" subtitle="Classe de 5e B · 26 élèves" />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard label="Moyenne de la classe" value="74 %" hint="+3 points depuis novembre" />
        <StatCard label="Taux de réalisation" value="77 %" hint="20 élèves sur 26 ont remis" />
        <StatCard label="Élèves à surveiller" value="3" hint="Moyenne sous 50 %" />
      </div>
      <Panel
        title="Dernières copies remises"
        className="mt-5"
        action={
          <Link to="/enseignant/resultats-eleves" className="text-sm font-medium text-primary-text hover:underline">
            Tout voir
          </Link>
        }
      >
        <ul className="divide-y">
          {resultats.slice(0, 6).map((r) => (
            <li key={r.eleve} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.eleve}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {r.quiz} · {r.quand}
                </p>
              </div>
              <StatusBadge tone={scoreTone(r.score) === "danger" ? "danger" : scoreTone(r.score)}>
                {r.score} %
              </StatusBadge>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
