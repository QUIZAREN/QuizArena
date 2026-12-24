import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Download, FileJson, FileSpreadsheet, Loader2, Upload, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Panel, StatusBadge } from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { importQuestionsBatch } from "@/lib/api/questions";
import { useAuth } from "@/lib/auth/auth-context";
import { deliverFile } from "@/lib/download";
import { parseQuestionsFile, type ImportParseResult } from "@/lib/domain/import-parser";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/enseignant/importer")({
  head: () =>
    seo("Importer des questions", "Importez vos questions depuis un fichier CSV ou JSON."),
  component: Importer,
});

const columns = [
  ["question", "L’énoncé de la question"],
  ["reponse_1 … reponse_4", "Les réponses proposées (2 à 4)"],
  ["bonne_reponse", "Numéro de la bonne réponse (1 à 4)"],
  ["matiere", "Par exemple : Mathématiques"],
  ["difficulte", "Facile, Moyen ou Difficile"],
  ["points", "Nombre de points (1 par défaut)"],
] as const;

const SAMPLE_CSV = [
  "question;reponse_1;reponse_2;reponse_3;reponse_4;bonne_reponse;matiere;difficulte;points",
  "Combien font 3/4 + 1/4 ?;1;2/4;3/8;4/8;1;Mathématiques;Facile;2",
  "Quelle est la capitale du Japon ?;Séoul;Tokyo;Pékin;Bangkok;2;Géographie;Facile;1",
].join("\n");

const SAMPLE_JSON = JSON.stringify(
  [
    {
      question: "Quel gaz est absorbé pendant la photosynthèse ?",
      reponse_1: "Dioxygène",
      reponse_2: "Dioxyde de carbone",
      reponse_3: "Diazote",
      reponse_4: "Hélium",
      bonne_reponse: 2,
      matiere: "SVT",
      difficulte: "Moyen",
      points: 2,
    },
  ],
  null,
  2,
);

function Importer() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const importMutation = useMutation({
    mutationFn: importQuestionsBatch,
    onSuccess: (count) => {
      toast.success(
        `${count} question${count > 1 ? "s" : ""} importée${count > 1 ? "s" : ""} dans la banque.`,
      );
      setFileName(null);
      setParsed(null);
      void queryClient.invalidateQueries({ queryKey: ["teacher", "questions", profile?.id] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const handleFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Le fichier dépasse la limite de 5 Mo.");
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setParsed(parseQuestionsFile(file.name, text));
  };

  return (
    <>
      <TeacherHero
        icon={Upload}
        accent="amber"
        eyebrow="Import CSV & JSON"
        title="Importer des questions"
        subtitle="Analysez, vérifiez et importez vos fichiers CSV ou JSON directement dans votre banque réutilisable."
        actions={
          <>
            <Button
              size="sm"
              className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
              onClick={() =>
                void deliverFile(
                  new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8" }),
                  "modele-questions-quizarena.csv",
                )
              }
            >
              <Download className="size-4" /> Modèle CSV
            </Button>
            <Button
              size="sm"
              className="bg-white text-orange-700 shadow-sm hover:bg-white/92"
              onClick={() =>
                void deliverFile(
                  new Blob([SAMPLE_JSON], { type: "application/json;charset=utf-8" }),
                  "modele-questions-quizarena.json",
                )
              }
            >
              <Download className="size-4" /> Modèle JSON
            </Button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f) void handleFile(f);
            }}
            className={cn(
              "qa-lift flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-dashed bg-gradient-to-br from-amber-500/8 via-card to-orange-500/8 px-6 py-14 text-center transition-all",
              dragOver
                ? "scale-[1.01] border-amber-500 bg-amber-500/12 shadow-lg shadow-amber-500/15"
                : "border-amber-400/50 hover:border-amber-500",
            )}
          >
            <span className="qa-float flex size-14 items-center justify-center rounded-[16px] bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/30">
              <UploadCloud className="size-7" />
            </span>
            <span className="mt-1 text-base font-bold break-all">
              {fileName ?? "Glissez-déposez ou cliquez pour choisir un fichier"}
            </span>
            <span className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-700 dark:text-emerald-300">
                <FileSpreadsheet className="size-3.5" /> CSV (; ou ,)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2.5 py-1 font-semibold text-indigo-700 dark:text-indigo-300">
                <FileJson className="size-3.5" /> JSON
              </span>
              <span>· 5 Mo max</span>
            </span>
            <input
              type="file"
              accept=".csv,.json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
          </label>

          {parsed ? (
            <Panel title="Résultat de l’analyse" className="qa-pop-in border-t-4 border-t-amber-500">
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone="success">
                  <CheckCircle2 className="mr-1 size-3.5" />
                  {parsed.questions.length} valide{parsed.questions.length > 1 ? "s" : ""}
                </StatusBadge>
                {parsed.errors.length > 0 ? (
                  <StatusBadge tone="danger">
                    {parsed.errors.length} erreur{parsed.errors.length > 1 ? "s" : ""}
                  </StatusBadge>
                ) : null}
              </div>

              {parsed.errors.length > 0 ? (
                <ul className="mt-3 list-disc space-y-1 rounded-[10px] bg-danger-soft/60 py-2.5 pr-3 pl-7 text-sm text-danger-text">
                  {parsed.errors.slice(0, 10).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}

              {parsed.questions.length > 0 ? (
                <ul className="mt-4 divide-y rounded-[12px] border">
                  {parsed.questions.slice(0, 5).map((q, idx) => (
                    <li
                      key={`${q.prompt}-${idx}`}
                      className="px-4 py-3 text-sm transition-colors hover:bg-muted/35"
                    >
                      <p className="font-semibold">{q.prompt}</p>
                      <p className="text-xs text-muted-foreground">
                        {q.subject} · {q.choices.length} choix · {q.points} pt
                        {q.points > 1 ? "s" : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-4 flex justify-end">
                <Button
                  disabled={parsed.questions.length === 0 || importMutation.isPending}
                  className="bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:from-amber-600 hover:to-orange-600"
                  onClick={() => importMutation.mutate(parsed.questions)}
                >
                  {importMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                  Importer {parsed.questions.length} question
                  {parsed.questions.length > 1 ? "s" : ""}
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>

        <Panel title="Colonnes attendues" className="h-fit border-t-4 border-t-indigo-500">
          <ul className="space-y-3">
            {columns.map(([name, text]) => (
              <li key={name} className="rounded-[10px] bg-muted/40 p-2.5">
                <code className="rounded-md bg-indigo-500/12 px-2 py-0.5 text-[12px] font-bold text-indigo-700 dark:text-indigo-300">
                  {name}
                </code>
                <p className="mt-1 text-xs text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
