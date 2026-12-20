import { createFileRoute } from "@tanstack/react-router";

import { Leaderboard } from "@/components/qa/gamification";
import { PageHeader } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/classement")({
  head: () => seo("Classement", "Le classement des élèves de la classe par points et par moyenne."),
  component: Classement,
});

function Classement() {
  return (
    <>
      <PageHeader title="Classement" subtitle="Classe de 5e B · mis à jour après chaque quiz" />
      <Leaderboard highlight={null} />
    </>
  );
}
