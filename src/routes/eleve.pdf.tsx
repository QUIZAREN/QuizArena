import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Play,
  RotateCcw,
  ScanText,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { AnswerCorrectionCard } from "@/components/qa/attempt-answer-review";
import {
  PageHeader,
  Panel,
  ProgressBar,
  Ring,
  scoreTone,
  StatusBadge,
  TextField,
} from "@/components/qa/kit";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  djangoStudentApi,
  type PdfDifficulty,
  type PdfQuestionStyle,
  type StudentPdfAttemptState,
  type StudentPdfQuizPreview,
} from "@/lib/api/django-student";
import { useAuth } from "@/lib/auth/auth-context";
import { percentToOutOfTwenty } from "@/lib/domain/assessment";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/eleve/pdf")({
  head: () =>
    seo(
      "Study from PDF",
      "Upload a course PDF to generate a personal practice quiz with Google Gemini.",
    ),
  component: ReviserPdf,
});

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const LETTERS = ["A", "B", "C", "D", "E", "F"];

type PdfViewMode = "upload" | "preview" | "quiz" | "confirm" | "results";

function ReviserPdf() {
  const { session } = useAuth();
  const { dict, locale, format, formatDate, formatError } = useI18n();
  const queryClient = useQueryClient();
  const accessToken = session?.access_token ?? "";

  const [mode, setMode] = useState<PdfViewMode>("upload");

  // Upload & configuration state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<PdfDifficulty>("moyen");
  const [questionStyle, setQuestionStyle] = useState<PdfQuestionStyle>("mixed");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  // Active preview / attempt state
  const [previewQuiz, setPreviewQuiz] = useState<StudentPdfQuizPreview | null>(null);
  const [attemptState, setAttemptState] = useState<StudentPdfAttemptState | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [savingQuestionId, setSavingQuestionId] = useState<string | null>(null);

  const libraryQuery = useQuery({
    queryKey: ["student", "pdf-quizzes", session?.user.id],
    queryFn: () => djangoStudentApi.listPdfQuizzes(accessToken),
    enabled: Boolean(accessToken),
  });

  const generateMutation = useMutation({
    mutationFn: (file: File) =>
      djangoStudentApi.generatePdfQuiz(accessToken, {
        file,
        title,
        subject,
        questionCount,
        difficulty,
        questionStyle,
        language: locale,
        onUploadProgress: (pct) => setUploadPercent(pct),
      }),
    onMutate: () => {
      setFormError(null);
      setUploadPercent(0);
    },
    onSuccess: ({ quiz }) => {
      setPreviewQuiz(quiz);
      setMode("preview");
      toast.success(format(dict.pdf.generatedToast, { count: quiz.question_count }));
      void queryClient.invalidateQueries({ queryKey: ["student", "pdf-quizzes"] });
    },
    onError: (err) => {
      setFormError(formatError(err));
    },
    onSettled: () => setUploadPercent(0),
  });

  const openPreviewMutation = useMutation({
    mutationFn: (quizId: string) => djangoStudentApi.getPdfQuiz(accessToken, quizId),
    onSuccess: ({ quiz }) => {
      setPreviewQuiz(quiz);
      setMode("preview");
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (quizId: string) => djangoStudentApi.deletePdfQuiz(accessToken, quizId),
    onSuccess: (_data, quizId) => {
      toast.success(dict.pdf.deletedToast);
      if (previewQuiz?.id === quizId) {
        setPreviewQuiz(null);
        setMode("upload");
      }
      void queryClient.invalidateQueries({ queryKey: ["student", "pdf-quizzes"] });
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const startAttemptMutation = useMutation({
    mutationFn: (quizId: string) => djangoStudentApi.startPdfAttempt(accessToken, quizId),
    onSuccess: (payload) => {
      setAttemptState(payload);
      setAnswers(payload.answers ?? {});
      setCurrentIdx(0);
      setMode(payload.status === "submitted" ? "results" : "quiz");
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const submitMutation = useMutation({
    mutationFn: (attemptId: string) => djangoStudentApi.submitPdfAttempt(accessToken, attemptId),
    onSuccess: (payload) => {
      setAttemptState(payload);
      setMode("results");
      void queryClient.invalidateQueries({ queryKey: ["student", "pdf-quizzes"] });
    },
    onError: (err) => toast.error(formatError(err)),
  });

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      setFormError(dict.pdf.invalidFileType);
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setFormError(dict.pdf.fileTooLarge);
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setFormError(dict.pdf.invalidFileType);
      return;
    }
    generateMutation.mutate(selectedFile);
  };

  const handleSelectAnswer = async (questionId: string, choiceId: string) => {
    if (!attemptState || attemptState.status !== "in_progress") return;
    setAnswers((prev) => ({ ...prev, [questionId]: choiceId }));
    setSavingQuestionId(questionId);
    try {
      await djangoStudentApi.savePdfAnswer(
        accessToken,
        attemptState.attempt.id,
        questionId,
        choiceId,
      );
    } catch (err) {
      toast.error(formatError(err));
    } finally {
      setSavingQuestionId(null);
    }
  };

  const difficultyLabel = (diff: PdfDifficulty) =>
    diff === "facile"
      ? dict.pdf.diffEasy
      : diff === "difficile"
        ? dict.pdf.diffHard
        : dict.pdf.diffMedium;

  const styleTypeLabel = (qType: string) =>
    qType === "true_false" ? dict.pdf.typeTrueFalse : dict.pdf.typeMcq;

  /* ------------------------------------------------------------------------ */
  /* Mode 2: Quiz Preview (never reveals correct answers)                     */
  /* ------------------------------------------------------------------------ */
  if (mode === "preview" && previewQuiz) {
    return (
      <>
        <PageHeader
          title={previewQuiz.title}
          subtitle={dict.pdf.previewSubtitle}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setPreviewQuiz(null);
                  setMode("upload");
                }}
              >
                <ArrowLeft className="size-4" strokeWidth={1.75} />
                {dict.pdf.newPdfBtn}
              </Button>
              <Button
                disabled={startAttemptMutation.isPending}
                onClick={() => startAttemptMutation.mutate(previewQuiz.id)}
              >
                {startAttemptMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Play className="size-4" strokeWidth={1.75} />
                )}
                {dict.pdf.startQuizBtn}
              </Button>
            </div>
          }
        />

        <Panel className="mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="primary">{dict.pdf.previewTitle}</StatusBadge>
            <StatusBadge tone="neutral">{difficultyLabel(previewQuiz.difficulty)}</StatusBadge>
            <StatusBadge tone="neutral">
              {format(dict.pdf.pagesMeta, { count: previewQuiz.page_count })}
            </StatusBadge>
            <StatusBadge tone="neutral">
              {previewQuiz.question_count === 1
                ? dict.common.questionSingle
                : format(dict.common.questions, { count: previewQuiz.question_count })}
            </StatusBadge>
            {previewQuiz.subject ? (
              <StatusBadge tone="neutral">{previewQuiz.subject}</StatusBadge>
            ) : null}
            {previewQuiz.is_scanned ? (
              <StatusBadge tone="warning">
                <ScanText className="mr-1 size-3.5" strokeWidth={1.75} />
                {dict.pdf.scannedNote}
              </StatusBadge>
            ) : null}
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <FileText className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{previewQuiz.filename}</span>
            <span>·</span>
            <span>{previewQuiz.model_used}</span>
          </p>
        </Panel>

        <ol className="space-y-3">
          {previewQuiz.questions.map((q, i) => (
            <li
              key={q.id}
              className="rounded-[14px] border bg-card p-5 shadow-[0_2px_10px_-6px_rgba(32,51,84,0.1)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-primary-text">Q{i + 1}</span>
                  <StatusBadge tone="neutral">{styleTypeLabel(q.question_type)}</StatusBadge>
                  <StatusBadge tone="neutral">{difficultyLabel(q.difficulty)}</StatusBadge>
                  {q.source_reference ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-tint-2 px-2 py-0.5 font-medium text-muted-foreground">
                      <BookOpen className="size-3" strokeWidth={1.75} />
                      {q.source_reference}
                    </span>
                  ) : null}
                </div>
                <span className="font-medium text-muted-foreground">
                  {q.points === 1
                    ? dict.common.pointSingle
                    : format(dict.common.points, { count: q.points })}
                </span>
              </div>
              <p className="mt-2 font-medium text-foreground">{q.prompt}</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.choices.map((c, ci) => (
                  <li
                    key={c.id}
                    className="rounded-[9px] border bg-background px-3 py-2 text-sm text-muted-foreground"
                  >
                    <strong className="mr-1.5 text-foreground">{LETTERS[ci]}.</strong>
                    {c.label}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex justify-end">
          <Button
            size="lg"
            disabled={startAttemptMutation.isPending}
            onClick={() => startAttemptMutation.mutate(previewQuiz.id)}
          >
            {startAttemptMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Play className="size-4" strokeWidth={1.75} />
            )}
            {dict.pdf.startQuizBtn}
          </Button>
        </div>
      </>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Mode 3 & 4: Practice Quiz Runner & Confirmation                          */
  /* ------------------------------------------------------------------------ */
  if ((mode === "quiz" || mode === "confirm") && attemptState) {
    const questions = attemptState.questions;
    const activeQuestion = questions[currentIdx];
    const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
    const unansweredCount = questions.length - answeredCount;
    const progressPct =
      questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

    if (mode === "confirm") {
      return (
        <Panel className="mx-auto max-w-[560px] text-center">
          <h1 className="text-2xl font-bold tracking-tight">{dict.pdf.confirmTitle}</h1>
          <p className="mt-2 text-muted-foreground">
            {unansweredCount > 0
              ? format(dict.pdf.confirmUnanswered, { count: unansweredCount })
              : dict.pdf.confirmAllAnswered}
          </p>
          <p className="mt-3 text-sm font-medium text-primary-text">
            {format(dict.pdf.answeredCount, { answered: answeredCount, total: questions.length })}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button variant="outline" onClick={() => setMode("quiz")}>
              {dict.pdf.reviewAnswersBtn}
            </Button>
            <Button
              disabled={submitMutation.isPending}
              onClick={() => submitMutation.mutate(attemptState.attempt.id)}
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {dict.pdf.submittingBtn}
                </>
              ) : (
                dict.pdf.submitConfirmBtn
              )}
            </Button>
          </div>
        </Panel>
      );
    }

    if (!activeQuestion) return null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">{attemptState.quiz.title}</p>
            <h1 className="text-xl font-bold tracking-tight">
              {format(dict.pdf.questionCounter, {
                current: currentIdx + 1,
                total: questions.length,
              })}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge tone="primary">
              {format(dict.pdf.answeredCount, { answered: answeredCount, total: questions.length })}
            </StatusBadge>
            <Button variant="outline" size="sm" onClick={() => setMode("preview")}>
              {dict.common.cancel}
            </Button>
          </div>
        </div>

        <ProgressBar
          value={progressPct}
          tone="primary"
          label={format(dict.pdf.answeredCount, {
            answered: answeredCount,
            total: questions.length,
          })}
        />

        {/* Question map pills */}
        <div className="flex flex-wrap gap-2">
          {questions.map((q, i) => {
            const isAnswered = Boolean(answers[q.id]);
            const isCurrent = i === currentIdx;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => setCurrentIdx(i)}
                className={cn(
                  "flex size-9 cursor-pointer items-center justify-center rounded-full border text-sm font-semibold transition-colors",
                  isCurrent && "border-primary bg-primary text-primary-foreground",
                  !isCurrent && isAnswered && "border-primary/40 bg-primary-soft text-primary-text",
                  !isCurrent && !isAnswered && "bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </div>

        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="neutral">
                {styleTypeLabel(activeQuestion.question_type)}
              </StatusBadge>
              <StatusBadge tone="neutral">{difficultyLabel(activeQuestion.difficulty)}</StatusBadge>
              {activeQuestion.source_reference ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-tint-2 px-2 py-0.5 font-medium text-muted-foreground">
                  <BookOpen className="size-3" strokeWidth={1.75} />
                  {activeQuestion.source_reference}
                </span>
              ) : null}
            </div>
            <span className="text-muted-foreground">
              {savingQuestionId === activeQuestion.id
                ? dict.pdf.savingAnswer
                : activeQuestion.points === 1
                  ? dict.common.pointSingle
                  : format(dict.common.points, { count: activeQuestion.points })}
            </span>
          </div>

          <h2 className="mt-4 text-lg leading-snug font-semibold text-foreground">
            {activeQuestion.prompt}
          </h2>

          <div className="mt-5 space-y-2.5">
            {activeQuestion.choices.map((c, ci) => {
              const selected = answers[activeQuestion.id] === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void handleSelectAnswer(activeQuestion.id, c.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border px-4 py-3 text-left text-[15px] transition-colors",
                    selected
                      ? "border-primary bg-primary-soft text-primary-text"
                      : "bg-card text-foreground hover:border-primary/40 hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground",
                    )}
                  >
                    {LETTERS[ci]}
                  </span>
                  <span className="min-w-0 flex-1">{c.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button
              variant="outline"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="size-4" strokeWidth={1.75} />
              {dict.pdf.prevBtn}
            </Button>
            {currentIdx < questions.length - 1 ? (
              <Button onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}>
                {dict.pdf.nextBtn}
                <ArrowRight className="size-4" strokeWidth={1.75} />
              </Button>
            ) : (
              <Button onClick={() => setMode("confirm")}>
                <CheckCircle2 className="size-4" strokeWidth={1.75} />
                {dict.pdf.finishBtn}
              </Button>
            )}
          </div>
        </Panel>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Mode 5: Server-Graded Results & Detailed Correction                      */
  /* ------------------------------------------------------------------------ */
  if (mode === "results" && attemptState) {
    const score = attemptState.attempt.score_percent ?? 0;
    const tone = scoreTone(score);
    const outOfTwenty = percentToOutOfTwenty(score);
    const correctionItems = attemptState.correction?.items ?? [];

    return (
      <div className="space-y-6">
        <PageHeader
          title={dict.pdf.resultsTitle}
          subtitle={attemptState.quiz.title}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setAttemptState(null);
                  setMode("upload");
                }}
              >
                <ArrowLeft className="size-4" strokeWidth={1.75} />
                {dict.pdf.newPdfBtn}
              </Button>
              <Button
                disabled={startAttemptMutation.isPending}
                onClick={() => startAttemptMutation.mutate(attemptState.quiz.id)}
              >
                <RotateCcw className="size-4" strokeWidth={1.75} />
                {dict.pdf.retakeBtn}
              </Button>
            </div>
          }
        />

        <Panel>
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
            <Ring value={score} label={dict.pdf.scoreLabel} />
            <div className="flex-1 text-center sm:text-left">
              <p className="text-2xl font-bold tracking-tight tabular-nums">
                {attemptState.attempt.earned_points ?? 0} / {attemptState.attempt.total_points ?? 0}{" "}
                pts ({outOfTwenty} / 20)
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                <StatusBadge tone="success">
                  {format(dict.pdf.correctCount, {
                    count: attemptState.attempt.correct_count ?? 0,
                  })}
                </StatusBadge>
                <StatusBadge tone="danger">
                  {format(dict.pdf.incorrectCount, {
                    count: attemptState.attempt.incorrect_count ?? 0,
                  })}
                </StatusBadge>
                <StatusBadge tone="neutral">
                  {format(dict.pdf.unansweredCount, {
                    count: attemptState.attempt.unanswered_count ?? 0,
                  })}
                </StatusBadge>
              </div>
              <div className="mt-4 max-w-md">
                <ProgressBar value={score} tone={tone} label={dict.pdf.scoreLabel} />
              </div>
            </div>
          </div>
        </Panel>

        <h2 className="text-lg font-bold tracking-tight">{dict.pdf.correctionTitle}</h2>
        <div className="space-y-4">
          {correctionItems.map((item, idx) => (
            <div key={item.question_id} className="space-y-2">
              {item.source_reference ? (
                <p className="inline-flex items-center gap-1.5 rounded-full bg-surface-tint-2 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  <BookOpen className="size-3" strokeWidth={1.75} />
                  {item.source_reference}
                </p>
              ) : null}
              <AnswerCorrectionCard item={item} index={idx} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Mode 1: Upload PDF, Configure Generation & Personal Library              */
  /* ------------------------------------------------------------------------ */
  const savedQuizzes = libraryQuery.data?.quizzes ?? [];

  return (
    <div className="space-y-8">
      <PageHeader title={dict.pdf.title} subtitle={dict.pdf.subtitle} />

      <form onSubmit={handleGenerate} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFileSelected(e.dataTransfer.files[0]);
            }}
            className={cn(
              "flex min-h-[240px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[16px] border-2 border-dashed bg-card px-6 py-12 text-center transition-colors hover:border-primary hover:bg-primary-soft/40",
              dragOver && "border-primary bg-primary-soft/40",
            )}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-text">
              <UploadCloud className="size-6" strokeWidth={1.75} />
            </span>
            <span className="mt-1 font-semibold break-all">
              {selectedFile ? selectedFile.name : dict.pdf.dropTitle}
            </span>
            <span className="text-sm text-muted-foreground">
              {selectedFile
                ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · ${dict.pdf.changeFile}`
                : dict.pdf.dropHint}
            </span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
          </label>

          {generateMutation.isPending ? (
            <Panel>
              <div className="flex items-center gap-3">
                <Loader2 className="size-5 shrink-0 animate-spin text-primary-text" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {uploadPercent < 100
                      ? format(dict.pdf.uploadingStatus, { percent: uploadPercent })
                      : dict.pdf.analyzingStatus}
                  </p>
                  <div className="mt-2">
                    <ProgressBar
                      value={uploadPercent < 100 ? uploadPercent : 100}
                      tone="primary"
                      label={dict.pdf.analyzingStatus}
                    />
                  </div>
                </div>
              </div>
            </Panel>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[12px] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
              <span>{formError}</span>
            </div>
          ) : null}

          <p className="flex items-start gap-2 rounded-[12px] border bg-surface-tint-2/60 px-4 py-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary-text" strokeWidth={1.75} />
            <span>{dict.pdf.personalNotice}</span>
          </p>
        </div>

        <Panel title={dict.pdf.settingsTitle} className="h-fit space-y-4">
          <TextField
            id="pdf-title"
            label={dict.pdf.quizTitleLabel}
            placeholder={dict.pdf.quizTitlePlaceholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <TextField
            id="pdf-subject"
            label={dict.pdf.subjectLabel}
            placeholder={dict.pdf.subjectPlaceholder}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />

          <div className="space-y-1.5">
            <Label htmlFor="pdf-count">{dict.pdf.questionCountLabel}</Label>
            <Select
              value={String(questionCount)}
              onValueChange={(val) => setQuestionCount(Number(val))}
            >
              <SelectTrigger id="pdf-count" className="h-10 w-full rounded-[9px] bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[3, 5, 8, 10, 12, 15].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {format(dict.common.questions, { count: n })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pdf-difficulty">{dict.pdf.difficultyLabel}</Label>
            <Select value={difficulty} onValueChange={(val) => setDifficulty(val as PdfDifficulty)}>
              <SelectTrigger id="pdf-difficulty" className="h-10 w-full rounded-[9px] bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="facile">{dict.pdf.diffEasy}</SelectItem>
                <SelectItem value="moyen">{dict.pdf.diffMedium}</SelectItem>
                <SelectItem value="difficile">{dict.pdf.diffHard}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pdf-style">{dict.pdf.styleLabel}</Label>
            <Select
              value={questionStyle}
              onValueChange={(val) => setQuestionStyle(val as PdfQuestionStyle)}
            >
              <SelectTrigger id="pdf-style" className="h-10 w-full rounded-[9px] bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mixed">{dict.pdf.styleMixed}</SelectItem>
                <SelectItem value="mcq">{dict.pdf.styleMcq}</SelectItem>
                <SelectItem value="true_false">{dict.pdf.styleTrueFalse}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={!selectedFile || generateMutation.isPending}
          >
            {generateMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" strokeWidth={1.75} />
            )}
            {dict.pdf.generateBtn}
          </Button>

          <Button asChild variant="outline" className="w-full">
            <Link to="/eleve/quiz">{dict.pdf.viewRevisions}</Link>
          </Button>
        </Panel>
      </form>

      {/* Personal generated PDF quiz library */}
      <section aria-labelledby="pdf-library-heading" className="space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-[10px] bg-surface-tint-2 text-primary-text">
            <FileText className="size-4" strokeWidth={1.75} />
          </span>
          <h2 id="pdf-library-heading" className="text-xl font-bold tracking-tight">
            {dict.pdf.libraryTitle}
          </h2>
          {savedQuizzes.length > 0 ? (
            <span className="rounded-full bg-surface-tint-2 px-2.5 py-0.5 text-xs font-semibold text-primary-text tabular-nums">
              {savedQuizzes.length}
            </span>
          ) : null}
        </div>

        {libraryQuery.isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {dict.pdf.libraryLoading}
          </div>
        ) : savedQuizzes.length === 0 ? (
          <div className="rounded-[14px] border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
            {dict.pdf.libraryEmpty}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedQuizzes.map((q) => {
              const lastScore =
                q.latest_attempt?.status === "submitted" ? q.latest_attempt.score_percent : null;
              return (
                <article
                  key={q.id}
                  className="flex flex-col rounded-[16px] border bg-card p-5 shadow-[0_4px_16px_-10px_rgba(32,51,84,0.14)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge tone="neutral">{difficultyLabel(q.difficulty)}</StatusBadge>
                    {lastScore !== null ? (
                      <StatusBadge tone={scoreTone(lastScore)}>
                        {format(dict.pdf.lastScoreBadge, { score: lastScore })}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">{dict.pdf.notAttempted}</StatusBadge>
                    )}
                  </div>
                  <h3 className="mt-3 line-clamp-2 font-semibold text-foreground">{q.title}</h3>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {q.subject ? `${q.subject} · ` : ""}
                    {format(dict.common.questions, { count: q.question_count })} ·{" "}
                    {formatDate(q.created_at)}
                  </p>
                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => startAttemptMutation.mutate(q.id)}
                    >
                      <Play className="size-3.5" strokeWidth={1.75} />
                      {lastScore !== null ? dict.pdf.retakeBtn : dict.pdf.startQuizBtn}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={dict.pdf.previewBtn}
                      onClick={() => openPreviewMutation.mutate(q.id)}
                    >
                      <Eye className="size-3.5" strokeWidth={1.75} />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={dict.pdf.deleteBtn}
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(q.id)}
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.75} />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
