import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, Minus, PencilLine, Plus, Rocket, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AssessmentTypeBadge, Panel, SelectField } from "@/components/qa/kit";
import { subjectStripeClass, TeacherHero } from "@/components/qa/teacher-fx";
import { listTeacherClasses } from "@/lib/api/classes";
import {
  createQuestionWithChoices,
  listTeacherQuestions,
  updateQuestionWithChoices,
} from "@/lib/api/questions";
import { djangoTeacherApi, getSyncedDjangoQuizId } from "@/lib/api/django-teacher";
import {
  attachQuestionToQuiz,
  getTeacherQuizDetail,
  listTeacherQuizzes,
  publishQuiz,
  removeQuestionFromQuiz,
  updateQuizQuestionPoints,
} from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import { DIFFICULTY_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";
import type { QuestionDifficulty } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

type EditeurSearch = { quizId?: string };

export const Route = createFileRoute("/enseignant/editeur")({
  validateSearch: (search: Record<string, unknown>): EditeurSearch => {
    const quizId = searchText(search["quizId"]);
    return quizId ? { quizId } : {};
  },
  head: () =>
    seo("Éditeur de questions", "Créez, modifiez et organisez les questions de vos quiz."),
  component: Editeur,
});

const diffOptions: { value: QuestionDifficulty; label: string }[] = [
  { value: "facile", label: "Facile" },
  { value: "moyen", label: "Moyen" },
  { value: "difficile", label: "Difficile" },
];

function Editeur() {
  const { quizId } = Route.useSearch();
  const { profile } = useAuth();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();

  const quizzesQuery = useQuery({
    queryKey: ["teacher", "quizzes", profile?.id],
    queryFn: () => listTeacherQuizzes(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const detailQuery = useQuery({
    queryKey: ["teacher", "quiz", quizId],
    queryFn: () => getTeacherQuizDetail(quizId!),
    enabled: Boolean(quizId),
  });

  const bankQuery = useQuery({
    queryKey: ["teacher", "questions", profile?.id],
    queryFn: () => listTeacherQuestions(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingQuizQuestionId, setEditingQuizQuestionId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [choices, setChoices] = useState<string[]>(["", "", "", ""]);
  const [correctIdx, setCorrectIdx] = useState(0);
  const [points, setPoints] = useState("2");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>("moyen");
  const [explanation, setExplanation] = useState("");

  useEffect(() => {
    const defaultPoints = detailQuery.data?.quiz.points_per_question_default;
    if (!editingId && typeof defaultPoints === "number" && defaultPoints > 0) {
      setPoints(String(defaultPoints));
    }
  }, [detailQuery.data?.quiz.points_per_question_default, editingId]);

  const resetForm = () => {
    setEditingId(null);
    setEditingQuizQuestionId(null);
    setPrompt("");
    setChoices(["", "", "", ""]);
    setCorrectIdx(0);
    setPoints(String(detailQuery.data?.quiz.points_per_question_default ?? 2));
    setDifficulty("moyen");
    setExplanation("");
  };

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["teacher", "quiz", quizId] });
    void queryClient.invalidateQueries({ queryKey: ["teacher", "questions", profile?.id] });
    void queryClient.invalidateQueries({ queryKey: ["teacher", "quizzes", profile?.id] });
  };

  const saveQuestionMutation = useMutation({
    mutationFn: async () => {
      if (!profile || !detailQuery.data) throw new Error("Sélectionnez d’abord un quiz.");
      const cleaned = choices
        .map((label, idx) => ({ label: label.trim(), is_correct: idx === correctIdx }))
        .filter((c) => c.label.length > 0);

      if (!prompt.trim()) throw new Error("Saisissez l’énoncé de la question.");
      if (cleaned.length < 2) throw new Error("Ajoutez au moins 2 réponses non vides.");
      if (!cleaned.some((c) => c.is_correct)) {
        throw new Error("Cochez une bonne réponse non vide.");
      }

      if (editingId) {
        const nextPoints = Math.max(1, Math.floor(Number(points) || 1));
        await updateQuestionWithChoices({
          questionId: editingId,
          prompt,
          subject: detailQuery.data.quiz.subject,
          difficulty,
          points: nextPoints,
          explanation: explanation || null,
          choices: cleaned,
        });
        if (editingQuizQuestionId) {
          await updateQuizQuestionPoints(editingQuizQuestionId, nextPoints);
        }
      } else {
        const created = await createQuestionWithChoices({
          teacherId: profile.id,
          prompt,
          subject: detailQuery.data.quiz.subject,
          difficulty,
          points: Number(points) || 1,
          explanation: explanation || null,
          choices: cleaned,
        });
        await attachQuestionToQuiz({
          quizId: detailQuery.data.quiz.id,
          questionId: created.id,
          position: detailQuery.data.questions.length,
          points: created.points,
        });
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Question mise à jour" : "Question ajoutée au quiz");
      resetForm();
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const attachMutation = useMutation({
    mutationFn: async (questionId: string) => {
      if (!detailQuery.data) return;
      const bankQ = (bankQuery.data ?? []).find((q) => q.id === questionId);
      await attachQuestionToQuiz({
        quizId: detailQuery.data.quiz.id,
        questionId,
        position: detailQuery.data.questions.length,
        points: bankQ?.points ?? detailQuery.data.quiz.points_per_question_default,
      });
    },
    onSuccess: () => {
      toast.success("Question ajoutée depuis la banque");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: removeQuestionFromQuiz,
    onSuccess: () => {
      toast.success("Question retirée du quiz");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const publishMutation = useMutation({
    mutationFn: async (id: string) => {
      const detail = detailQuery.data;
      if (
        detail &&
        detail.quiz.assessment_type !== "revision" &&
        detail.class_ids.length === 0 &&
        detail.student_ids.length === 0
      ) {
        throw new Error(
          "Aucun groupe enregistré. Ouvrez « Paramètres », choisissez un groupe et enregistrez.",
        );
      }
      await publishQuiz(id);

      if (detail?.quiz.assessment_type !== "test") return;
      const { groups } = await djangoTeacherApi.listGroups().catch(() => ({ groups: [] }));
      let djangoIds = groups.flatMap((g) => getSyncedDjangoQuizId(`${id}:${g.id}`) || []);
      if (djangoIds.length === 0) {
        const legacy = getSyncedDjangoQuizId(id);
        if (legacy) djangoIds = [legacy];
      }
      await Promise.all(
        djangoIds.map((djangoId) =>
          djangoTeacherApi.updateQuiz(djangoId, { status: "published" }).catch(() => undefined),
        ),
      );
    },
    onSuccess: () => {
      toast.success("Quiz publié !");
      invalidate();
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  if (!quizId) {
    const quizzes = quizzesQuery.data ?? [];
    return (
      <>
        <TeacherHero
          icon={PencilLine}
          accent="violet"
          eyebrow="Atelier de création"
          title="Éditeur de questions"
          subtitle="Sélectionnez un quiz ci-dessous pour ajouter, modifier ou réorganiser ses questions."
        />
        {quizzesQuery.isLoading ? (
          <div className="flex items-center gap-2 py-8 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Chargement des quiz…
          </div>
        ) : quizzes.length === 0 ? (
          <Panel>
            <p className="text-muted-foreground">Vous n’avez pas encore créé de quiz.</p>
            <Button asChild className="mt-4">
              <Link to="/enseignant/nouveau-quiz">Créer mon premier quiz</Link>
            </Button>
          </Panel>
        ) : (
          <div className="qa-stagger grid gap-4 sm:grid-cols-2">
            {quizzes.map((q) => (
              <Panel
                key={q.id}
                className={cn("qa-lift border-l-4 transition-colors", subjectStripeClass(q.subject))}
              >
                <div className="flex items-center justify-between gap-2">
                  <AssessmentTypeBadge type={q.assessment_type} />
                  <span className="rounded-full bg-card/85 px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground">
                    {q.question_count} question{q.question_count > 1 ? "s" : ""}
                  </span>
                </div>
                <h2 className="mt-3 text-base font-bold text-foreground">{q.title}</h2>
                <p className="text-sm text-muted-foreground">
                  {q.subject}
                </p>
                <Button
                  className="mt-4 w-full bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-700 hover:to-indigo-700"
                  onClick={() => void navigate({ to: ".", search: { quizId: q.id } })}
                >
                  Ouvrir l’éditeur
                </Button>
              </Panel>
            ))}
          </div>
        )}
      </>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement du quiz…
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <p role="alert" className="rounded-[9px] bg-danger-soft px-4 py-3 text-sm text-danger-text">
        {toFrenchErrorMessage(detailQuery.error)}
      </p>
    );
  }

  const { quiz, questions, class_ids } = detailQuery.data;
  const groupNames = (classesQuery.data ?? [])
    .filter((c) => class_ids.includes(c.id))
    .map((c) => c.name)
    .join(", ");
  const attachedIds = new Set(questions.map((q) => q.id));
  const reusableBank = (bankQuery.data ?? []).filter((q) => !attachedIds.has(q.id));

  const totalQuizPoints = questions.reduce((sum, q) => sum + Number(q.quiz_points || 0), 0);

  const currentPoints = Number(points) || 0;
  const pointOptions = [
    ...new Set(
      [
        1,
        2,
        3,
        5,
        quiz.points_per_question_default,
        ...questions.map((q) => q.quiz_points),
        currentPoints,
      ].map(Number),
    ),
  ]
    .filter((n) => n > 0)
    .sort((a, b) => a - b);

  return (
    <>
      <TeacherHero
        icon={PencilLine}
        accent="violet"
        eyebrow={quiz.subject}
        title={quiz.title}
        subtitle={`${questions.length} question${questions.length > 1 ? "s" : ""} · ${totalQuizPoints} point${totalQuizPoints > 1 ? "s" : ""} au total${groupNames ? ` · Groupes : ${groupNames}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AssessmentTypeBadge type={quiz.assessment_type} />
            <Button
              asChild
              size="sm"
              className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
            >
              <Link to="/enseignant/nouveau-quiz" search={{ quizId: quiz.id }}>
                <Settings className="size-4" /> Paramètres
              </Link>
            </Button>
            {quiz.status === "draft" ? (
              <Button
                size="sm"
                className="bg-white text-violet-700 shadow-sm hover:bg-white/92"
                disabled={publishMutation.isPending}
                onClick={() => publishMutation.mutate(quiz.id)}
              >
                <Rocket className="size-4" /> Publier
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Panel title={editingId ? "Modifier la question" : "Ajouter une nouvelle question"}>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="question">Énoncé de la question</Label>
                <Textarea
                  id="question"
                  rows={3}
                  className="rounded-[9px] bg-card text-[15px] shadow-none"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </div>

              <fieldset>
                <legend className="text-sm font-medium">Réponses</legend>
                <p className="text-sm text-muted-foreground">Cochez la bonne réponse.</p>
                <div className="mt-2 space-y-2">
                  {choices.map((opt, k) => (
                    <div
                      key={k}
                      className={cn(
                        "flex items-center gap-3 rounded-[11px] border px-3 py-2 transition-all",
                        correctIdx === k
                          ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/25"
                          : "bg-card hover:bg-muted/35",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                          correctIdx === k
                            ? "bg-emerald-500 text-white"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {String.fromCharCode(65 + k)}
                      </span>
                      <input
                        type="radio"
                        name="correcte"
                        className="size-4 shrink-0 accent-emerald-600"
                        aria-label={`Réponse ${k + 1} correcte`}
                        checked={correctIdx === k}
                        onChange={() => setCorrectIdx(k)}
                      />
                      <Input
                        aria-label={`Réponse ${k + 1}`}
                        placeholder={`Choix ${k + 1}`}
                        value={opt}
                        onChange={(e) =>
                          setChoices((prev) => prev.map((o, j) => (j === k ? e.target.value : o)))
                        }
                      />
                      {correctIdx === k ? (
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                      ) : null}
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-2 text-primary-text"
                  onClick={() => setChoices((prev) => [...prev, ""])}
                >
                  <Plus /> Ajouter une réponse
                </Button>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="points">Points</Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Retirer un point"
                      disabled={currentPoints <= 1}
                      onClick={() => setPoints(String(Math.max(1, currentPoints - 1)))}
                    >
                      <Minus />
                    </Button>
                    <Input
                      id="points"
                      type="number"
                      min={1}
                      className="text-center"
                      value={points}
                      onChange={(e) => setPoints(e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Ajouter un point"
                      onClick={() => setPoints(String(currentPoints + 1))}
                    >
                      <Plus />
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {pointOptions.map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={currentPoints === p}
                        onClick={() => setPoints(String(p))}
                        className={cn(
                          "cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
                          currentPoints === p
                            ? "border-violet-500 bg-violet-500 text-white"
                            : "bg-card text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {p} pt{p > 1 ? "s" : ""}
                      </button>
                    ))}
                  </div>
                </div>
                <SelectField
                  id="difficulte"
                  label="Difficulté"
                  value={DIFFICULTY_LABELS[difficulty]}
                  onValueChange={(label) => {
                    const found = diffOptions.find((d) => d.label === label);
                    if (found) setDifficulty(found.value);
                  }}
                  options={diffOptions.map((d) => d.label)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="explanation">Explication (affichée avec la correction)</Label>
                <Input
                  id="explanation"
                  placeholder="Optionnel"
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                {editingId ? (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    Annuler
                  </Button>
                ) : null}
                <Button
                  disabled={saveQuestionMutation.isPending}
                  onClick={() => saveQuestionMutation.mutate()}
                >
                  {saveQuestionMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                  {editingId ? "Mettre à jour" : "Ajouter au quiz"}
                </Button>
              </div>
            </div>
          </Panel>

          <Panel title="Depuis votre banque de questions">
            {reusableBank.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Aucune autre question disponible dans votre banque.
              </p>
            ) : (
              <ul className="divide-y">
                {reusableBank.slice(0, 8).map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{q.prompt}</p>
                      <p className="text-xs text-muted-foreground">
                        {q.subject} · {DIFFICULTY_LABELS[q.difficulty]} · {q.points} pt
                        {q.points > 1 ? "s" : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={attachMutation.isPending}
                      onClick={() => attachMutation.mutate(q.id)}
                    >
                      Ajouter
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title={`Questions du quiz (${questions.length})`} className="h-fit">
          {questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune question ajoutée pour le moment.</p>
          ) : (
            <ol className="space-y-2">
              {questions.map((q, idx) => (
                <li key={q.quiz_question_id} className="rounded-[9px] border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      className="min-w-0 flex-1 cursor-pointer text-left"
                      onClick={() => {
                        setEditingId(q.id);
                        setEditingQuizQuestionId(q.quiz_question_id);
                        setPrompt(q.prompt);
                        setChoices(q.choices.map((c) => c.label));
                        const cIdx = q.choices.findIndex((c) => c.is_correct);
                        setCorrectIdx(cIdx >= 0 ? cIdx : 0);
                        setPoints(String(q.quiz_points));
                        setDifficulty(q.difficulty);
                        setExplanation(q.explanation ?? "");
                      }}
                    >
                      <span className="block text-xs text-muted-foreground">
                        Q{idx + 1} · {q.quiz_points} pt{q.quiz_points > 1 ? "s" : ""}
                      </span>
                      <span className="block text-sm font-medium">{q.prompt}</span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Retirer du quiz"
                      onClick={() => removeMutation.mutate(q.quiz_question_id)}
                    >
                      <Trash2 className="size-3.5 text-danger-text" />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}
