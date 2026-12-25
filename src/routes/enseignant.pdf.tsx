import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCheck, CheckCircle2, FileText, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Panel, SelectField, StatusBadge, Stepper } from "@/components/qa/kit";
import { TeacherHero } from "@/components/qa/teacher-fx";
import {
  djangoTeacherApi,
  type DjangoPdfDraft,
  type DjangoPdfDraftQuestion,
} from "@/lib/api/django-teacher";
import { importQuestionsBatch } from "@/lib/api/questions";
import { useAuth } from "@/lib/auth/auth-context";
import { SUBJECTS } from "@/lib/domain/assessment";
import { parseQuestionsJson } from "@/lib/domain/import-parser";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/pdf")({
  head: () => seo("Quiz à partir d’un PDF", "Importez un cours, choisissez la difficulté."),
  component: DepuisPdf,
});

const steps = ["Fichier", "Relecture", "Confirmation"];
const DIFFICULTIES = ["Facile", "Moyen", "Difficile"];
const QUESTION_COUNT = 5;

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

function DepuisPdf() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [difficulty, setDifficulty] = useState<string>(DIFFICULTIES[0]!);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<DjangoPdfDraft | null>(null);
  const [questions, setQuestions] = useState<DjangoPdfDraftQuestion[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [importedCount, setImportedCount] = useState(0);

  const validatedCount = questions.filter((q) => q.validated).length;

  const patch = (id: number, changes: Partial<DjangoPdfDraftQuestion>) =>
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...changes } : q)));

  const generate = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("subject", subject);
      formData.append("difficulty", difficulty);
      formData.append("target_count", String(QUESTION_COUNT));

      const res = await djangoTeacherApi.generatePdfDraft(formData);
      setDraft(res.draft);
      setQuestions(res.draft.questions);
      setEditingId(null);
      setStep(1);
    } catch (err) {
      toast.error(errorMessage(err, "Génération impossible."));
    } finally {
      setBusy(false);
    }
  };

  const save = async (q: DjangoPdfDraftQuestion, validated = q.validated) => {
    try {
      const res = await djangoTeacherApi.updatePdfDraftQuestion(q.id, {
        prompt: q.prompt,
        options: q.options,
        correct_index: q.correct_index,
        difficulty: q.difficulty,
        points: Number(q.points) || 2,
        explanation: q.explanation,
        validated,
      });
      patch(q.id, res.question);
      setEditingId((current) => (current === q.id ? null : current));
    } catch (err) {
      toast.error(errorMessage(err, "Mise à jour impossible."));
    }
  };

  const validateAll = async () => {
    setBusy(true);
    for (const q of questions.filter((item) => !item.validated)) await save(q, true);
    setBusy(false);
  };

  const remove = async (id: number) => {
    try {
      await djangoTeacherApi.deletePdfDraftQuestion(id);
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setEditingId((current) => (current === id ? null : current));
    } catch (err) {
      toast.error(errorMessage(err, "Suppression impossible."));
    }
  };

  const importQuestions = async () => {
    setBusy(true);
    try {
      const rows = questions
        .filter((q) => q.validated)
        .map((q) => ({
          question: q.prompt,
          ...Object.fromEntries(q.options.map((o, i) => [`reponse_${i + 1}`, o])),
          bonne_reponse: q.correct_index + 1,
          matiere: subject,
          difficulte: q.difficulty || difficulty,
          points: Number(q.points) || 2,
          explication: q.explanation ?? "",
        }));
      const result = parseQuestionsJson(JSON.stringify(rows));
      if (result.errors.length > 0) {
        toast.error(result.errors[0]);
        return;
      }
      const count = await importQuestionsBatch(
        result.questions.map((q) => ({ ...q, source: "pdf" as const })),
      );
      setImportedCount(count);
      setStep(2);
      void queryClient.invalidateQueries({ queryKey: ["teacher", "questions", profile?.id] });
      toast.success(`${count} question(s) ajoutée(s) à la banque`);
    } catch (err) {
      toast.error(errorMessage(err, "Import impossible."));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setStep(0);
    setFile(null);
    setDraft(null);
    setQuestions([]);
    setEditingId(null);
  };

  return (
    <>
      <TeacherHero
        icon={FileText}
        accent="rose"
        eyebrow="PDF → QCM"
        title="Quiz à partir d’un PDF"
        subtitle="Importez votre cours, choisissez la difficulté, relisez puis ajoutez à la banque."
      />

      <Stepper steps={steps} current={step} />

      {step === 0 && (
        <Panel>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              id="pdf-subject"
              label="Matière"
              value={subject}
              onValueChange={setSubject}
              options={SUBJECTS}
            />
            <SelectField
              id="pdf-difficulty"
              label="Niveau de difficulté"
              value={difficulty}
              onValueChange={setDifficulty}
              options={DIFFICULTIES}
            />
          </div>

          <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-[18px] border-2 border-dashed border-rose-400/55 px-6 py-10 text-center hover:border-rose-500">
            <UploadCloud className="size-8 text-rose-500" />
            <span className="font-semibold break-all">
              {file ? file.name : "Choisissez un fichier PDF ou TXT"}
            </span>
            <input
              type="file"
              accept=".pdf,.txt,.md"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="mt-4 flex justify-end">
            <Button disabled={!file || busy} onClick={() => void generate()}>
              {busy ? "Génération en cours…" : "Générer le quiz"}
            </Button>
          </div>
        </Panel>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {validatedCount}/{questions.length} question(s) validée(s). Moteur : {draft?.analysis_engine}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || questions.every((q) => q.validated)}
              onClick={() => void validateAll()}
            >
              <CheckCheck className="size-4" /> Tout valider
            </Button>
          </div>

          {questions.map((q, index) => (
            <Panel key={q.id}>
              <div className="flex items-center justify-between gap-2">
                <StatusBadge tone={q.validated ? "success" : "neutral"}>
                  Question {index + 1}
                  {q.validated ? " validée" : ""}
                </StatusBadge>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Supprimer la question"
                  disabled={busy}
                  onClick={() => void remove(q.id)}
                >
                  <Trash2 className="size-4 text-danger-text" />
                </Button>
              </div>

              {editingId === q.id ? (
                <div className="mt-3 space-y-2">
                  <Textarea
                    value={q.prompt}
                    onChange={(e) => patch(q.id, { prompt: e.target.value })}
                  />
                  {q.options.map((option, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`correct-${q.id}`}
                        aria-label={`Bonne réponse : choix ${i + 1}`}
                        checked={q.correct_index === i}
                        onChange={() => patch(q.id, { correct_index: i })}
                      />
                      <Input
                        value={option}
                        onChange={(e) =>
                          patch(q.id, {
                            options: q.options.map((o, j) => (j === i ? e.target.value : o)),
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <p className="mt-3 font-medium">{q.prompt}</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {q.options.map((option, i) => (
                      <li
                        key={i}
                        className={
                          i === q.correct_index
                            ? "font-semibold text-emerald-600 dark:text-emerald-400"
                            : "text-muted-foreground"
                        }
                      >
                        {option}
                        {i === q.correct_index ? " ✓" : ""}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => (editingId === q.id ? void save(q) : setEditingId(q.id))}
                >
                  {editingId === q.id ? "Enregistrer" : "Modifier"}
                </Button>
                <Button
                  size="sm"
                  variant={q.validated ? "outline" : "default"}
                  disabled={busy}
                  onClick={() => void save(q, !q.validated)}
                >
                  {q.validated ? "Annuler la validation" : "Valider"}
                </Button>
              </div>
            </Panel>
          ))}

          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" disabled={busy} onClick={reset}>
              Nouveau fichier
            </Button>
            <Button
              disabled={busy || validatedCount === 0 || editingId !== null}
              onClick={() => void importQuestions()}
            >
              Ajouter {validatedCount} question(s) à la banque
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <Panel className="text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" />
          <h2 className="mt-3 text-lg font-semibold">
            {importedCount} question(s) ajoutée(s) à la banque
          </h2>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/enseignant/banque">Voir la banque</Link>
            </Button>
            <Button variant="outline" onClick={reset}>
              Générer un autre quiz
            </Button>
          </div>
        </Panel>
      )}
    </>
  );
}
