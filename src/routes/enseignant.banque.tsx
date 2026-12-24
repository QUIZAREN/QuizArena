import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Download,
  FileText,
  Flame,
  Library,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DataTable,
  FilterPills,
  StatusBadge,
  tdCls,
  thCls,
  type Tone,
} from "@/components/qa/kit";
import { subjectStripeClass, TeacherHero, TeacherStatCard } from "@/components/qa/teacher-fx";
import { deleteQuestion, listTeacherQuestions } from "@/lib/api/questions";
import { djangoTeacherApi } from "@/lib/api/django-teacher";
import { useAuth } from "@/lib/auth/auth-context";
import { deliverFile } from "@/lib/download";
import { DIFFICULTY_LABELS, SOURCE_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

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
  const [difficultyFilter, setDifficultyFilter] = useState<string>("Toutes");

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
  const easyCount = all.filter((b) => b.difficulty === "facile").length;
  const mediumCount = all.filter((b) => b.difficulty === "moyen").length;
  const hardCount = all.filter((b) => b.difficulty === "difficile").length;

  const update = (nextMatiere: string, nextQ: string) => {
    const next: BankSearch = {};
    if (nextMatiere !== "Toutes") next.matiere = nextMatiere;
    if (nextQ) next.q = nextQ;
    void navigate({ to: ".", search: next, replace: true });
  };

  const needle = q.trim().toLowerCase();
  const rows = all.filter((b) => {
    const correctLabel = b.choices.find((c) => c.is_correct)?.label ?? "";
    const diffLabel = DIFFICULTY_LABELS[b.difficulty];
    return (
      (matiere === "Toutes" || b.subject === matiere) &&
      (difficultyFilter === "Toutes" || diffLabel === difficultyFilter) &&
      (!needle || `${b.prompt} ${correctLabel}`.toLowerCase().includes(needle))
    );
  });

  return (
    <>
      <TeacherHero
        icon={Library}
        accent="emerald"
        eyebrow="Ressources réutilisables"
        title="Banque de questions"
        subtitle={`${all.length} question${all.length > 1 ? "s" : ""} prête${all.length > 1 ? "s" : ""} à être réutilisée${all.length > 1 ? "s" : ""} ou exportée${all.length > 1 ? "s" : ""} en CSV / JSON.`}
        actions={
          <>
            <Button
              size="sm"
              className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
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
              size="sm"
              className="bg-white text-emerald-700 shadow-sm hover:bg-white/92"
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
          </>
        }
      />

      <div className="qa-stagger mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TeacherStatCard
          label="Total"
          value={String(all.length)}
          icon={Library}
          accent="indigo"
          active={difficultyFilter === "Toutes"}
          onClick={() => setDifficultyFilter("Toutes")}
        />
        <TeacherStatCard
          label="Faciles"
          value={String(easyCount)}
          icon={Sparkles}
          accent="emerald"
          active={difficultyFilter === "Facile"}
          onClick={() => setDifficultyFilter("Facile")}
        />
        <TeacherStatCard
          label="Moyennes"
          value={String(mediumCount)}
          icon={Flame}
          accent="amber"
          active={difficultyFilter === "Moyen"}
          onClick={() => setDifficultyFilter("Moyen")}
        />
        <TeacherStatCard
          label="Difficiles"
          value={String(hardCount)}
          icon={Flame}
          accent="rose"
          active={difficultyFilter === "Difficile"}
          onClick={() => setDifficultyFilter("Difficile")}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPills
            label="Filtrer par matière"
            options={subjects}
            value={matiere}
            onChange={(v) => update(v, q)}
          />
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link to="/enseignant/importer">
              <Upload className="size-3.5" /> Importer
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link to="/enseignant/pdf">
              <FileText className="size-3.5" /> Depuis PDF
            </Link>
          </Button>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher une question"
            placeholder="Rechercher une question…"
            className="rounded-full bg-card pl-9"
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
            <tr className="bg-muted/40">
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
                <tr key={b.id} className="transition-colors hover:bg-emerald-500/5">
                  <td className={tdCls}>
                    <span className="block font-semibold">{b.prompt}</span>
                    <span className="block text-sm text-muted-foreground">
                      Réponse : <strong className="text-foreground/85">{correctLabel}</strong> ·{" "}
                      {b.points} pt{b.points > 1 ? "s" : ""}
                    </span>
                  </td>
                  <td className={tdCls}>
                    <span
                      className={cn(
                        "inline-flex rounded-full border-l-3 px-2.5 py-0.5 text-xs font-semibold",
                        subjectStripeClass(b.subject),
                      )}
                    >
                      {b.subject}
                    </span>
                  </td>
                  <td className={tdCls}>
                    <StatusBadge tone={difficultyTone[diffLabel] ?? "neutral"}>
                      {diffLabel}
                    </StatusBadge>
                  </td>
                  <td className={`${tdCls} text-sm text-muted-foreground`}>
                    {SOURCE_LABELS[b.source]}
                  </td>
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
