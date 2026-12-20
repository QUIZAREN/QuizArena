import { createFileRoute } from "@tanstack/react-router";

import { PageHeader, Panel, ProgressBar } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/analyses")({
  head: () => seo("Analyses de la classe", "Répartition des notes et questions les plus difficiles pour la classe."),
  component: Analyses,
});

const distribution = [
  { label: "Moins de 50", count: 3 },
  { label: "50 à 69", count: 6 },
  { label: "70 à 89", count: 12 },
  { label: "90 et plus", count: 5 },
];
const hardest = [
  { texte: "Combien font 3/4 ÷ 1/2 ?", erreurs: 62 },
  { texte: "Quelle fraction est la plus grande ?", erreurs: 54 },
  { texte: "Combien font 5/6 − 1/3 ?", erreurs: 46 },
  { texte: "Combien font 2/3 × 3/5 ?", erreurs: 38 },
];
const max = Math.max(...distribution.map((d) => d.count));

function Analyses() {
  return (
    <>
      <PageHeader title="Analyses de la classe" subtitle="Les fractions et les décimaux · 26 copies" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Répartition des notes">
          <div className="flex h-56 items-end gap-4" role="img" aria-label="Répartition des notes : 3 élèves sous 50, 6 entre 50 et 69, 12 entre 70 et 89, 5 à 90 et plus">
            {distribution.map((d) => (
              <div key={d.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                <span className="text-sm font-semibold">{d.count}</span>
                <div className="w-full max-w-16 rounded-t-[9px] bg-primary" style={{ height: `${(d.count / max) * 78}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 border-t pt-2">
            {distribution.map((d) => (
              <span key={d.label} className="min-w-0 flex-1 text-center text-sm text-muted-foreground">
                {d.label}
              </span>
            ))}
          </div>
        </Panel>
        <Panel title="Questions les plus difficiles">
          <ul className="space-y-4">
            {hardest.map((h) => (
              <li key={h.texte}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium">{h.texte}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{h.erreurs} % d’erreurs</span>
                </div>
                <ProgressBar value={h.erreurs} tone="warning" label={`Taux d’erreurs : ${h.texte}`} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
