import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Archive,
  CheckCircle2,
  Copy,
  FileEdit,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Rocket,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AssessmentTypeBadge,
  DataTable,
  FilterPills,
  StatusBadge,
  statusTone,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { TeacherHero, TeacherStatCard } from "@/components/qa/teacher-fx";
import {
  archiveQuiz,
  deleteQuiz,
  duplicateQuiz,
  listTeacherQuizzes,
  publishQuiz,
  type TeacherQuizListItem,
} from "@/lib/api/quizzes";
import {
  djangoTeacherApi,
  getSyncedDjangoQuizId,
  setSyncedDjangoQuizId,
} from "@/lib/api/django-teacher";
import { useAuth } from "@/lib/auth/auth-context";
import { formatDateTimeFr, QUIZ_STATUS_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

type QuizSearch = { statut?: string; q?: string };

export const Route = createFileRoute("/enseignant/quiz")({
  validateSearch: (search: Record<string, unknown>): QuizSearch => {
    const out: QuizSearch = {};
    const statut = searchText(search["statut"]);
    const q = searchText(search["q"]);
    if (statut) out.statut = statut;
    if (q) out.q = q;
    return out;
  },
  head: () =>
    seo("Mes quiz", "Retrouvez, filtrez, publiez et gérez vos révisions, devoirs et tests."),
  component: MesQuiz,
});

const filters = ["Tous", "Publié", "Brouillon", "Archivé"] as const;

const rowAccent: Record<TeacherQuizListItem["assessment_type"], string> = {
  revision: "border-l-4 border-l-emerald-500",
  devoir: "border-l-4 border-l-indigo-500",
  test: "border-l-4 border-l-amber-500",
};

function MesQuiz() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [toDelete, setToDelete] = useState<TeacherQuizListItem | null>(null);
  const statut = search.statut ?? "Tous";
  const q = search.q ?? "";

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["teacher", "quizzes", profile?.id] });

  const publishMutation = useMutation({
    mutationFn: async (id: string) => {
      await publishQuiz(id);
      const djangoId = getSyncedDjangoQuizId(id);
      if (djangoId) {
        await djangoTeacherApi.updateQuiz(djangoId, { status: "published" }).catch(() => undefined);
      }
    },
    onSuccess: () => {
      toast.success("Quiz publié !");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      await archiveQuiz(id);
      const djangoId = getSyncedDjangoQuizId(id);
      if (djangoId) {
        await djangoTeacherApi.updateQuiz(djangoId, { status: "archived" }).catch(() => undefined);
      }
    },
    onSuccess: () => {
      toast.success("Quiz archivé");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const duplicateMutation = useMutation({
    mutationFn: duplicateQuiz,
    onSuccess: () => {
      toast.success("Quiz dupliqué en brouillon");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteQuiz(id);
      const djangoId = getSyncedDjangoQuizId(id);
      if (djangoId) {
        await djangoTeacherApi.deleteQuiz(djangoId).catch(() => undefined);
        setSyncedDjangoQuizId(id, null);
      }
    },
    onSuccess: () => {
      toast.success("Quiz supprimé");
      setToDelete(null);
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const update = (nextStatut: string, nextQ: string) => {
    const next: QuizSearch = {};
    if (nextStatut !== "Tous") next.statut = nextStatut;
    if (nextQ) next.q = nextQ;
    void navigate({ to: ".", search: next, replace: true });
  };

  const items = quizzesQuery.data ?? [];
  const publishedCount = items.filter((i) => i.status === "published").length;
  const draftCount = items.filter((i) => i.status === "draft").length;
  const archivedCount = items.filter((i) => i.status === "archived").length;

  const needle = q.trim().toLowerCase();
  const rows = items.filter((x) => {
    const label = QUIZ_STATUS_LABELS[x.status];
    return (
      (statut === "Tous" || label === statut) &&
      (!needle || `${x.title} ${x.subject} ${x.grade_level}`.toLowerCase().includes(needle))
    );
  });

  return (
    <>
      <TeacherHero
        icon={ListChecks}
        accent="violet"
        eyebrow="Gestion des évaluations"
        title="Mes quiz"
        subtitle={`${items.length} quiz au total · Cliquez sur une carte ci-dessous pour filtrer instantanément.`}
        actions={
          <Button asChild className="bg-white text-violet-700 shadow-sm hover:bg-white/92">
            <Link to="/enseignant/nouveau-quiz">
              <Plus className="size-4" /> Nouveau quiz
            </Link>
          </Button>
        }
      />

      <div className="qa-stagger mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TeacherStatCard
          label="Tous les quiz"
          value={String(items.length)}
          icon={ListChecks}
          accent="indigo"
          active={statut === "Tous"}
          onClick={() => update("Tous", q)}
        />
        <TeacherStatCard
          label="Publiés"
          value={String(publishedCount)}
          icon={CheckCircle2}
          accent="emerald"
          active={statut === "Publié"}
          onClick={() => update("Publié", q)}
        />
        <TeacherStatCard
          label="Brouillons"
          value={String(draftCount)}
          icon={FileEdit}
          accent="amber"
          active={statut === "Brouillon"}
          onClick={() => update("Brouillon", q)}
        />
        <TeacherStatCard
          label="Archivés"
          value={String(archivedCount)}
          icon={Archive}
          accent="rose"
          active={statut === "Archivé"}
          onClick={() => update("Archivé", q)}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterPills
          label="Filtrer par statut"
          options={filters}
          value={statut}
          onChange={(v) => update(v, q)}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher un quiz"
            placeholder="Rechercher un quiz, une matière…"
            className="rounded-full bg-card pl-9"
            value={q}
            onChange={(e) => update(statut, e.target.value)}
          />
        </div>
      </div>

      {quizzesQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement de vos quiz…
        </div>
      ) : quizzesQuery.isError ? (
        <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {toFrenchErrorMessage(quizzesQuery.error)}
        </p>
      ) : (
        <DataTable minWidth={820}>
          <thead>
            <tr className="bg-muted/40">
              <th className={thCls}>Quiz</th>
              <th className={thCls}>Type</th>
              <th className={thCls}>Statut</th>
              <th className={thCls}>Calendrier</th>
              <th className={thCls}>Questions</th>
              <th className={thCls}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => {
              const statusLabel = QUIZ_STATUS_LABELS[x.status];
              const schedule =
                x.assessment_type === "test"
                  ? formatDateTimeFr(x.scheduled_start_at)
                  : x.assessment_type === "devoir"
                    ? `Limite : ${formatDateTimeFr(x.deadline_at)}`
                    : "Ouvert librement";

              return (
                <tr
                  key={x.id}
                  className={cn(
                    "transition-colors hover:bg-primary-soft/28",
                    rowAccent[x.assessment_type],
                  )}
                >
                  <td className={tdCls}>
                    <span className="block font-semibold">{x.title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {x.subject} · {x.grade_level}
                    </span>
                  </td>
                  <td className={tdCls}>
                    <AssessmentTypeBadge type={x.assessment_type} />
                  </td>
                  <td className={tdCls}>
                    <StatusBadge tone={statusTone(statusLabel)}>{statusLabel}</StatusBadge>
                  </td>
                  <td className={`${tdCls} text-sm text-muted-foreground`}>{schedule}</td>
                  <td className={`${tdCls} font-semibold tabular-nums`}>{x.question_count}</td>
                  <td className={`${tdCls} text-right`}>
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <Button asChild variant="outline" size="sm">
                        <Link to="/enseignant/editeur" search={{ quizId: x.id }}>
                          <Pencil className="size-3.5" /> Questions
                        </Link>
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <Link to="/enseignant/nouveau-quiz" search={{ quizId: x.id }}>
                          <Settings className="size-3.5" /> Paramètres
                        </Link>
                      </Button>
                      {x.status === "draft" ? (
                        <Button
                          size="sm"
                          className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:from-emerald-700 hover:to-teal-700"
                          disabled={publishMutation.isPending}
                          onClick={() => publishMutation.mutate(x.id)}
                        >
                          <Rocket className="size-3.5" /> Publier
                        </Button>
                      ) : null}
                      {x.status === "published" ? (
                        <>
                          <Button asChild variant="outline" size="sm">
                            <Link to="/enseignant/suivi" search={{ quizId: x.id }}>
                              Suivi
                            </Link>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={archiveMutation.isPending}
                            onClick={() => archiveMutation.mutate(x.id)}
                          >
                            Archiver
                          </Button>
                        </>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        title="Dupliquer"
                        aria-label={`Dupliquer ${x.title}`}
                        onClick={() => duplicateMutation.mutate(x.id)}
                      >
                        <Copy className="size-4" />
                      </Button>
                      <Button
                        variant="destructive"
                        size="icon-sm"
                        title="Supprimer"
                        aria-label={`Supprimer ${x.title}`}
                        onClick={() => setToDelete(x)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  Aucun quiz ne correspond à votre recherche.
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent className="rounded-[14px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce quiz ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {toDelete?.title} » et ses associations seront définitivement supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="border border-danger-text/15 bg-danger-soft text-danger-text hover:bg-danger-soft/60"
              onClick={() => {
                if (toDelete) deleteMutation.mutate(toDelete.id);
              }}
            >
              Supprimer le quiz
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
