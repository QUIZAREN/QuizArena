import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropZone, PageHeader, Panel, StatusBadge, Stepper } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/pdf")({
  head: () => seo("Questions à partir d’un PDF", "Déposez un cours en PDF et relisez les questions proposées avant de les valider."),
  component: DepuisPdf,
});

const steps = ["Dépôt du PDF", "Relecture", "Confirmation"];
const generated = [
  { texte: "Dans quelle partie de la cellule végétale se déroule la photosynthèse ?", reponse: "Dans les chloroplastes" },
  { texte: "Quel gaz est rejeté par la plante pendant la photosynthèse ?", reponse: "Le dioxygène" },
  { texte: "Quelle source d’énergie est indispensable à la photosynthèse ?", reponse: "La lumière" },
];

function DepuisPdf() {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<string | null>(null);
  const [items, setItems] = useState(generated);
  const [editing, setEditing] = useState<number | null>(null);
  const [valid, setValid] = useState<number[]>([]);

  return (
    <>
      <PageHeader title="Questions à partir d’un PDF" subtitle="Partez d’un cours, relisez les questions, gardez les meilleures." />
      <div className="max-w-[760px]">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <>
            <DropZone
              title="Déposez votre PDF ici"
              hint="ou cliquez pour le choisir · PDF, 20 pages maximum"
              accept=".pdf"
              fileName={file}
              onFile={setFile}
            />
            <div className="mt-4 flex justify-end">
              <Button disabled={!file} onClick={() => setStep(1)}>
                Générer les questions
              </Button>
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <ul className="space-y-4">
              {items.map((q, i) => (
                <li key={i}>
                  <Panel>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone="neutral">Brouillon {i + 1}</StatusBadge>
                      <StatusBadge tone="success">Confiance élevée</StatusBadge>
                      {valid.includes(i) ? <StatusBadge tone="primary">Validée</StatusBadge> : null}
                    </div>
                    {editing === i ? (
                      <Input
                        aria-label={`Énoncé de la question ${i + 1}`}
                        className="mt-3"
                        value={q.texte}
                        onChange={(e) =>
                          setItems((prev) => prev.map((p, k) => (k === i ? { ...p, texte: e.target.value } : p)))
                        }
                      />
                    ) : (
                      <p className="mt-3 font-medium">{q.texte}</p>
                    )}
                    <p className="mt-1 text-sm text-muted-foreground">Réponse attendue : {q.reponse}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(editing === i ? null : i)}>
                        {editing === i ? "Terminer" : "Modifier"}
                      </Button>
                      <Button
                        size="sm"
                        disabled={valid.includes(i)}
                        onClick={() => {
                          setValid((prev) => [...prev, i]);
                          if (editing === i) setEditing(null);
                        }}
                      >
                        Valider
                      </Button>
                    </div>
                  </Panel>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" onClick={() => setStep(0)}>
                Précédent
              </Button>
              <Button disabled={valid.length === 0} onClick={() => setStep(2)}>
                Ajouter {valid.length} question{valid.length > 1 ? "s" : ""} à la banque
              </Button>
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <Panel className="text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <h2 className="mt-3 text-lg font-semibold">
              {valid.length} question{valid.length > 1 ? "s" : ""} ajoutée{valid.length > 1 ? "s" : ""} à votre banque
            </h2>
            <p className="mt-1 text-muted-foreground">Source : {file}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link to="/enseignant/banque">Voir la banque de questions</Link>
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setStep(0);
                  setFile(null);
                  setValid([]);
                }}
              >
                Déposer un autre PDF
              </Button>
            </div>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
