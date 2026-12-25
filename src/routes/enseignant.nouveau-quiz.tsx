import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AlertTriangle, CalendarCheck, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Panel, SelectField, Stepper, TextField } from "@/components/qa/kit";
import { listTeacherClasses, searchStudentsForTeacher } from "@/lib/api/classes";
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
  GRADE_LEVELS,
  SUBJECTS,
  TEST_COUNTDOWN_SECONDS,
  TEST_EARLY_OPEN_MINUTES,
  TEST_QUESTION_DURATION_SECONDS,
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
const assessmentTypes: AssessmentType[] = ["revision", "devoir", "test"];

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
  const [description, setDescription] = useState("");
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [gradeLevel, setGradeLevel] = useState<string>("5e");
  const [assessmentType, setAssessmentType] = useState<AssessmentType>("devoir");
  const [devoirStart, setDevoirStart] = useState("");
  const [devoirDeadline, setDevoirDeadline] = useState("");
  const [devoirDurationMinutes, setDevoirDurationMinutes] = useState("20");
  const [testStart, setTestStart] = useState("");
  const [djangoGroups, setDjangoGroups] = useState<DjangoGroup[]>([]);
  const [scheduleGroupId, setScheduleGroupId] = useState<string>("");
  const [scheduleDuration, setScheduleDuration] = useState("25");
  const [availability, setAvailability] = useState<DjangoAvailabilityResult | null>(null);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [pointsDefault, setPointsDefault] = useState("2");
  const [passingScore, setPassingScore] = useState("50");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [showCorrection, setShowCorrection] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(!quizId);

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const studentsQuery = useQuery({
    queryKey: ["teacher", "students", "all"],
    queryFn: () => searchStudentsForTeacher(""),
    enabled: Boolean(profile?.id),
  });

  const existingQuery = useQuery({
    queryKey: ["teacher", "quiz", quizId],
    queryFn: () => getTeacherQuizDetail(quizId!),
    enabled: Boolean(quizId),
  });

  useEffect(() => {
    djangoTeacherApi
      .listGroups()
      .then((res) => {
        setDjangoGroups(res.groups);
        if (res.groups[0]) setScheduleGroupId(String(res.groups[0].id));
      })
      .catch(() => {
        // Backend Django optionnel si non démarré
      });
  }, []);

  useEffect(() => {
    if (assessmentType !== "test" || !scheduleGroupId || !testStart) {
      setAvailability(null);
      return;
    }
    const [datePart, timePart] = testStart.split("T");
    if (!datePart || !timePart) return;
    let cancelled = false;
    setCheckingAvail(true);
    const timer = setTimeout(() => {
      const existingDjangoId = quizId ? getSyncedDjangoQuizId(quizId) : undefined;
      djangoTeacherApi
        .checkAvailability({
          group_id: Number(scheduleGroupId),
          date: datePart,
          start_time: timePart.slice(0, 5),
          duration_minutes: Math.max(5, Number(scheduleDuration) || 25),
          ...(existingDjangoId ? { exclude_quiz_id: existingDjangoId } : {}),
        })
        .then((res) => {
          if (!cancelled) setAvailability(res);
        })
        .catch(() => {
          if (!cancelled) setAvailability(null);
        })
        .finally(() => {
          if (!cancelled) setCheckingAvail(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [assessmentType, scheduleGroupId, testStart, scheduleDuration, quizId]);

  useEffect(() => {
    if (!quizId || !existingQuery.data || hydrated) return;
    const { quiz, student_ids, class_ids } = existingQuery.data;
    setTitle(quiz.title);
    setDescription(quiz.description);
    setSubject(quiz.subject);
    setGradeLevel(quiz.grade_level);
    setAssessmentType(quiz.assessment_type);
    setDevoirStart(toDatetimeLocalValue(quiz.available_from));
    setDevoirDeadline(toDatetimeLocalValue(quiz.deadline_at));
    setDevoirDurationMinutes(
      quiz.duration_seconds ? String(Math.round(quiz.duration_seconds / 60)) : "20",
    );
    setTestStart(toDatetimeLocalValue(quiz.scheduled_start_at));
    setSelectedStudentIds(student_ids);
    setSelectedClassIds(class_ids);
    setPointsDefault(String(quiz.points_per_question_default));
    setPassingScore(String(quiz.passing_score_percent));
    setMaxAttempts(String(quiz.max_attempts));
    setShowCorrection(quiz.show_correction);
    setShuffleQuestions(quiz.shuffle_questions);
    setHydrated(true);
  }, [quizId, existingQuery.data, hydrated]);

  const validateConfiguration = (strictForPublish: boolean): boolean => {
    setValidationError(null);
    if (!title.trim()) {
      setValidationError("Renseignez un titre pour ce quiz.");
      setStep(0);
      return false;
    }

    if (assessmentType === "revision") return true;

    if (assessmentType === "devoir") {
      const startIso = localToIso(devoirStart);
      const deadlineIso = localToIso(devoirDeadline);
      const duration = Number(devoirDurationMinutes);

      if (strictForPublish || devoirStart || devoirDeadline) {
        if (!startIso) {
          setValidationError("Renseignez la date et l’heure de début de disponibilité.");
          return false;
        }
        if (!deadlineIso) {
          setValidationError("Renseignez la date et l’heure de la date limite de remise.");
          return false;
        }
        if (new Date(startIso).getTime() >= new Date(deadlineIso).getTime()) {
          setValidationError("Le début de disponibilité doit précéder la date limite.");
          return false;
        }
      }
      if (!Number.isFinite(duration) || duration <= 0) {
        setValidationError("La durée personnelle doit être un nombre positif de minutes.");
        return false;
      }
      if (strictForPublish && selectedStudentIds.length === 0 && selectedClassIds.length === 0) {
        setValidationError("Sélectionnez au moins un élève ou une classe pour ce devoir.");
        return false;
      }
      return true;
    }

    // Test
    const scheduledIso = localToIso(testStart);
    if (strictForPublish && !scheduledIso) {
      setValidationError("Renseignez la date et l’heure prévues pour le test.");
      return false;
    }
    if (scheduleGroupId && testStart && availability && !availability.available) {
      setValidationError(
        `Le groupe ${availability.group.name} est occupé sur ce créneau (${availability.start_time}–${availability.end_time}). Choisissez un autre horaire libre.`,
      );
      return false;
    }
    if (strictForPublish && selectedStudentIds.length === 0 && selectedClassIds.length === 0) {
      setValidationError("Sélectionnez au moins un élève ou une classe pour ce test.");
      return false;
    }
    return true;
  };

  const saveMutation = useMutation({
    mutationFn: async (mode: "draft" | "publish") => {
      if (!profile) throw new Error("Session enseignant introuvable.");

      // For a live test assigned to a timetable group, sync it with the Django backend first
      // so conflicts return HTTP 409 and the group's programmed live tests list updates immediately.
      const existingDjangoId = quizId ? getSyncedDjangoQuizId(quizId) : undefined;
      let syncedDjangoQuizId: number | null = existingDjangoId ?? null;
      const shouldSyncLiveTest =
        assessmentType === "test" && Boolean(scheduleGroupId) && Boolean(testStart);

      if (shouldSyncLiveTest) {
        const wallClockIso = toWallClockIso(testStart);
        const livePayload = {
          teacher_id: profile.id,
          title: title.trim(),
          description: description.trim(),
          subject,
          grade_level: gradeLevel,
          group_id: Number(scheduleGroupId),
          assessment_type: "test" as const,
          status: mode === "publish" ? ("published" as const) : ("draft" as const),
          scheduled_start_at: wallClockIso,
          duration_minutes: Math.max(5, Number(scheduleDuration) || 25),
          points_per_question_default: Number(pointsDefault) || 2,
          passing_score_percent: Number(passingScore) || 50,
          max_attempts: 1,
          show_correction: showCorrection,
          shuffle_questions: false,
        };
        try {
          if (existingDjangoId) {
            const res = await djangoTeacherApi.updateQuiz(existingDjangoId, livePayload);
            syncedDjangoQuizId = res.quiz.id;
          } else {
            const res = await djangoTeacherApi.createQuiz({
              ...livePayload,
              status: "draft",
            });
            syncedDjangoQuizId = res.quiz.id;
          }
        } catch (err) {
          if (err instanceof DjangoApiError && err.status === 409) {
            const avail = err.data["availability"] as DjangoAvailabilityResult | undefined;
            if (avail) setAvailability(avail);
            setStep(1);
            throw new Error(err.message);
          }
          // If Django backend is offline (status 0), don't block Supabase save
          if (!(err instanceof DjangoApiError && err.status === 0)) {
            throw err;
          }
        }
      }

      const saved = await saveQuizDraft({
        quizId,
        teacherId: profile.id,
        title,
        description,
        subject,
        gradeLevel,
        assessmentType,
        pointsPerQuestionDefault: Number(pointsDefault) || 2,
        passingScorePercent: Number(passingScore) || 50,
        maxAttempts: assessmentType === "test" ? 1 : Number(maxAttempts) || 1,
        showCorrection,
        shuffleQuestions: assessmentType === "test" ? false : shuffleQuestions,
        availableFrom: assessmentType === "devoir" ? localToIso(devoirStart) : null,
        deadlineAt: assessmentType === "devoir" ? localToIso(devoirDeadline) : null,
        durationSeconds:
          assessmentType === "devoir"
            ? Math.max(60, Math.round(Number(devoirDurationMinutes) * 60))
            : null,
        scheduledStartAt: assessmentType === "test" ? localToIso(testStart) : null,
        studentIds: assessmentType === "revision" ? [] : selectedStudentIds,
        classIds: assessmentType === "revision" ? [] : selectedClassIds,
      });

      if (syncedDjangoQuizId !== null) {
        setSyncedDjangoQuizId(saved.id, syncedDjangoQuizId);
      }

      if (mode === "publish") {
        await publishQuiz(saved.id);
        if (syncedDjangoQuizId !== null) {
          await djangoTeacherApi
            .updateQuiz(syncedDjangoQuizId, { status: "published" })
            .catch(() => undefined);
        }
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
        toast.success("Brouillon enregistré. Ajoutez ou vérifiez vos questions.");
        void navigate({ to: "/enseignant/editeur", search: { quizId: saved.id } });
      }
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const toggleId = (list: string[], id: string, checked: boolean) =>
    checked ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id);

  if (quizId && existingQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 py-12 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Chargement du quiz…
      </div>
    );
  }

  const classes = classesQuery.data ?? [];
  const students = studentsQuery.data ?? [];

  return (
    <>
      <PageHeader
        title={quizId ? "Modifier le quiz" : "Nouveau quiz"}
        subtitle="Trois étapes pour configurer une révision, un devoir ou un test."
      />
      <Panel className="max-w-[780px]">
        <Stepper steps={steps} current={step} />

        {step === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <TextField
                id="titre"
                label="Titre du quiz"
                required
                placeholder="Ex. : Les fractions et les décimaux"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <SelectField
              id="matiere"
              label="Matière"
              value={subject}
              onValueChange={setSubject}
              options={SUBJECTS}
            />
            <SelectField
              id="classe"
              label="Niveau"
              value={gradeLevel}
              onValueChange={setGradeLevel}
              options={GRADE_LEVELS}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                rows={3}
                className="rounded-[9px] bg-card text-[15px] shadow-none"
                placeholder="Objectifs ou consignes générales…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-5">
            <div
              role="radiogroup"
              aria-label="Type d’évaluation"
              className="grid gap-3 sm:grid-cols-3"
            >
              {assessmentTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={assessmentType === t}
                  onClick={() => {
                    setAssessmentType(t);
                    setValidationError(null);
                  }}
                  className={cn(
                    "cursor-pointer rounded-[9px] border p-4 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
                    assessmentType === t
                      ? "border-primary bg-primary-soft"
                      : "bg-card hover:bg-muted",
                  )}
                >
                  <span className="block font-medium">{ASSESSMENT_TYPE_LABELS[t]}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {ASSESSMENT_TYPE_DESCRIPTIONS[t]}
                  </span>
                </button>
              ))}
            </div>

            {assessmentType === "revision" ? (
              <p className="rounded-[9px] bg-primary-soft px-4 py-3 text-sm text-primary-text">
                Une révision est disponible pour tous les élèves authentifiés une fois publiée :
                aucun destinataire sélectionné, aucune échéance, aucun minuteur strict et SmartGuard
                désactivé.
              </p>
            ) : null}

            {assessmentType === "devoir" ? (
              <div className="space-y-3">
                <h2 className="text-sm font-semibold">Période et durée du devoir</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="devoir-debut"
                    label="Début de disponibilité"
                    type="datetime-local"
                    value={devoirStart}
                    onChange={(e) => {
                      setDevoirStart(e.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-limite"
                    label="Date limite globale"
                    type="datetime-local"
                    value={devoirDeadline}
                    onChange={(e) => {
                      setDevoirDeadline(e.target.value);
                      setValidationError(null);
                    }}
                  />
                  <TextField
                    id="devoir-duree"
                    label="Durée personnelle (minutes)"
                    type="number"
                    min={1}
                    step={1}
                    value={devoirDurationMinutes}
                    onChange={(e) => {
                      setDevoirDurationMinutes(e.target.value);
                      setValidationError(null);
                    }}
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  Le minuteur personnel démarre au lancement et ne se réinitialise pas à
                  l’actualisation. À expiration du minuteur personnel ou de la date limite, la
                  tentative expire sans remise automatique ni notation. SmartGuard est actif.
                </p>
              </div>
            ) : null}

            {assessmentType === "test" ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField
                    id="test-debut"
                    label="Date et heure de début synchronisé"
                    type="datetime-local"
                    value={testStart}
                    onChange={(e) => {
                      setTestStart(e.target.value);
                      setValidationError(null);
                    }}
                  />
                  <div className="space-y-1.5">
                    <Label htmlFor="test-group-check">Groupe (vérif. emploi du temps)</Label>
                    <select
                      id="test-group-check"
                      className="h-10 w-full rounded-[9px] border bg-card px-3 text-sm"
                      value={scheduleGroupId}
                      onChange={(e) => setScheduleGroupId(e.target.value)}
                    >
                      <option value="">Choisir un groupe</option>
                      {djangoGroups.map((g) => (
                        <option key={g.id} value={String(g.id)}>
                          {g.name} ({g.student_count} él.)
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextField
                    id="test-duration-check"
                    label="Durée estimée (minutes)"
                    type="number"
                    min={5}
                    max={180}
                    value={scheduleDuration}
                    onChange={(e) => setScheduleDuration(e.target.value)}
                  />
                </div>

                {testStart && scheduleGroupId ? (
                  <div
                    role="status"
                    className={cn(
                      "rounded-[12px] border p-4",
                      checkingAvail && "bg-muted/50",
                      !checkingAvail &&
                        availability?.available &&
                        "border-success bg-success-soft text-success-text",
                      !checkingAvail &&
                        availability &&
                        !availability.available &&
                        "border-danger bg-danger-soft text-danger-text",
                    )}
                  >
                    {checkingAvail ? (
                      <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Clock className="size-4 animate-spin" /> Vérification de la disponibilité
                        dans l’emploi du temps…
                      </p>
                    ) : availability?.available ? (
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                        <div>
                          <p className="font-semibold">
                            Groupe {availability.group.name} disponible sur ce créneau !
                          </p>
                          <p className="text-sm opacity-90">
                            {availability.day_label} {availability.date} de{" "}
                            {availability.start_time} à {availability.end_time}.
                          </p>
                        </div>
                      </div>
                    ) : availability ? (
                      <div className="space-y-2.5">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                          <div>
                            <p className="font-semibold">
                              Conflit détecté : le groupe {availability.group.name} est occupé !
                            </p>
                            <ul className="mt-1 list-disc pl-4 text-sm">
                              {availability.conflicts.map((c, idx) => (
                                <li key={idx}>
                                  <strong>{c.title}</strong> ({c.start_time}–{c.end_time}) —{" "}
                                  {c.detail}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        {availability.suggested_slots.length > 0 ? (
                          <div className="border-t border-danger-text/20 pt-2">
                            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                              <CalendarCheck className="size-3.5" /> Horaires libres proposés :
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {availability.suggested_slots.map((slot) => (
                                <Button
                                  key={`${slot.date}-${slot.start_time}`}
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="bg-card text-foreground hover:bg-primary-soft"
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

                <div className="rounded-[9px] border bg-muted p-4">
                  <h3 className="text-sm font-semibold">Paramètres fixes du test</h3>
                  <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted-foreground">Salle d’attente</dt>
                      <dd className="font-medium">{TEST_EARLY_OPEN_MINUTES} min avant</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Compte à rebours</dt>
                      <dd className="font-medium">{TEST_COUNTDOWN_SECONDS} secondes</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Par question</dt>
                      <dd className="font-medium">{TEST_QUESTION_DURATION_SECONDS} secondes</dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-sm text-muted-foreground">
                    1 tentative unique. Avance automatique synchronisée serveur, sans navigation
                    manuelle.
                  </p>
                </div>
              </div>
            ) : null}

            {assessmentType !== "revision" ? (
              <section className="space-y-3 rounded-[9px] border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Élèves et classes autorisés</h2>
                  <span className="text-xs text-muted-foreground">
                    Groupes gérés par l’administration
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Classes et groupes</legend>
                    {classes.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Aucune classe ne vous est assignée pour le moment.
                      </p>
                    ) : (
                      classes.map((cls) => (
                        <div key={cls.id} className="flex items-center gap-2">
                          <Checkbox
                            id={`cls-${cls.id}`}
                            checked={selectedClassIds.includes(cls.id)}
                            onCheckedChange={(checked) => {
                              setSelectedClassIds((prev) =>
                                toggleId(prev, cls.id, checked === true),
                              );
                              setValidationError(null);
                            }}
                          />
                          <Label htmlFor={`cls-${cls.id}`} className="cursor-pointer font-normal">
                            {cls.name} ({cls.members.length} élève
                            {cls.members.length > 1 ? "s" : ""})
                          </Label>
                        </div>
                      ))
                    )}
                  </fieldset>
                  <fieldset className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    <legend className="text-sm font-medium">Élèves individuels</legend>
                    {students.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Aucun élève inscrit.</p>
                    ) : (
                      students.map((st) => (
                        <div key={st.id} className="flex items-center gap-2">
                          <Checkbox
                            id={`stu-${st.id}`}
                            checked={selectedStudentIds.includes(st.id)}
                            onCheckedChange={(checked) => {
                              setSelectedStudentIds((prev) =>
                                toggleId(prev, st.id, checked === true),
                              );
                              setValidationError(null);
                            }}
                          />
                          <Label htmlFor={`stu-${st.id}`} className="cursor-pointer font-normal">
                            {st.full_name}
                            <span className="ml-1 text-xs text-muted-foreground">
                              {st.grade_level ?? st.email}
                            </span>
                          </Label>
                        </div>
                      ))
                    )}
                  </fieldset>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                id="points"
                label="Points par question (défaut)"
                type="number"
                min={1}
                value={pointsDefault}
                onChange={(e) => setPointsDefault(e.target.value)}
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
                min={1}
                disabled={assessmentType === "test"}
                value={assessmentType === "test" ? "1" : maxAttempts}
                onChange={(e) => setMaxAttempts(e.target.value)}
              />
            </div>
            <div className="divide-y rounded-[9px] border">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="correction">Afficher la correction après la remise</Label>
                <Switch
                  id="correction"
                  checked={showCorrection}
                  onCheckedChange={setShowCorrection}
                />
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <Label htmlFor="melanger">
                  Mélanger l’ordre des questions
                  {assessmentType === "test" ? " (désactivé pour un Test synchronisé)" : ""}
                </Label>
                <Switch
                  id="melanger"
                  disabled={assessmentType === "test"}
                  checked={assessmentType === "test" ? false : shuffleQuestions}
                  onCheckedChange={setShuffleQuestions}
                />
              </div>
            </div>
          </div>
        ) : null}

        {validationError ? (
          <p
            role="alert"
            className="mt-5 rounded-[9px] bg-danger-soft px-3 py-2 text-sm text-danger-text"
          >
            {validationError}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
          <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < 2 ? (
            <Button
              onClick={() => {
                if (step === 0 && !title.trim()) {
                  setValidationError("Renseignez un titre pour continuer.");
                  return;
                }
                setValidationError(null);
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
                onClick={() => {
                  if (validateConfiguration(false)) saveMutation.mutate("draft");
                }}
              >
                {saveMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Enregistrer & ajouter les questions
              </Button>
              {quizId ? (
                <Button
                  disabled={saveMutation.isPending}
                  onClick={() => {
                    if (validateConfiguration(true)) saveMutation.mutate("publish");
                  }}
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
