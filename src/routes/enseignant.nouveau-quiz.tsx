import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  PlusCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Panel, SelectField, Stepper, TextField } from "@/components/qa/kit";
import { getGroupTheme, TeacherHero } from "@/components/qa/teacher-fx";
import { listTeacherSubjects } from "@/lib/api/auth";
import { listTeacherClasses, listTeacherClassSubjectAssignments } from "@/lib/api/classes";
import {
  DjangoApiError,
  djangoTeacherApi,
  getSyncedDjangoQuizId,
  setSyncedDjangoQuizId,
  toWallClockIso,
  type DjangoAvailabilityResult,
  type DjangoGroup,
} from "@/lib/api/django-teacher";
import { getTeacherQuizDetail, publishQuiz, saveQuizDraft } from "@/lib/api/quizzes";
import { useAuth } from "@/lib/auth/auth-context";
import {
  ASSESSMENT_TYPE_DESCRIPTIONS,
  ASSESSMENT_TYPE_LABELS,
  SUBJECTS,
  toDatetimeLocalValue,
} from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";
import type { AssessmentType } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

type NouveauQuizSearch = { quizId?: string };

export const Route = createFileRoute("/enseignant/nouveau-quiz")({
  validateSearch: (search: Record<string, unknown>): NouveauQuizSearch => {
    const quizId = searchText(search["quizId"]);
    return quizId ? { quizId } : {};
  },
  head: () =>
    seo("Nouveau quiz", "Créez ou modifiez une révision, un devoir ou un test en trois étapes."),
  component: NouveauQuiz,
});

const steps = ["Détails", "Type et calendrier", "Notation"];

// Réglages verrouillés à l’étape Notation
const MAX_ATTEMPTS = 1;
const SHUFFLE_QUESTIONS = true;

const TYPES: { id: AssessmentType; icon: typeof BookOpen; active: string; iconBg: string }[] = [
  {
    id: "revision",
    icon: BookOpen,
    active: "border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/25",
    iconBg: "bg-gradient-to-br from-emerald-500 to-teal-500 text-white",
  },
  {
    id: "devoir",
    icon: ClipboardList,
    active: "border-indigo-500 bg-indigo-500/10 ring-2 ring-indigo-500/25",
    iconBg: "bg-gradient-to-br from-indigo-500 to-violet-500 text-white",
  },
  {
    id: "test",
    icon: Zap,
    active: "border-amber-500 bg-amber-500/12 ring-2 ring-amber-500/25",
    iconBg: "bg-gradient-to-br from-amber-500 to-orange-500 text-white",
  },
];

const nameKey = (name: string) => name.toLowerCase().replace(/\s+/g, "");

type GroupOption = {
  key: string;
  name: string;
  count: number;
  djangoId?: number | undefined;
  classId: string;
};

function localToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function NouveauQuiz() {
  const { quizId } = Route.useSearch();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [gradeLevel, setGradeLevel] = useState<string>("1CP");
  const [groupKeys, setGroupKeys] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [assessmentType, setAssessmentType] = useState<AssessmentType>("devoir");
  const [devoirStart, setDevoirStart] = useState("");
  const [devoirDeadline, setDevoirDeadline] = useState("");
  const [devoirDuration, setDevoirDuration] = useState("20");
  const [testStart, setTestStart] = useState("");
  const [testDuration, setTestDuration] = useState("25");
  const [djangoGroups, setDjangoGroups] = useState<DjangoGroup[]>([]);
  const [availability, setAvailability] = useState<DjangoAvailabilityResult[]>([]);
  const [checking, setChecking] = useState(false);
  const [points, setPoints] = useState("2");
  const [passingScore, setPassingScore] = useState("50");
  const [showCorrection, setShowCorrection] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(!quizId);

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const teacherSubjectsQuery = useQuery({
    queryKey: ["teacher", "subjects", profile?.id],
    queryFn: () => listTeacherSubjects(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const teacherClassSubjectsQuery = useQuery({
    queryKey: ["teacher", "class-subjects", profile?.id],
    queryFn: () => listTeacherClassSubjectAssignments(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const approvedSubjects = useMemo(() => {
    const fromTable = (teacherSubjectsQuery.data ?? [])
      .filter((s) => s.status === "approved")
      .map((s) => s.subject);
    if (fromTable.length > 0) return fromTable;
    return profile?.subject ? [profile.subject] : [...SUBJECTS];
  }, [teacherSubjectsQuery.data, profile?.subject]);

  const selectableSubjects = useMemo(
    () => (assessmentType === "revision" ? [...SUBJECTS] : approvedSubjects),
    [assessmentType, approvedSubjects],
  );

  useEffect(() => {
    if (
      assessmentType !== "revision" &&
      selectableSubjects.length > 0 &&
      !selectableSubjects.includes(subject)
    ) {
      setSubject(selectableSubjects[0]!);
    }
  }, [assessmentType, selectableSubjects, subject]);

  const assignedClassIdsForSubject = useMemo(() => {
    const rows = teacherClassSubjectsQuery.data ?? [];
    if (rows.length === 0) return null;
    const norm = subject.trim().toLowerCase();
    return new Set(
      rows.filter((r) => r.subject.trim().toLowerCase() === norm).map((r) => r.class_id),
    );
  }, [teacherClassSubjectsQuery.data, subject]);

  const existingQuery = useQuery({
    queryKey: ["teacher", "quiz", quizId],
    queryFn: () => getTeacherQuizDetail(quizId!),
    enabled: Boolean(quizId),
  });

  useEffect(() => {
    djangoTeacherApi
      .listGroups()
      .then((res) => setDjangoGroups(res.groups))
      .catch(() => undefined); // Django optionnel
  }, []);

  const groupOptions = useMemo<GroupOption[]>(
    () =>
      (classesQuery.data ?? [])
        .filter(
          (c) =>
            assessmentType === "revision" ||
            !assignedClassIdsForSubject ||
            assignedClassIdsForSubject.has(c.id),
        )
        .map((c) => ({
          key: c.id,
          name: c.name,
          count: c.members.length,
          classId: c.id,
          djangoId: djangoGroups.find((g) => nameKey(g.name) === nameKey(c.name))?.id,
        })),
    [djangoGroups, classesQuery.data, assessmentType, assignedClassIdsForSubject],
  );

  const selected = groupOptions.filter((g) => groupKeys.includes(g.key));
  const classIds = selected.map((g) => g.classId);
  const withoutTimetable = selected.filter((g) => !g.djangoId);
  const djangoIds = selected.flatMap((g) => (g.djangoId ? [g.djangoId] : []));
  const djangoIdsKey = djangoIds.join(",");

  const syncedId = (groupId: number) =>
    quizId ? getSyncedDjangoQuizId(`${quizId}:${groupId}`) || undefined : undefined;

  const checkGroup = (groupId: number) => {
    const [date = "", time = ""] = testStart.split("T");
    const hasPerGroup = djangoGroups.some((g) => syncedId(g.id));
    const exclude =
      syncedId(groupId) ?? (quizId && !hasPerGroup ? getSyncedDjangoQuizId(quizId) : undefined);
    return djangoTeacherApi.checkAvailability({
      group_id: groupId,
      date,
      start_time: time.slice(0, 5),
      duration_minutes: Math.max(5, Number(testDuration) || 25),
      ...(exclude ? { exclude_quiz_id: exclude } : {}),
    });
  };

  useEffect(() => {
    setAvailability([]);
    if (assessmentType !== "test" || !testStart || !djangoIdsKey) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(() => {
      Promise.all(djangoIdsKey.split(",").map((id) => checkGroup(Number(id))))
        .then((res) => {
          if (!cancelled) setAvailability(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [assessmentType, testStart, testDuration, djangoIdsKey, quizId]);

  useEffect(() => {
    if (!quizId || !existingQuery.data || !classesQuery.data || hydrated) return;
    const { quiz, student_ids, class_ids } = existingQuery.data;
    setTitle(quiz.title);
    setSubject(quiz.subject);
    setGradeLevel(quiz.grade_level);
    setGroupKeys(class_ids);
    setStudentIds(student_ids);
    setAssessmentType(quiz.assessment_type);
    setDevoirStart(toDatetimeLocalValue(quiz.available_from));
    setDevoirDeadline(toDatetimeLocalValue(quiz.deadline_at));
    setDevoirDuration(
      quiz.duration_seconds ? String(Math.round(quiz.duration_seconds / 60)) : "20",
    );
    setTestStart(toDatetimeLocalValue(quiz.scheduled_start_at));
    setPoints(String(quiz.points_per_question_default));
    setPassingScore(String(quiz.passing_score_percent));
    setShowCorrection(quiz.show_correction);
    setHydrated(true);
  }, [quizId, existingQuery.data, classesQuery.data, hydrated]);

  const fail = (message: string, at?: number) => {
    setError(message);
    if (at !== undefined) setStep(at);
    return false;
  };

  const validate = (): boolean => {
    setError(null);
    if (!title.trim()) return fail("Renseignez un titre pour ce quiz.", 0);
    if (assessmentType === "revision") return true;
    if (selected.length === 0) return fail("Choisissez au moins un groupe.", 0);

    if (assessmentType === "devoir") {
      const start = localToIso(devoirStart);
      const end = localToIso(devoirDeadline);
      if (!start || !end) return fail("Renseignez le début et la date limite du devoir.", 1);
      if (start >= end) return fail("Le début doit précéder la date limite.", 1);
      if (!(Number(devoirDuration) > 0)) return fail("La durée doit être positive.", 1);
      return true;
    }

    if (!localToIso(testStart)) return fail("Renseignez la date et l’heure du test.", 1);
    if (checking) return fail("Vérification de la disponibilité en cours, réessayez.");
    const occupied = availability.filter((a) => !a.available);
    if (occupied.length > 0) {
      return fail(`Groupe occupé : ${occupied.map((a) => a.group.name).join(", ")}.`, 1);
    }
    return true;
  };

  const syncLiveTests = async (teacherId: string) => {
    const synced: { groupId: number; id: number }[] = [];
    if (assessmentType !== "test" || !testStart || djangoIds.length === 0) return synced;
    try {
      const results = await Promise.all(djangoIds.map(checkGroup));
      const occupied = results.filter((a) => !a.available);
      if (occupied.length > 0) {
        setAvailability(results);
        setStep(1);
        throw new Error(`Groupe occupé : ${occupied.map((a) => a.group.name).join(", ")}.`);
      }
      const hasPerGroup = djangoGroups.some((g) => syncedId(g.id));
      const legacy = quizId && !hasPerGroup ? getSyncedDjangoQuizId(quizId) : undefined;

      for (const [index, groupId] of djangoIds.entries()) {
        const payload = {
          teacher_id: teacherId,
          title: title.trim(),
          description: "",
          subject,
          grade_level: gradeLevel,
          group_id: groupId,
          assessment_type: "test" as const,
          status: "draft" as const,
          scheduled_start_at: toWallClockIso(testStart),
          duration_minutes: Math.max(5, Number(testDuration) || 25),
          points_per_question_default: Number(points) || 2,
          passing_score_percent: Number(passingScore) || 50,
          max_attempts: MAX_ATTEMPTS,
          show_correction: showCorrection,
          shuffle_questions: SHUFFLE_QUESTIONS,
        };
        const existing = syncedId(groupId) ?? (index === 0 ? legacy : undefined);
        const res = existing
          ? await djangoTeacherApi.updateQuiz(existing, payload)
          : await djangoTeacherApi.createQuiz(payload);
        synced.push({ groupId, id: res.quiz.id });
      }

      for (const g of djangoGroups) {
        const old = syncedId(g.id);
        if (old && !djangoIds.includes(g.id)) {
          await djangoTeacherApi.deleteQuiz(old);
          setSyncedDjangoQuizId(`${quizId}:${g.id}`, 0);
        }
      }
    } catch (err) {
      // Django hors ligne (statut 0) : la sauvegarde Supabase continue
      if (!(err instanceof DjangoApiError && err.status === 0)) throw err;
    }
    return synced;
  };

  const saveMutation = useMutation({
    mutationFn: async (mode: "draft" | "publish") => {
      if (!profile) throw new Error("Session enseignant introuvable.");
      const synced = await syncLiveTests(profile.id);
      const isTest = assessmentType === "test";
      const isDevoir = assessmentType === "devoir";

      const saved = await saveQuizDraft({
        quizId,
        teacherId: profile.id,
        title,
        description: "",
        subject,
        gradeLevel,
        assessmentType,
        pointsPerQuestionDefault: Number(points) || 2,
        passingScorePercent: Number(passingScore) || 50,
        maxAttempts: MAX_ATTEMPTS,
        showCorrection,
        shuffleQuestions: SHUFFLE_QUESTIONS,
        availableFrom: isDevoir ? localToIso(devoirStart) : null,
        deadlineAt: isDevoir ? localToIso(devoirDeadline) : null,
        durationSeconds: isDevoir ? Math.max(60, Math.round(Number(devoirDuration) * 60)) : null,
        scheduledStartAt: isTest ? localToIso(testStart) : null,
        studentIds: assessmentType === "revision" ? [] : studentIds,
        classIds: assessmentType === "revision" ? [] : classIds,
      });

      for (const s of synced) setSyncedDjangoQuizId(`${saved.id}:${s.groupId}`, s.id);

      if (mode === "publish") {
        await publishQuiz(saved.id);
        await Promise.all(
          synced.map((s) =>
            djangoTeacherApi.updateQuiz(s.id, { status: "published" }).catch(() => undefined),
          ),
        );
      }
      return { saved, mode };
    },
    onSuccess: ({ saved, mode }) => {
      void queryClient.invalidateQueries({ queryKey: ["teacher", "quizzes", profile?.id] });
      void queryClient.invalidateQueries({ queryKey: ["teacher", "quiz", saved.id] });
      void queryClient.invalidateQueries({ queryKey: ["django", "timetable"] });
      if (mode === "publish") {
        toast.success("Quiz publié !");
        void navigate({ to: "/enseignant/quiz" });
      } else {
        toast.success("Brouillon enregistré. Ajoutez vos questions.");
        void navigate({ to: "/enseignant/editeur", search: { quizId: saved.id } });
      }
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  if (quizId && !hydrated) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Chargement du quiz…
      </div>
    );
  }

  const busy = availability.filter((a) => !a.available);

  const stepBlocker = (): string | null => {
    if (step === 0) {
      if (!title.trim()) return "Renseignez un titre pour continuer.";
      if (assessmentType !== "revision" && selected.length === 0) {
        return "Choisissez au moins un groupe pour continuer.";
      }
    }
    if (step === 1 && assessmentType === "devoir") {
      if (!devoirStart || !devoirDeadline) {
        return "Choisissez la date et l’heure de début et de fin.";
      }
      if (devoirStart >= devoirDeadline) return "Le début doit précéder la date limite.";
      if (!(Number(devoirDuration) > 0)) return "La durée doit être positive.";
    }
    if (step === 1 && assessmentType === "test") {
      if (!testStart) return "Choisissez la date et l’heure du test.";
      if (checking) return "Vérification de la disponibilité en cours…";
      if (busy.length > 0) return "Choisissez un horaire libre pour tous les groupes.";
    }
    return null;
  };
  const blocker = stepBlocker();

  return (
    <>
      <TeacherHero
        icon={PlusCircle}
        accent={
          assessmentType === "revision" ? "emerald" : assessmentType === "test" ? "amber" : "indigo"
        }
        eyebrow={`Étape ${step + 1} sur 3 · ${steps[step]}`}
        title={quizId ? "Modifier le quiz" : "Nouveau quiz"}
        subtitle="Choisissez les groupes, le type d’évaluation puis la notation."
      />
      <Panel className="qa-pop-in mx-auto max-w-[860px] rounded-[18px] shadow-md">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <div className="qa-fade-up grid gap-5">
            <TextField
              id="titre"
              label="Titre du quiz"
              required
              placeholder="Ex. : Les fractions et les décimaux"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <SelectField
              id="matiere"
              label="Matière"
              value={subject}
              onValueChange={(nextSubject) => {
                setSubject(nextSubject);
                setGroupKeys([]);
              }}
              options={selectableSubjects}
            />

            {assessmentType === "revision" ? (
              <p className="text-sm text-muted-foreground">
                La révision est publique : elle sera visible par tous les groupes.
              </p>
            ) : (
            <fieldset>
              <legend className="text-sm font-semibold">
                Groupes concernés ({selected.length})
              </legend>
              <p className="mb-3 text-xs text-muted-foreground">
                Choisissez un ou plusieurs de vos groupes.
              </p>
              {groupOptions.length > 1 ? (
                <button
                  type="button"
                  className="mb-3 text-sm font-semibold underline"
                  onClick={() => {
                    setError(null);
                    setGroupKeys(
                      selected.length === groupOptions.length ? [] : groupOptions.map((g) => g.key),
                    );
                  }}
                >
                  {selected.length === groupOptions.length
                    ? "Tout désélectionner"
                    : "Tout sélectionner"}
                </button>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-3">
                {groupOptions.map((g, idx) => {
                  const theme = getGroupTheme(idx);
                  const active = groupKeys.includes(g.key);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setError(null);
                        setGroupKeys((prev) =>
                          active ? prev.filter((k) => k !== g.key) : [...prev, g.key],
                        );
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-[14px] border p-3 text-left transition-all",
                        active ? theme.pillActive : theme.pillIdle,
                      )}
                    >
                      <span>
                        <span className="block font-bold">{g.name}</span>
                        <span className="block text-xs opacity-80">{g.count} élèves</span>
                      </span>
                      {active ? (
                        <Check className="size-5" />
                      ) : (
                        <span className={cn("size-2.5 rounded-full", theme.dot)} />
                      )}
                    </button>
                  );
                })}
              </div>
              {groupOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun groupe ne vous est encore attribué.</p>
              ) : null}
              {studentIds.length > 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  {studentIds.length} élève(s) ajouté(s) individuellement à ce quiz.{" "}
                  <button
                    type="button"
                    className="cursor-pointer underline"
                    onClick={() => setStudentIds([])}
                  >
                    Retirer
                  </button>
                </p>
              ) : null}
            </fieldset>
            )}
            {assessmentType === "test" && withoutTimetable.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Disponibilité non vérifiée (aucun emploi du temps) :{" "}
                {withoutTimetable.map((g) => g.name).join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="qa-fade-up space-y-5">
            <div
              role="radiogroup"
              aria-label="Type d’évaluation"
              className="grid gap-3 sm:grid-cols-3"
            >
              {TYPES.map(({ id, icon: Icon, active, iconBg }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={assessmentType === id}
                  onClick={() => {
                    setAssessmentType(id);
                    setError(null);
                  }}
                  className={cn(
                    "qa-lift cursor-pointer rounded-[14px] border p-4 text-left",
                    assessmentType === id ? active : "bg-card hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn(
                      "mb-3 flex size-10 items-center justify-center rounded-[11px]",
                      assessmentType === id ? iconBg : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="block font-bold">{ASSESSMENT_TYPE_LABELS[id]}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {ASSESSMENT_TYPE_DESCRIPTIONS[id]}
                  </span>
                </button>
              ))}
            </div>

            {assessmentType === "revision" ? (
              <p className="rounded-[12px] bg-primary-soft px-4 py-3 text-sm text-primary-text">
                Disponible pour tous les élèves une fois publiée, sans échéance ni minuteur.
              </p>
            ) : null}

            {assessmentType === "devoir" ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <TextField
                  id="devoir-debut"
                  label="Début"
                  required
                  type="datetime-local"
                  value={devoirStart}
                  onChange={(e) => setDevoirStart(e.target.value)}
                />
                <TextField
                  id="devoir-limite"
                  label="Date limite"
                  required
                  type="datetime-local"
                  value={devoirDeadline}
                  onChange={(e) => setDevoirDeadline(e.target.value)}
                />
                <TextField
                  id="devoir-duree"
                  label="Durée (minutes)"
                  type="number"
                  min={1}
                  value={devoirDuration}
                  onChange={(e) => setDevoirDuration(e.target.value)}
                />
              </div>
            ) : null}

            {assessmentType === "test" ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="test-debut"
                    label="Date et heure du test"
                    required
                    type="datetime-local"
                    value={testStart}
                    onChange={(e) => setTestStart(e.target.value)}
                  />
                  <TextField
                    id="test-duree"
                    label="Durée estimée (minutes)"
                    type="number"
                    min={5}
                    max={180}
                    value={testDuration}
                    onChange={(e) => setTestDuration(e.target.value)}
                  />
                </div>

                {djangoIds.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucun emploi du temps à vérifier pour les groupes choisis.
                  </p>
                ) : checking ? (
                  <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="size-4 animate-spin" /> Vérification de l’emploi du temps…
                  </p>
                ) : (
                  <ul role="status" className="space-y-2">
                    {availability.map((a) => (
                      <li
                        key={a.group.name}
                        className={cn(
                          "flex items-start gap-2.5 rounded-[12px] border p-3 text-sm",
                          a.available
                            ? "border-success bg-success-soft text-success-text"
                            : "border-danger bg-danger-soft text-danger-text",
                        )}
                      >
                        {a.available ? (
                          <CheckCircle2 className="size-5 shrink-0" />
                        ) : (
                          <AlertTriangle className="size-5 shrink-0" />
                        )}
                        <div>
                          <p className="font-semibold">
                            {a.group.name} : {a.available ? "disponible" : "occupé"}
                          </p>
                          {a.available
                            ? null
                            : a.conflicts.map((c, i) => (
                                <p key={i}>
                                  {c.title} ({c.start_time}–{c.end_time}) : {c.detail}
                                </p>
                              ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {busy[0] && busy[0].suggested_slots.length > 0 ? (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                      <CalendarCheck className="size-4" /> Horaires libres pour {busy[0].group.name}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {busy[0].suggested_slots.map((slot) => (
                        <Button
                          key={`${slot.date}-${slot.start_time}`}
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setTestStart(`${slot.date}T${slot.start_time}`)}
                        >
                          {slot.day_label} {slot.start_time}–{slot.end_time}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="qa-fade-up space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                id="points"
                label="Points par question (défaut)"
                type="number"
                min={1}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
              />
              <TextField
                id="seuil"
                label="Note de passage (%)"
                type="number"
                min={0}
                max={100}
                value={passingScore}
                onChange={(e) => setPassingScore(e.target.value)}
              />
              <TextField
                id="tentatives"
                label="Tentatives autorisées"
                type="number"
                disabled
                value={String(MAX_ATTEMPTS)}
              />
            </div>
            <div className="divide-y rounded-[12px] border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="correction">Afficher la correction après la remise</Label>
                <Switch
                  id="correction"
                  checked={showCorrection}
                  onCheckedChange={setShowCorrection}
                />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="melanger">Mélanger l’ordre des questions</Label>
                <Switch id="melanger" checked={SHUFFLE_QUESTIONS} disabled />
              </div>
            </div>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-5 rounded-[12px] bg-danger-soft px-3 py-2 text-sm text-danger-text"
          >
            {error}
          </p>
        ) : null}

        {step < 2 && blocker ? (
          <p role="status" className="mt-5 text-sm text-muted-foreground">
            {blocker}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap justify-between gap-3 border-t pt-5">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < 2 ? (
            <Button
              disabled={Boolean(blocker)}
              onClick={() => {
                setError(null);
                setStep((s) => s + 1);
              }}
            >
              Suivant
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={saveMutation.isPending}
                onClick={() => validate() && saveMutation.mutate("draft")}
              >
                {saveMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Enregistrer & ajouter les questions
              </Button>
              {quizId ? (
                <Button
                  disabled={saveMutation.isPending}
                  onClick={() => validate() && saveMutation.mutate("publish")}
                >
                  Publier
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
