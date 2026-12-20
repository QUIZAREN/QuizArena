import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader, Panel, Stepper } from "@/components/qa/kit";
import { banque, matieres } from "@/data/sample";
import { cn } from "@/lib/utils";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/questions-pretes")({
  head: () => seo("Questions prêtes à l’emploi", "Choisissez une catégorie et une difficulté, puis ajoutez des questions toutes faites."),
  component: QuestionsPretes,
});

const steps = ["Catégorie", "Difficulté", "Aperçu", "Confirmation"];
const levels = [
  { name: "Facile", text: "Notions de base, pour démarrer." },
  { name: "Moyen", text: "Application directe du cours." },
  { name: "Difficile", text: "Problèmes à plusieurs étapes." },
];
const preview = banque.slice(0, 5);

function Choice({ selected, onClick, title, text }: { selected: boolean; onClick: () => void; title: string; text?: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-[9px] border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
        selected ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted",
      )}
    >
      <span className="block font-medium">{title}</span>
      {text ? <span className="mt-1 block text-sm text-muted-foreground">{text}</span> : null}
    </button>
  );
}

function QuestionsPretes() {
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState("Mathématiques");
  const [level, setLevel] = useState("Moyen");
  const [picked, setPicked] = useState<number[]>([0, 1, 2, 3, 4]);

  return (
    <>
      <PageHeader title="Questions prêtes à l’emploi" subtitle="Des questions vérifiées, à ajouter en quelques clics." />
      <Panel className="max-w-[760px]">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <div role="radiogroup" aria-label="Catégorie" className="grid gap-3 sm:grid-cols-3">
            {matieres.map((m) => (
              <Choice key={m} title={m} selected={category === m} onClick={() => setCategory(m)} />
            ))}
          </div>
        ) : null}

        {step === 1 ? (
          <div role="radiogroup" aria-label="Difficulté" className="grid gap-3 sm:grid-cols-3">
            {levels.map((l) => (
              <Choice key={l.name} title={l.name} text={l.text} selected={level === l.name} onClick={() => setLevel(l.name)} />
            ))}
          </div>
        ) : null}

        {step === 2 ? (
          <div>
            <p className="mb-3 text-muted-foreground">
              {category} · {level} · {picked.length} question{picked.length > 1 ? "s" : ""} sélectionnée
              {picked.length > 1 ? "s" : ""}
            </p>
            <ul className="divide-y rounded-[9px] border">
              {preview.map((p, i) => (
                <li key={p.question} className="flex items-start gap-3 px-4 py-3">
                  <Checkbox
                    id={`q-${i}`}
                    className="mt-1"
                    checked={picked.includes(i)}
                    onCheckedChange={(c) =>
                      setPicked((prev) => (c === true ? [...prev, i] : prev.filter((x) => x !== i)))
                    }
                  />
                  <label htmlFor={`q-${i}`} className="min-w-0 cursor-pointer">
                    <span className="block font-medium">{p.question}</span>
                    <span className="block text-sm text-muted-foreground">Réponse : {p.reponse}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="rounded-[9px] bg-success-soft p-6 text-center">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <h2 className="mt-3 text-lg font-semibold">
              {picked.length} question{picked.length > 1 ? "s" : ""} ajoutée{picked.length > 1 ? "s" : ""} à votre banque
            </h2>
            <p className="mt-1 text-muted-foreground">
              {category} · {level}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link to="/enseignant/banque">Voir la banque de questions</Link>
              </Button>
              <Button variant="outline" onClick={() => setStep(0)}>
                Ajouter d’autres questions
              </Button>
            </div>
          </div>
        ) : null}

        {step < 3 ? (
          <div className="mt-8 flex items-center justify-between gap-3 border-t pt-5">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
              Précédent
            </Button>
            <Button disabled={step === 2 && picked.length === 0} onClick={() => setStep((s) => s + 1)}>
              {step === 2 ? "Ajouter à la banque" : "Suivant"}
            </Button>
          </div>
        ) : null}
      </Panel>
    </>
  );
}
