import { createFileRoute } from "@tanstack/react-router";

import { UserMessagingView } from "@/components/qa/messaging-panel";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/messagerie")({
  head: () => seo("Messagerie enseignant", "Échangez avec l’administration."),
  component: EnseignantMessagerie,
});

function EnseignantMessagerie() {
  return <UserMessagingView roleLabel="teacher" />;
}
