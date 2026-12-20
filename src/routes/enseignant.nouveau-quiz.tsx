import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, Stepper, TextField } from "@/components/qa/kit";
import { matieres, niveaux } from "@/data/sample";
import { cn } from "@/lib/utils";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/nouveau-quiz")({
  head: () => seo("Nouveau quiz", "Créez un quiz en trois étapes : détails, type et calendrier, notation."),
  component: NouveauQuiz,
});

const steps = ["Détails", "Type et calendrier", "Notation"];
const types = [
  { name: "Planifié", text: "S’ouvre et se ferme à des dates précises." },
  { name: "Permanent", text: "Reste ouvert en permanence." },
  { name: "Entraînement", text: "Sans note, pour s’exercer." },
];

function NouveauQuiz() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [titre, setTitre] = useState("Les fractions et les décimaux");
  const [matiere, setMatiere] = useState("Mathématiques");
  const [classe, setClasse] = useState("5e");
  const [type, setType] = useState("Planifié");
  const [correction, setCorrection] = useState(true);
  const [melanger, setMelanger] = useState(false);

  const finish = (message: string) => {
    toast.success(message);
    void navigate({ to: "/enseignant/quiz" });
  };

  return (
    <>
      <PageHeader title="Nouveau quiz" subtitle="Trois étapes pour préparer votre quiz." />
      <Panel className="max-w-[760px]">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextField id="titre" label="Titre du quiz" value={titre} onChange={(e) => setTitre(e.target.value)} />
            </div>
            <SelectField id="matiere" label="Matière" value={matiere} onValueChange={setMatiere} options={matieres} />
            <SelectField id="classe" label="Classe" value={classe} onValueChange={setClasse} options={niveaux} />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                rows={3}
                className="rounded-[9px] bg-card text-[15px] shadow-none"
                defaultValue="Additionner, comparer et convertir des fractions simples en nombres décimaux."
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-5">
            <div role="radiogroup" aria-label="Type de quiz" className="grid gap-3 sm:grid-cols-3">
              {types.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  role="radio"
                  aria-checked={type === t.name}
                  onClick={() => setType(t.name)}
                  className={cn(
                    "cursor-pointer rounded-[9px] border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                    type === t.name ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
                  )}
                >
                  <span className="block font-medium">{t.name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{t.text}</span>
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField id="ouverture" label="Date d’ouverture" type="date" defaultValue="2027-01-11" disabled={type !== "Planifié"} />
              <TextField id="heure" label="Heure" type="time" defaultValue="09:00" disabled={type !== "Planifié"} />
              <TextField id="duree" label="Durée (minutes)" type="number" min={1} defaultValue={20} />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField id="points" label="Points par question" type="number" min={1} defaultValue={2} />
              <TextField id="seuil" label="Note de passage (%)" type="number" min={0} max={100} defaultValue={50} />
              <TextField id="tentatives" label="Tentatives autorisées" type="number" min={1} defaultValue={2} />
            </div>
            <div className="divide-y rounded-[9px] border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="correction">Afficher la correction après la remise</Label>
                <Switch id="correction" checked={correction} onCheckedChange={setCorrection} />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="melanger">Mélanger l’ordre des questions</Label>
                <Switch id="melanger" checked={melanger} onCheckedChange={setMelanger} />
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < 2 ? (
            <Button onClick={() => setStep((s) => s + 1)}>Suivant</Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => finish("Quiz enregistré en brouillon")}>
                Enregistrer en brouillon
              </Button>
              <Button onClick={() => finish("Quiz publié")}>Publier</Button>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
