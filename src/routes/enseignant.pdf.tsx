import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropZone, PageHeader, Panel } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/pdf")({
  head: () =>
    seo("Questions à partir d’un PDF", "Générez des questions à partir d’un cours en PDF."),
  component: DepuisPdf,
});

function DepuisPdf() {
  const [file, setFile] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title="Questions à partir d’un PDF"
        subtitle="Partez d’un cours en PDF pour enrichir votre banque de questions."
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <DropZone
          title="Déposez votre PDF ici"
          hint="ou cliquez pour le choisir · PDF, 20 pages maximum"
          accept=".pdf"
          fileName={file}
          onFile={setFile}
        />
        <Panel title="Service IA non configuré" className="h-fit">
          <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p>
              La génération automatique de questions depuis un PDF nécessite une intégration IA côté
              serveur (ex. fonction Edge Supabase ou passerelle sécurisée). Aucune fausse question
              n’est générée côté client.
            </p>
          </div>
          {file ? (
            <p className="mt-3 text-sm font-medium break-all">Fichier sélectionné : {file}</p>
          ) : null}
          <Button asChild variant="outline" className="mt-4 w-full">
            <Link to="/enseignant/importer">Importer un CSV / JSON</Link>
          </Button>
        </Panel>
      </div>
    </>
  );
}
