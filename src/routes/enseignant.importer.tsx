import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropZone, PageHeader, Panel } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/importer")({
  head: () => seo("Importer des questions", "Importez vos questions depuis un fichier CSV ou JSON."),
  component: Importer,
});

const columns = [
  ["question", "L’énoncé de la question"],
  ["reponse_1 … reponse_4", "Les réponses proposées"],
  ["bonne_reponse", "Le numéro de la bonne réponse (1 à 4)"],
  ["matiere", "Par exemple : Mathématiques"],
  ["difficulte", "Facile, Moyen ou Difficile"],
  ["points", "Nombre de points, 1 par défaut"],
] as const;

function Importer() {
  const [file, setFile] = useState<string | null>(null);
  return (
    <>
      <PageHeader title="Importer" subtitle="Ajoutez des questions à votre banque depuis un fichier." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <DropZone
            title="Glissez-déposez votre fichier ici"
            hint="ou cliquez pour le choisir · CSV ou JSON, 5 Mo maximum"
            accept=".csv,.json"
            fileName={file}
            onFile={setFile}
          />
          <div className="mt-4 flex justify-end">
            <Button
              disabled={!file}
              onClick={() => {
                toast.success("Questions ajoutées à la banque");
                setFile(null);
              }}
            >
              Importer les questions
            </Button>
          </div>
        </div>
        <Panel title="Colonnes attendues">
          <ul className="space-y-3">
            {columns.map(([name, text]) => (
              <li key={name}>
                <code className="rounded-md bg-muted px-1.5 py-0.5 text-[13px] font-medium">{name}</code>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
