import { createFileRoute, Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/consignes")({
  head: () => seo("Consignes du quiz", "Lisez les consignes avant de commencer le quiz : questions, durée et tentatives."),
  component: Consignes,
});

const rules = [
  "Le minuteur démarre dès que vous commencez et ne peut pas être mis en pause.",
  "Une seule réponse est correcte par question.",
  "Vous pouvez revenir sur une question tant que le quiz n’est pas remis.",
  "Une question laissée vide ne rapporte aucun point, sans pénalité.",
  "Le quiz est remis automatiquement à la fin du temps.",
];
const facts = [
  ["Questions", "10"],
  ["Durée", "20 minutes"],
  ["Tentatives", "2 restantes"],
] as const;

function Consignes() {
  return (
    <>
      <PageHeader title="Consignes" subtitle="Les fractions et les décimaux · Mathématiques" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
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
        </Panel>
        <Panel className="h-fit">
          <dl className="divide-y">
            {facts.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <Button asChild className="mt-4 w-full">
            <Link to="/passer-le-quiz">Commencer le quiz</Link>
          </Button>
        </Panel>
      </div>
    </>
  );
}
