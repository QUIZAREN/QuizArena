import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  FilterPills,
  PageHeader,
  Panel,
  StatusBadge,
  tdCls,
  thCls,
  DataTable,
} from "@/components/qa/kit";
import { createQuestionWithChoices, listLibraryQuestions } from "@/lib/api/questions";
import { useAuth } from "@/lib/auth/auth-context";
import { DIFFICULTY_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/questions-pretes")({
  head: () =>
    seo(
      "Questions prêtes à l’emploi",
      "Copiez des questions partagées de la bibliothèque dans votre banque.",
    ),
  component: QuestionsPretes,
});

function QuestionsPretes() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [subject, setSubject] = useState("Toutes");

  const libraryQuery = useQuery({
    queryKey: ["library", "questions"],
    queryFn: listLibraryQuestions,
    enabled: Boolean(profile?.id),
  });

  const copyMutation = useMutation({
    mutationFn: async (q: NonNullable<typeof libraryQuery.data>[number]) => {
      if (!profile) throw new Error("Session introuvable.");
      await createQuestionWithChoices({
        teacherId: profile.id,
        prompt: q.prompt,
        subject: q.subject,
        difficulty: q.difficulty,
        points: q.points,
        source: "bibliotheque",
        explanation: q.explanation,
        choices: q.choices.map((c) => ({ label: c.label, is_correct: c.is_correct })),
      });
    },
    onSuccess: () => {
      toast.success("Question copiée dans votre banque");
      void queryClient.invalidateQueries({ queryKey: ["teacher", "questions", profile?.id] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const items = libraryQuery.data ?? [];
  const subjects = ["Toutes", ...Array.from(new Set(items.map((q) => q.subject)))];
  const rows = items.filter((q) => subject === "Toutes" || q.subject === subject);

  return (
    <>
      <PageHeader
        title="Questions prêtes à l’emploi"
        subtitle="Questions partagées en base de données (`is_library = true`)."
      />
      {libraryQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement de la bibliothèque…
        </div>
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-muted-foreground">
            Aucune question partagée n’est encore publiée dans la bibliothèque. Vous pouvez créer
            vos propres questions ou importer un fichier CSV/JSON.
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          <FilterPills
            label="Filtrer par matière"
            options={subjects}
            value={subject}
            onChange={setSubject}
          />
          <DataTable minWidth={680}>
            <thead>
              <tr>
                <th className={thCls}>Question</th>
                <th className={thCls}>Matière</th>
                <th className={thCls}>Difficulté</th>
                <th className={thCls}>
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.id}>
                  <td className={tdCls}>
                    <span className="block font-medium">{q.prompt}</span>
                    <span className="block text-sm text-muted-foreground">
                      Réponse : {q.choices.find((c) => c.is_correct)?.label ?? "—"}
                    </span>
                  </td>
                  <td className={tdCls}>{q.subject}</td>
                  <td className={tdCls}>
                    <StatusBadge tone="neutral">{DIFFICULTY_LABELS[q.difficulty]}</StatusBadge>
                  </td>
                  <td className={`${tdCls} text-right`}>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={copyMutation.isPending}
                      onClick={() => copyMutation.mutate(q)}
                    >
                      Ajouter à ma banque
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
    </>
  );
}
