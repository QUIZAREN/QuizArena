import { createFileRoute } from "@tanstack/react-router";

import { PageHeader, Panel, StatusBadge, statusTone } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/plan")({
  head: () => seo("Plan de révision", "Votre plan de révision de la semaine, jour par jour."),
  component: Plan,
});

const days = [
  { jour: "Lun", titre: "Additionner des fractions", detail: "8 questions · 10 min", statut: "Fait" },
  { jour: "Mar", titre: "Comparer des fractions", detail: "10 questions · 12 min", statut: "Prochain" },
  { jour: "Mer", titre: "Diviser des fractions", detail: "8 questions · 10 min", statut: "À venir" },
  { jour: "Jeu", titre: "Quiz blanc : fractions et décimaux", detail: "10 questions · 20 min", statut: "À venir" },
];

function Plan() {
  return (
    <>
      <PageHeader title="Plan de révision" subtitle="Semaine du 14 décembre" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Cette semaine">
          <ul className="divide-y">
            {days.map((d) => (
              <li key={d.jour} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 py-3 first:pt-0 last:pb-0">
                <span className="flex size-11 items-center justify-center rounded-[9px] bg-muted text-sm font-semibold">
                  {d.jour}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{d.titre}</span>
                  <span className="block text-sm text-muted-foreground">{d.detail}</span>
                </span>
                <StatusBadge tone={statusTone(d.statut)}>{d.statut}</StatusBadge>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Pourquoi ce plan" className="h-fit">
          <p className="text-muted-foreground">
            Vos deux derniers quiz montrent des erreurs sur la comparaison et la division de
            fractions. Le plan commence par ce que vous maîtrisez, puis avance vers ces deux points
            avant le quiz blanc de jeudi.
          </p>
        </Panel>
      </div>
    </>
  );
}
