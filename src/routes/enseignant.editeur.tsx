import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, TextField } from "@/components/qa/kit";
import { quizEnCours } from "@/data/sample";
import { cn } from "@/lib/utils";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/editeur")({
  head: () => seo("Éditeur de question", "Rédigez une question, ses réponses, ses points et sa difficulté."),
  component: Editeur,
});

type Draft = { texte: string; options: string[]; correcte: number; points: number; difficulte: string };

const initial: Draft[] = quizEnCours.questions.map((q, i) => ({
  texte: q.texte,
  options: [...q.choix],
  correcte: q.correcte,
  points: 2,
  difficulte: i % 3 === 0 ? "Facile" : i % 3 === 1 ? "Moyen" : "Difficile",
}));

function Editeur() {
  const [drafts, setDrafts] = useState(initial);
  const [index, setIndex] = useState(0);
  const current = drafts[index];
  if (!current) return null;

  const patch = (p: Partial<Draft>) =>
    setDrafts((prev) => prev.map((d, k) => (k === index ? { ...d, ...p } : d)));

  return (
    <>
      <PageHeader title="Éditeur de question" subtitle={`${quizEnCours.titre} · question ${index + 1} sur ${drafts.length}`} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel>
          <div className="space-y-1.5">
            <Label htmlFor="question">Énoncé de la question</Label>
            <Textarea
              id="question"
              rows={3}
              className="rounded-[9px] bg-card text-[15px] shadow-none"
              value={current.texte}
              onChange={(e) => patch({ texte: e.target.value })}
            />
          </div>
          <fieldset className="mt-6">
            <legend className="text-sm font-medium">Réponses</legend>
            <p className="text-sm text-muted-foreground">Cochez la bonne réponse.</p>
            <div className="mt-3 space-y-2">
              {current.options.map((opt, k) => (
                <div
                  key={k}
                  className={cn(
                    "flex items-center gap-3 rounded-[9px] border px-3 py-2",
                    current.correcte === k && "border-success bg-success-soft",
                  )}
                >
                  <input
                    type="radio"
                    name="correcte"
                    className="size-4 shrink-0 accent-primary"
                    aria-label={`Réponse ${k + 1} correcte`}
                    checked={current.correcte === k}
                    onChange={() => patch({ correcte: k })}
                  />
                  <Input
                    aria-label={`Réponse ${k + 1}`}
                    value={opt}
                    onChange={(e) => patch({ options: current.options.map((o, j) => (j === k ? e.target.value : o)) })}
                  />
                </div>
              ))}
            </div>
            <Button
              variant="ghost"
              className="mt-3 text-primary-text"
              onClick={() => patch({ options: [...current.options, ""] })}
            >
              <Plus /> Ajouter une réponse
            </Button>
          </fieldset>
          <div className="mt-6 flex justify-end border-t pt-5">
            <Button onClick={() => toast.success("Question enregistrée")}>Enregistrer la question</Button>
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title="Réglages">
            <div className="space-y-4">
              <TextField
                id="points"
                label="Points"
                type="number"
                min={1}
                value={current.points}
                onChange={(e) => patch({ points: Number(e.target.value) || 1 })}
              />
              <SelectField
                id="difficulte"
                label="Difficulté"
                value={current.difficulte}
                onValueChange={(v) => patch({ difficulte: v })}
                options={["Facile", "Moyen", "Difficile"]}
              />
            </div>
          </Panel>
          <Panel title="Questions">
            <div className="grid grid-cols-5 gap-2">
              {drafts.map((_, k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={`Question ${k + 1}`}
                  aria-current={k === index ? "true" : undefined}
                  onClick={() => setIndex(k)}
                  className={cn(
                    "h-10 cursor-pointer rounded-[9px] border text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                    k === index ? "border-primary bg-primary-soft text-primary-text" : "bg-card hover:bg-muted",
                  )}
                >
                  {k + 1}
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
