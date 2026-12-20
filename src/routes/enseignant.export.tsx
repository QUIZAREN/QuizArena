import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader, Panel, SelectField } from "@/components/qa/kit";
import { resultats } from "@/data/sample";
import { deliverFile, toCsv } from "@/lib/download";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/export")({
  head: () => seo("Export CSV", "Téléchargez les résultats d’un quiz au format CSV."),
  component: ExportCsv,
});

const quizNames = Array.from(new Set(resultats.map((r) => r.quiz)));
const columns = [
  { key: "eleve", label: "Élève" },
  { key: "quiz", label: "Quiz" },
  { key: "score", label: "Score" },
  { key: "temps", label: "Temps" },
] as const;
type ColumnKey = (typeof columns)[number]["key"];

function ExportCsv() {
  const [quiz, setQuiz] = useState(quizNames[0] ?? "");
  const [picked, setPicked] = useState<ColumnKey[]>(["eleve", "score", "temps"]);
  const active = columns.filter((c) => picked.includes(c.key));
  const rows = resultats.filter((r) => r.quiz === quiz);

  const download = () => {
    const lines = [
      active.map((c) => c.label),
      ...rows.map((r) => active.map((c) => (c.key === "score" ? `${r.score} %` : r[c.key]))),
    ];
    void deliverFile(new Blob([toCsv(lines)], { type: "text/csv;charset=utf-8" }), "resultats-quizarena.csv");
  };

  return (
    <>
      <PageHeader title="Export CSV" subtitle="Récupérez les résultats pour votre tableur ou votre logiciel de notes." />
      <Panel className="max-w-[560px]">
        <div className="space-y-5">
          <SelectField id="quiz" label="Quiz" value={quiz} onValueChange={setQuiz} options={quizNames} />
          <fieldset>
            <legend className="text-sm font-medium">Colonnes à inclure</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {columns.map((c) => (
                <div key={c.key} className="flex items-center gap-2.5">
                  <Checkbox
                    id={`col-${c.key}`}
                    checked={picked.includes(c.key)}
                    onCheckedChange={(v) =>
                      setPicked((prev) => (v === true ? [...prev, c.key] : prev.filter((k) => k !== c.key)))
                    }
                  />
                  <label htmlFor={`col-${c.key}`} className="cursor-pointer">
                    {c.label}
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
          <p className="text-sm text-muted-foreground">
            {rows.length} ligne{rows.length > 1 ? "s" : ""} · {active.length} colonne{active.length > 1 ? "s" : ""}
          </p>
          <Button disabled={active.length === 0 || rows.length === 0} onClick={download}>
            <Download /> Télécharger le CSV
          </Button>
        </div>
      </Panel>
    </>
  );
}
