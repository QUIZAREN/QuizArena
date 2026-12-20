import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { DropZone, PageHeader, Panel, StatusBadge } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/pdf")({
  head: () => seo("Réviser depuis un PDF", "Déposez un cours en PDF pour le transformer en questions de révision."),
  component: ReviserPdf,
});

function ReviserPdf() {
  const [file, setFile] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Réviser depuis un PDF" subtitle="Transformez un cours en questions d’entraînement." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <DropZone
          title="Déposez votre cours ici"
          hint="ou cliquez pour le choisir · PDF, 20 pages maximum"
          accept=".pdf"
          fileName={file}
          onFile={setFile}
        />
        <Panel title="Prêt à réviser" className="h-fit">
          {file ? (
            <>
              <StatusBadge tone="success">12 questions prêtes</StatusBadge>
              <p className="mt-3 font-medium break-all">{file}</p>
              <p className="mt-1 text-sm text-muted-foreground">Environ 10 minutes de révision.</p>
              <Button asChild className="mt-4 w-full">
                <Link to="/eleve/plan">Ajouter à mon plan de révision</Link>
              </Button>
            </>
          ) : (
            <p className="text-muted-foreground">
              Ajoutez un PDF pour préparer vos questions de révision. Vos fichiers restent visibles
              uniquement par vous.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
