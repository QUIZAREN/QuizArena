import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Loader2, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DataTable,
  FilterPills,
  PageHeader,
  StatusBadge,
  tdCls,
  thCls,
  type Tone,
} from "@/components/qa/kit";
import { deleteQuestion, listTeacherQuestions } from "@/lib/api/questions";
import { djangoTeacherApi } from "@/lib/api/django-teacher";
import { useAuth } from "@/lib/auth/auth-context";
import { deliverFile } from "@/lib/download";
import { DIFFICULTY_LABELS, SOURCE_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type BankSearch = { matiere?: string; q?: string };

export const Route = createFileRoute("/enseignant/banque")({
  validateSearch: (search: Record<string, unknown>): BankSearch => {
    const out: BankSearch = {};
    const matiere = searchText(search["matiere"]);
    const q = searchText(search["q"]);
    if (matiere) out.matiere = matiere;
    if (q) out.q = q;
    return out;
  },
  head: () =>
    seo("Banque de questions", "Toutes vos questions, classées par matière, difficulté et source."),
  component: Banque,
});

const difficultyTone: Record<string, Tone> = {
  Facile: "success",
  Moyen: "warning",
  Difficile: "danger",
};

function Banque() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const matiere = search.matiere ?? "Toutes";
  const q = search.q ?? "";
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const questionsQuery = useQuery({
    queryKey: ["teacher", "questions", profile?.id],
    queryFn: () => listTeacherQuestions(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteQuestion,
    onSuccess: () => {
      toast.success("Question supprimée");
      setDeletingId(null);
      void queryClient.invalidateQueries({ queryKey: ["teacher", "questions", profile?.id] });
    },
    onError: (err) => {
      setDeletingId(null);
      toast.error(toFrenchErrorMessage(err));
    },
  });

  const all = questionsQuery.data ?? [];
  const subjects = ["Toutes", ...Array.from(new Set(all.map((b) => b.subject)))];

  const update = (nextMatiere: string, nextQ: string) => {
    const next: BankSearch = {};
    if (nextMatiere !== "Toutes") next.matiere = nextMatiere;
    if (nextQ) next.q = nextQ;
    void navigate({ to: ".", search: next, replace: true });
  };

  const needle = q.trim().toLowerCase();
  const rows = all.filter((b) => {
    const correctLabel = b.choices.find((c) => c.is_correct)?.label ?? "";
    return (
      (matiere === "Toutes" || b.subject === matiere) &&
      (!needle || `${b.prompt} ${correctLabel}`.toLowerCase().includes(needle))
    );
  });

  return (
    <>
      <PageHeader
        title="Banque de questions"
        subtitle={`${all.length} question${all.length > 1 ? "s" : ""} réutilisable${all.length > 1 ? "s" : ""} dans vos quiz.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  const blob = await djangoTeacherApi.exportQuestionsBlob("csv");
                  await deliverFile(blob, "banque-questions-quizarena.csv");
                  toast.success("Export CSV téléchargé");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Export CSV impossible.");
                }
              }}
            >
              <Download className="size-4" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                try {
                  const blob = await djangoTeacherApi.exportQuestionsBlob("json");
                  await deliverFile(blob, "banque-questions-quizarena.json");
                  toast.success("Export JSON téléchargé");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Export JSON impossible.");
                }
              }}
            >
              <Download className="size-4" /> Export JSON
            </Button>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterPills
          label="Filtrer par matière"
          options={subjects}
          value={matiere}
          onChange={(v) => update(v, q)}
        />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher une question"
            placeholder="Rechercher une question"
            className="pl-9"
            value={q}
            onChange={(e) => update(matiere, e.target.value)}
          />
        </div>
      </div>

      {questionsQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement de la banque…
        </div>
      ) : questionsQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(questionsQuery.error)}
        </p>
      ) : (
        <DataTable minWidth={720}>
          <thead>
            <tr>
              <th className={thCls}>Question</th>
              <th className={thCls}>Matière</th>
              <th className={thCls}>Difficulté</th>
              <th className={thCls}>Source</th>
              <th className={thCls}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const correctLabel = b.choices.find((c) => c.is_correct)?.label ?? "—";
              const diffLabel = DIFFICULTY_LABELS[b.difficulty];
              return (
                <tr key={b.id}>
                  <td className={tdCls}>
                    <span className="block font-medium">{b.prompt}</span>
                    <span className="block text-sm text-muted-foreground">
                      Réponse : {correctLabel} · {b.points} pt{b.points > 1 ? "s" : ""}
                    </span>
                  </td>
                  <td className={tdCls}>{b.subject}</td>
                  <td className={tdCls}>
                    <StatusBadge tone={difficultyTone[diffLabel] ?? "neutral"}>
                      {diffLabel}
                    </StatusBadge>
                  </td>
                  <td className={`${tdCls} text-muted-foreground`}>{SOURCE_LABELS[b.source]}</td>
                  <td className={`${tdCls} text-right`}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      disabled={deletingId === b.id}
                      aria-label={`Supprimer ${b.prompt}`}
                      onClick={() => {
                        setDeletingId(b.id);
                        deleteMutation.mutate(b.id);
                      }}
                    >
                      <Trash2 className="size-4 text-danger-text" />
                    </Button>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  Aucune question ne correspond à votre recherche.
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}
    </>
  );
}
