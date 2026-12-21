import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, CheckCircle2, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, StatusBadge, Stepper } from "@/components/qa/kit";
import {
  djangoTeacherApi,
  type DjangoPdfDraft,
  type DjangoPdfDraftQuestion,
} from "@/lib/api/django-teacher";
import { SUBJECTS } from "@/lib/domain/assessment";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/pdf")({
  head: () =>
    seo(
      "Questions à partir d’un PDF",
      "Générez, relisez, modifiez, validez et importez des questions depuis un cours PDF (API Django + étude NotebookLM).",
    ),
  component: DepuisPdf,
});

const steps = ["Dépôt du PDF", "Relecture & validation", "Confirmation"];

function DepuisPdf() {
  const [step, setStep] = useState(0);
  const [fileObj, setFileObj] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [targetCount, setTargetCount] = useState(4);
  const [generating, setGenerating] = useState(false);

  const [draft, setDraft] = useState<DjangoPdfDraft | null>(null);
  const [questions, setQuestions] = useState<DjangoPdfDraftQuestion[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [importedCount, setImportedCount] = useState(0);

  const handleGenerate = async () => {
    if (!fileObj && !rawText.trim()) {
      toast.error("Sélectionnez un fichier PDF/TXT ou collez un extrait de cours.");
      return;
    }
    setGenerating(true);
    try {
      const formData = new FormData();
      if (fileObj) formData.append("file", fileObj);
      else {
        formData.append("raw_text", rawText.trim());
        formData.append("filename", "extrait-cours.txt");
      }
      formData.append("subject", subject);
      formData.append("target_count", String(targetCount));

      const res = await djangoTeacherApi.generatePdfDraft(formData);
      setDraft(res.draft);
      setQuestions(res.draft.questions);
      setStep(1);
      toast.success(
        `${res.draft.questions.length} question(s) générée(s) (${res.draft.analysis_engine})`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Génération impossible.");
    } finally {
      setGenerating(false);
    }
  };

  const saveQuestion = async (q: DjangoPdfDraftQuestion, nextValidated?: boolean) => {
    try {
      const res = await djangoTeacherApi.updatePdfDraftQuestion(q.id, {
        prompt: q.prompt,
        options: q.options,
        correct_index: q.correct_index,
        difficulty: q.difficulty,
        points: Number(q.points) || 2,
        explanation: q.explanation,
        validated: nextValidated !== undefined ? nextValidated : q.validated,
      });
      setQuestions((prev) => prev.map((x) => (x.id === q.id ? res.question : x)));
      if (editingId === q.id) setEditingId(null);
      if (nextValidated) toast.success("Question validée");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mise à jour impossible.");
    }
  };

  const validatedCount = questions.filter((q) => q.validated).length;

  const handleImport = async () => {
    if (!draft || validatedCount === 0) return;
    try {
      const res = await djangoTeacherApi.importPdfDraft(draft.id);
      setImportedCount(res.imported_count);
      setStep(2);
      toast.success(`${res.imported_count} question(s) importée(s) dans la banque`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import impossible.");
    }
  };

  return (
    <>
      <PageHeader
        title="Questions à partir d’un PDF"
        subtitle="Partez d’un cours PDF, relisez, modifiez, validez et importez les questions générées avant publication."
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div>
          <Stepper steps={steps} current={step} />

          {step === 0 ? (
            <div className="space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed bg-card px-6 py-10 text-center transition-colors hover:border-primary hover:bg-primary-soft/40">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-text">
                  <UploadCloud className="size-6" />
                </span>
                <span className="mt-1 font-semibold break-all">
                  {fileObj ? fileObj.name : "Déposez votre PDF ou TXT ici"}
                </span>
                <span className="text-sm text-muted-foreground">
                  Extraction côté serveur Django (<code>pypdf</code> / Gemini API)
                </span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setFileObj(f);
                  }}
                />
              </label>

              <Panel>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    id="pdf-subject"
                    label="Matière"
                    value={subject}
                    onValueChange={setSubject}
                    options={SUBJECTS}
                  />
                  <div className="space-y-1.5">
                    <Label htmlFor="pdf-count">Nombre de questions</Label>
                    <Input
                      id="pdf-count"
                      type="number"
                      min={1}
                      max={10}
                      value={targetCount}
                      onChange={(e) => setTargetCount(Number(e.target.value) || 4)}
                    />
                  </div>
                </div>
                <div className="mt-4 space-y-1.5">
                  <Label htmlFor="pdf-raw">Ou collez un extrait de cours</Label>
                  <Textarea
                    id="pdf-raw"
                    rows={4}
                    placeholder="Collez ici les définitions ou paragraphes clés…"
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                  />
                </div>
                <div className="mt-4 flex justify-end">
                  <Button
                    disabled={generating || (!fileObj && !rawText.trim())}
                    onClick={() => void handleGenerate()}
                  >
                    {generating ? "Génération en cours…" : "Générer les brouillons"}
                  </Button>
                </div>
              </Panel>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              {draft ? (
                <p className="text-sm text-muted-foreground">
                  Source : <strong>{draft.filename}</strong> · Moteur :{" "}
                  <code>{draft.analysis_engine}</code> · {validatedCount}/{questions.length}{" "}
                  validée(s)
                </p>
              ) : null}

              <ul className="space-y-4">
                {questions.map((q, idx) => (
                  <li key={q.id}>
                    <Panel>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone="neutral">Brouillon {idx + 1}</StatusBadge>
                          <StatusBadge tone={q.confidence === "Élevée" ? "success" : "warning"}>
                            Confiance : {q.confidence}
                          </StatusBadge>
                          {q.validated ? <StatusBadge tone="primary">Validée</StatusBadge> : null}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            await djangoTeacherApi.deletePdfDraftQuestion(q.id);
                            setQuestions((prev) => prev.filter((x) => x.id !== q.id));
                            toast.success("Brouillon écarté");
                          }}
                        >
                          <Trash2 className="size-4 text-danger-text" />
                        </Button>
                      </div>

                      {editingId === q.id ? (
                        <div className="mt-3 space-y-2.5">
                          <Textarea
                            rows={2}
                            value={q.prompt}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((p) => (p.id === q.id ? { ...p, prompt: e.target.value } : p)),
                              )
                            }
                          />
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`pdf-c-${q.id}`}
                                  className="size-4 accent-primary"
                                  checked={q.correct_index === oi}
                                  onChange={() =>
                                    setQuestions((prev) =>
                                      prev.map((p) =>
                                        p.id === q.id ? { ...p, correct_index: oi } : p,
                                      ),
                                    )
                                  }
                                />
                                <Input
                                  value={opt}
                                  onChange={(e) =>
                                    setQuestions((prev) =>
                                      prev.map((p) =>
                                        p.id === q.id
                                          ? {
                                              ...p,
                                              options: p.options.map((o, j) =>
                                                j === oi ? e.target.value : o,
                                              ),
                                            }
                                          : p,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-3 font-medium">{q.prompt}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Bonne réponse : <strong>{q.options[q.correct_index]}</strong> · Choix :{" "}
                            {q.options.join(" | ")}
                          </p>
                        </>
                      )}

                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (editingId === q.id) void saveQuestion(q);
                            else setEditingId(q.id);
                          }}
                        >
                          {editingId === q.id ? "Enregistrer" : "Modifier"}
                        </Button>
                        <Button
                          size="sm"
                          variant={q.validated ? "outline" : "default"}
                          onClick={() => void saveQuestion(q, !q.validated)}
                        >
                          {q.validated ? "Annuler validation" : "Valider"}
                        </Button>
                      </div>
                    </Panel>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={() => setStep(0)}>
                  Nouveau PDF
                </Button>
                <Button disabled={validatedCount === 0} onClick={() => void handleImport()}>
                  Importer {validatedCount} question(s) validée(s)
                </Button>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <Panel className="text-center">
              <CheckCircle2 className="mx-auto size-10 text-success" />
              <h2 className="mt-3 text-lg font-semibold">
                {importedCount} question(s) importée(s) dans la base de données !
              </h2>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <Link to="/enseignant/banque">Voir la banque</Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep(0);
                    setFileObj(null);
                    setRawText("");
                    setDraft(null);
                    setQuestions([]);
                  }}
                >
                  Déposer un autre PDF
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>

        <Panel title="Étude NotebookLM" className="h-fit">
          <div className="space-y-3 text-sm text-muted-foreground">
            <p className="flex items-start gap-2 text-foreground">
              <BookOpen className="mt-0.5 size-4 shrink-0 text-primary-text" />
              <strong>Faisabilité d’utilisation de NotebookLM</strong>
            </p>
            <ul className="list-disc space-y-1.5 pl-4">
              <li>
                <strong>API NotebookLM grand public :</strong> absente pour générer des QCM via
                REST.
              </li>
              <li>
                <strong>Gemini Notebook Enterprise (`v1alpha`) :</strong> orientée gestion de
                sources PDF, sans endpoint QCM direct.
              </li>
              <li>
                <strong>Solution recommandée :</strong> <strong>Gemini API</strong> côté serveur
                Django (<code>GEMINI_API_KEY</code>) avec fallback local <code>pypdf</code>.
              </li>
            </ul>
            <p className="rounded-[9px] bg-muted/60 p-2.5 text-xs">
              Détails complets dans <code>docs/NOTEBOOKLM_STUDY.md</code>. Relecture et validation
              humaine obligatoires avant import.
            </p>
          </div>
        </Panel>
      </div>
    </>
  );
}
