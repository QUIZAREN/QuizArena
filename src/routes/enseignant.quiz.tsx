import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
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
import { DataTable, FilterPills, PageHeader, StatusBadge, statusTone, tdCls, thCls } from "@/components/qa/kit";
import { quizList, type Quiz } from "@/data/sample";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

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
  head: () => seo("Mes quiz", "Retrouvez, filtrez et gérez tous vos quiz publiés, brouillons et archivés."),
  component: MesQuiz,
});

const filters = ["Tous", "Publié", "Brouillon", "Archivé"];

function MesQuiz() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [items, setItems] = useState(quizList);
  const [toDelete, setToDelete] = useState<Quiz | null>(null);
  const statut = search.statut ?? "Tous";
  const q = search.q ?? "";

  const update = (nextStatut: string, nextQ: string) => {
    const next: QuizSearch = {};
    if (nextStatut !== "Tous") next.statut = nextStatut;
    if (nextQ) next.q = nextQ;
    void navigate({ to: ".", search: next, replace: true });
  };

  const needle = q.trim().toLowerCase();
  const rows = items.filter(
    (x) =>
      (statut === "Tous" || x.statut === statut) &&
      (!needle || `${x.titre} ${x.matiere}`.toLowerCase().includes(needle)),
  );

  return (
    <>
      <PageHeader
        title="Mes quiz"
        subtitle={`${items.length} quiz au total`}
        actions={
          <Button asChild>
            <Link to="/enseignant/nouveau-quiz">
              <Plus /> Nouveau quiz
            </Link>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterPills label="Filtrer par statut" options={filters} value={statut} onChange={(v) => update(v, q)} />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher un quiz"
            placeholder="Rechercher un quiz"
            className="pl-9"
            value={q}
            onChange={(e) => update(statut, e.target.value)}
          />
        </div>
      </div>
      <DataTable>
        <thead>
          <tr>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Type</th>
            <th className={thCls}>Statut</th>
            <th className={thCls}>Nombre de questions</th>
            <th className={thCls}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id}>
              <td className={tdCls}>
                <span className="block font-medium">{x.titre}</span>
                <span className="block text-sm text-muted-foreground">{x.matiere}</span>
              </td>
              <td className={tdCls}>{x.type}</td>
              <td className={tdCls}>
                <StatusBadge tone={statusTone(x.statut)}>{x.statut}</StatusBadge>
              </td>
              <td className={tdCls}>{x.questions}</td>
              <td className={`${tdCls} text-right`}>
                <Button variant="destructive" size="sm" onClick={() => setToDelete(x)}>
                  Supprimer
                </Button>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                Aucun quiz ne correspond à votre recherche.
              </td>
            </tr>
          ) : null}
        </tbody>
      </DataTable>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent className="rounded-[14px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce quiz ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {toDelete?.titre} » et ses {toDelete?.questions} questions seront supprimés. Cette
              action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="border border-danger-text/15 bg-danger-soft text-danger-text hover:bg-danger-soft/60"
              onClick={() => {
                if (toDelete) {
                  setItems((prev) => prev.filter((p) => p.id !== toDelete.id));
                  toast.success("Quiz supprimé");
                }
                setToDelete(null);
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
