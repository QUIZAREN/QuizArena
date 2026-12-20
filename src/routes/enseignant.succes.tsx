import { createFileRoute } from "@tanstack/react-router";

import { BadgeCards, DailyChallenges } from "@/components/qa/gamification";
import { PageHeader } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/succes")({
  head: () => seo("Succès et défis", "Les badges obtenus par la classe et l’avancement des défis du jour."),
  component: Succes,
});

function Succes() {
  return (
    <>
      <PageHeader title="Succès et défis" subtitle="Ce qui motive la classe cette semaine." />
      <BadgeCards personal={false} />
      <div className="mt-5">
        <DailyChallenges title="Défis du jour de la classe" />
      </div>
    </>
  );
}
