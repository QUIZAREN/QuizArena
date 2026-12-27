import { createFileRoute } from "@tanstack/react-router";

import { UserMessagingView } from "@/components/qa/messaging-panel";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/messagerie")({
  head: () => seo("Messagerie élève", "Contactez l’administration."),
  component: EleveMessagerie,
});

function EleveMessagerie() {
  return <UserMessagingView roleLabel="student" />;
}
