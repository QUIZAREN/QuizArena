import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Globe, Library, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DataTable,
  FilterPills,
  Panel,
  SelectField,
  StatusBadge,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import {
  djangoTeacherApi,
  type OpenTriviaCategory,
  type OpenTriviaQuestion,
} from "@/lib/api/django-teacher";
import { createQuestionWithChoices, listLibraryQuestions } from "@/lib/api/questions";
import { useAuth } from "@/lib/auth/auth-context";
import { DIFFICULTY_LABELS, SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/enseignant/questions-pretes")({
  head: () =>
    seo(
      "Questions prêtes & Open Trivia DB",
      "Importez des questions depuis l’API Open Trivia DB ou la bibliothèque partagée.",
    ),
  component: QuestionsPretes,
});

function QuestionsPretes() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"opentdb" | "library">("opentdb");
  const [subject, setSubject] = useState("Toutes");

  // Open Trivia DB state
  const [categories, setCategories] = useState<OpenTriviaCategory[]>([]);
  const [live, setLive] = useState<boolean | null>(null);
  const [categoryId, setCategoryId] = useState("19");
  const [difficulty, setDifficulty] = useState("moyen");
  const [amount, setAmount] = useState(5);
  const [targetSubject, setTargetSubject] = useState<string>(SUBJECTS[0]);
  const [fetching, setFetching] = useState(false);
  const [fetched, setFetched] = useState<Array<OpenTriviaQuestion & { selected: boolean }>>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [importedCount, setImportedCount] = useState<number | null>(null);

  useEffect(() => {
    djangoTeacherApi
      .getOpenTriviaCategories()
      .then((res) => {
        setCategories(res.categories);
        setLive(res.live);
      })
      .catch(() => setLive(false));
  }, []);

  const libraryQuery = useQuery({
    queryKey: ["library", "questions"],
    queryFn: listLibraryQuestions,
    enabled: Boolean(profile?.id) && tab === "library",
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

  const handleFetchTrivia = async () => {
    setFetching(true);
    setImportedCount(null);
    try {
      const res = await djangoTeacherApi.fetchOpenTrivia({
        amount,
        category_id: categoryId === "all" ? "" : categoryId,
        difficulty: difficulty === "all" ? "" : difficulty,
        type: "multiple",
        subject: targetSubject,
      });
      setFetched(
        res.questions.map((q) => ({ ...q, subject: targetSubject, selected: true })),
      );
      toast.success(`${res.questions.length} question(s) récupérée(s) depuis Open Trivia DB`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur Open Trivia DB.");
    } finally {
      setFetching(false);
    }
  };

  const selectedTrivia = fetched.filter((q) => q.selected);

  const handleImportTrivia = async () => {
    if (selectedTrivia.length === 0) return;
    try {
      const res = await djangoTeacherApi.importOpenTrivia(selectedTrivia);
      setImportedCount(res.imported_count);
      toast.success(`${res.imported_count} question(s) importée(s) via Django`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import impossible.");
    }
  };

  const items = libraryQuery.data ?? [];
  const subjects = ["Toutes", ...Array.from(new Set(items.map((q) => q.subject)))];
  const rows = items.filter((q) => subject === "Toutes" || q.subject === subject);

  return (
    <>
      <TeacherHero
        icon={Sparkles}
        accent="cyan"
        eyebrow="Sources externes"
        title="Questions prêtes & Open Trivia DB"
        subtitle="Récupérez des questions externes via l’API Open Trivia DB ou piochez dans la bibliothèque partagée."
        actions={
          <div className="flex items-center gap-2">
            {live !== null ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold shadow-sm",
                  live
                    ? "bg-emerald-400/95 text-emerald-950"
                    : "bg-amber-300/95 text-amber-950",
                )}
              >
                <Globe className="size-3.5" />
                {live ? "Open Trivia DB en ligne" : "API hors ligne"}
              </span>
            ) : null}
          </div>
        }
      />

      <div className="mb-5 inline-flex flex-wrap gap-2 rounded-full border bg-card p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setTab("opentdb")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition-all",
            tab === "opentdb"
              ? "bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Globe className="size-4" /> API Open Trivia DB
        </button>
        <button
          type="button"
          onClick={() => setTab("library")}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition-all",
            tab === "library"
              ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Library className="size-4" /> Bibliothèque partagée
        </button>
      </div>

      {tab === "opentdb" ? (
        <div className="space-y-5">
          <Panel title="Rechercher des questions externes">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Catégorie Open Trivia DB</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger className="h-10 rounded-[9px] bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Toutes catégories</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <SelectField
                id="otdb-sub"
                label="Matière cible"
                value={targetSubject}
                onValueChange={setTargetSubject}
                options={SUBJECTS}
              />
              <div className="space-y-1.5">
                <Label htmlFor="otdb-num">Nombre</Label>
                <Input
                  id="otdb-num"
                  type="number"
                  min={1}
                  max={20}
                  value={amount}
                  onChange={(e) => setAmount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Label>Difficulté :</Label>
                <Select value={difficulty} onValueChange={setDifficulty}>
                  <SelectTrigger className="h-9 w-36 rounded-[9px] bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Toutes</SelectItem>
                    <SelectItem value="easy">Facile</SelectItem>
                    <SelectItem value="medium">Moyen</SelectItem>
                    <SelectItem value="hard">Difficile</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button disabled={fetching} onClick={() => void handleFetchTrivia()}>
                <RefreshCw className={`size-4 ${fetching ? "animate-spin" : ""}`} />
                {fetching ? "Récupération…" : "Récupérer"}
              </Button>
            </div>
          </Panel>

          {importedCount !== null ? (
            <div className="flex items-center gap-2 rounded-[12px] border border-success bg-success-soft p-4 text-success-text">
              <CheckCircle2 className="size-5" />
              <span className="font-medium">
                {importedCount} question(s) enregistrée(s) dans votre banque de questions !
              </span>
            </div>
          ) : null}

          {fetched.length > 0 ? (
            <Panel
              className="qa-pop-in border-t-4 border-t-sky-500"
              title={`Relecture avant import (${selectedTrivia.length}/${fetched.length} sélectionnées)`}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const allSelected = selectedTrivia.length === fetched.length;
                      setFetched((prev) => prev.map((p) => ({ ...p, selected: !allSelected })));
                    }}
                  >
                    {selectedTrivia.length === fetched.length ? "Tout désélectionner" : "Tout sélectionner"}
                  </Button>
                  <Button
                    size="sm"
                    className="bg-gradient-to-r from-sky-600 to-indigo-600 text-white hover:from-sky-700 hover:to-indigo-700"
                    disabled={selectedTrivia.length === 0}
                    onClick={() => void handleImportTrivia()}
                  >
                    Importer la sélection ({selectedTrivia.length})
                  </Button>
                </div>
              }
            >
              <ul className="space-y-3">
                {fetched.map((q, i) => (
                  <li key={i} className="rounded-[10px] border p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        className="mt-1"
                        checked={q.selected}
                        onCheckedChange={(c) =>
                          setFetched((prev) =>
                            prev.map((p, k) => (k === i ? { ...p, selected: c === true } : p)),
                          )
                        }
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap gap-2">
                          <StatusBadge tone="neutral">{DIFFICULTY_LABELS[q.difficulty]}</StatusBadge>
                          <StatusBadge tone="primary">{q.category}</StatusBadge>
                        </div>
                        {editingIdx === i ? (
                          <Input
                            value={q.prompt}
                            onChange={(e) =>
                              setFetched((prev) =>
                                prev.map((p, k) => (k === i ? { ...p, prompt: e.target.value } : p)),
                              )
                            }
                          />
                        ) : (
                          <p className="font-medium">{q.prompt}</p>
                        )}
                        <p className="text-sm text-muted-foreground">
                          Réponse : <strong>{q.options[q.correct_index]}</strong> ·{" "}
                          {q.options.join(" | ")}
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingIdx(editingIdx === i ? null : i)}
                        >
                          {editingIdx === i ? "Terminer" : "Modifier / Traduire"}
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      ) : libraryQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement de la bibliothèque…
        </div>
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-muted-foreground">
            Aucune question partagée n’est encore publiée dans la bibliothèque. Utilisez l’onglet
            Open Trivia DB ou importez un fichier CSV/JSON.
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
