import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { PageHeader, Panel, StatusBadge } from "@/components/qa/kit";
import { importQuestionsBatch } from "@/lib/api/questions";
import { useAuth } from "@/lib/auth/auth-context";
import { parseQuestionsFile, type ImportParseResult } from "@/lib/domain/import-parser";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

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

function Importer() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ImportParseResult | null>(null);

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
      <PageHeader
        title="Importer"
        subtitle="Analyse réelle et validation de vos fichiers CSV ou JSON avant enregistrement."
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed bg-card px-6 py-12 text-center transition-colors hover:border-primary hover:bg-primary-soft/40">
            <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-text">
              <UploadCloud className="size-6" />
            </span>
            <span className="mt-1 font-semibold break-all">
              {fileName ?? "Glissez-déposez ou cliquez pour choisir un fichier"}
            </span>
            <span className="text-sm text-muted-foreground">CSV (; ou ,) ou JSON · 5 Mo max</span>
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
            <Panel title="Résultat de l’analyse">
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone="success">
                  {parsed.questions.length} valide{parsed.questions.length > 1 ? "s" : ""}
                </StatusBadge>
                {parsed.errors.length > 0 ? (
                  <StatusBadge tone="danger">
                    {parsed.errors.length} erreur{parsed.errors.length > 1 ? "s" : ""}
                  </StatusBadge>
                ) : null}
              </div>

              {parsed.errors.length > 0 ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-danger-text">
                  {parsed.errors.slice(0, 10).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}

              {parsed.questions.length > 0 ? (
                <ul className="mt-4 divide-y rounded-[9px] border">
                  {parsed.questions.slice(0, 5).map((q, idx) => (
                    <li key={`${q.prompt}-${idx}`} className="px-4 py-2.5 text-sm">
                      <p className="font-medium">{q.prompt}</p>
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

        <Panel title="Colonnes attendues" className="h-fit">
          <ul className="space-y-3">
            {columns.map(([name, text]) => (
              <li key={name}>
                <code className="rounded-md bg-muted px-1.5 py-0.5 text-[13px] font-medium">
                  {name}
                </code>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
