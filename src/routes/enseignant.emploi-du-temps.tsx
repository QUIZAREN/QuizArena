import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarClock,
  Clock,
  FlaskConical,
  Loader2,
  NotebookPen,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SelectField, StatusBadge, TextField } from "@/components/qa/kit";
import { getGroupTheme, TeacherHero, TeacherStatCard } from "@/components/qa/teacher-fx";
import { listTeacherClasses, type ClassWithMembers } from "@/lib/api/classes";
import {
  createTimetableSlot,
  deleteTimetableSlot,
  listClassesTimetable,
  removeLiveTestFromClassTimetable,
  updateTimetableSlot,
  type ClassScheduleData,
  type TimetableSlotRow,
  type TimetableSlotType,
} from "@/lib/api/timetable";
import { useAuth } from "@/lib/auth/auth-context";
import { SUBJECTS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/enseignant/emploi-du-temps")({
  head: () =>
    seo("Emploi du temps", "Consultez l’emploi du temps et les tests live de chaque groupe."),
  component: EmploiDuTemps,
});

const DAYS = [
  { id: 1, label: "Dimanche" },
  { id: 2, label: "Lundi" },
  { id: 3, label: "Mardi" },
  { id: 4, label: "Mercredi" },
  { id: 5, label: "Jeudi" },
  { id: 6, label: "Vendredi" },
  { id: 7, label: "Samedi" },
] as const;

const slotMeta: Record<
  TimetableSlotType,
  { label: string; icon: typeof BookOpen; tone: "primary" | "warning" | "neutral"; ring: string }
> = {
  test: {
    label: "Test",
    icon: BookOpen,
    tone: "neutral",
    ring: "border-l-4 border-l-indigo-500 bg-card hover:bg-indigo-500/5",
  },
  devoir: {
    label: "Devoir",
    icon: NotebookPen,
    tone: "primary",
    ring: "border-l-4 border-l-emerald-500 bg-emerald-500/6 hover:bg-emerald-500/12",
  },
};

const SLOT_TYPES: TimetableSlotType[] = ["test", "devoir"];

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return (h ?? 0) * 60 + (m ?? 0);
}

function formatTotalDuration(slots: TimetableSlotRow[]): string {
  const total = slots.reduce((sum, s) => {
    const diff = parseMinutes(s.end_time) - parseMinutes(s.start_time);
    return sum + (diff > 0 ? diff : 0);
  }, 0);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

function getLiveTestDayInfo(
  iso: string | null | undefined,
): { dayId: number; time: string; dateLabel: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // getUTCDay() : dimanche = 0, alors que dans DAYS dimanche = 1
  const dayId = d.getUTCDay() + 1;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const dateLabel = d.toLocaleDateString("fr-FR", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
  });
  return { dayId, time: `${hh}:${mm}`, dateLabel };
}

function EmploiDuTemps() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<"right" | "left">("right");
  const [typeFilter, setTypeFilter] = useState<"all" | TimetableSlotType>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [newDay, setNewDay] = useState("1");
  const [newStart, setNewStart] = useState("15:00");
  const [newEnd, setNewEnd] = useState("16:00");
  const [newSubject, setNewSubject] = useState<string>(profile?.subject ?? SUBJECTS[0]);
  const [newTeacher, setNewTeacher] = useState(profile?.full_name ?? "");
  const [newType, setNewType] = useState<TimetableSlotType>("test");

  useEffect(() => {
    if (profile?.full_name && !newTeacher) setNewTeacher(profile.full_name);
    if (profile?.subject && (SUBJECTS as readonly string[]).includes(profile.subject)) {
      setNewSubject(profile.subject);
    }
  }, [profile?.full_name, profile?.subject, newTeacher]);

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const groups: ClassWithMembers[] = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);
  const classIds = useMemo(() => groups.map((g) => g.id), [groups]);

  useEffect(() => {
    if (groups.length > 0 && (!selectedGroupId || !groups.some((g) => g.id === selectedGroupId))) {
      setSelectedGroupId(groups[0]!.id);
    }
  }, [groups, selectedGroupId]);

  const timetableQuery = useQuery({
    queryKey: ["teacher", "timetable", profile?.id, classIds],
    queryFn: () => listClassesTimetable(classIds),
    enabled: classIds.length > 0,
  });

  const schedulesByGroup: Record<string, ClassScheduleData> = timetableQuery.data ?? {};

  const activeIndex = useMemo(() => {
    const idx = groups.findIndex((g) => g.id === selectedGroupId);
    return idx >= 0 ? idx : 0;
  }, [groups, selectedGroupId]);

  const activeGroup = groups[activeIndex] ?? null;
  const activeTheme = getGroupTheme(activeIndex);
  const currentData: ClassScheduleData = (activeGroup && schedulesByGroup[activeGroup.id]) || {
    slots: [],
    liveTests: [],
  };

  const selectGroupByIndex = useCallback(
    (nextIndex: number, forcedDir?: "left" | "right") => {
      if (groups.length === 0) return;
      const wrapped = (nextIndex + groups.length) % groups.length;
      const target = groups[wrapped];
      if (!target) return;
      setSlideDir(forcedDir ?? (wrapped >= activeIndex ? "right" : "left"));
      setSelectedGroupId(target.id);
    },
    [activeIndex, groups],
  );

  useEffect(() => {
    if (modalOpen || groups.length < 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowRight") selectGroupByIndex(activeIndex + 1, "right");
      else if (e.key === "ArrowLeft") selectGroupByIndex(activeIndex - 1, "left");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, groups.length, modalOpen, selectGroupByIndex]);

  const openCreateModal = (dayId = "1") => {
    setEditingSlotId(null);
    setNewDay(dayId);
    setNewStart("15:00");
    setNewEnd("16:00");
    setNewSubject(
      profile?.subject && (SUBJECTS as readonly string[]).includes(profile.subject)
        ? profile.subject
        : SUBJECTS[0],
    );
    setNewTeacher(profile?.full_name ?? "");
    setNewType("test");
    setModalOpen(true);
  };

  const openEditModal = (slot: TimetableSlotRow) => {
    setEditingSlotId(slot.id);
    setNewDay(String(slot.day_of_week));
    setNewStart(slot.start_time);
    setNewEnd(slot.end_time);
    setNewSubject(slot.subject);
    setNewTeacher(slot.teacher_name);
    setNewType(slot.slot_type);
    setModalOpen(true);
  };

  const saveSlotMutation = useMutation({
    mutationFn: async () => {
      if (!activeGroup || !profile) throw new Error("Aucun groupe sélectionné.");
      if (editingSlotId) {
        return updateTimetableSlot(editingSlotId, {
          dayOfWeek: Number(newDay),
          startTime: newStart,
          endTime: newEnd,
          subject: newSubject,
          teacherName: newTeacher.trim() || profile.full_name,
          slotType: newType,
        });
      }
      return createTimetableSlot({
        classId: activeGroup.id,
        teacherId: profile.id,
        dayOfWeek: Number(newDay),
        startTime: newStart,
        endTime: newEnd,
        subject: newSubject,
        teacherName: newTeacher.trim() || profile.full_name,
        slotType: newType,
      });
    },
    onSuccess: () => {
      toast.success(
        editingSlotId
          ? "Créneau mis à jour dans l’emploi du temps"
          : "Créneau ajouté à l’emploi du temps",
      );
      setModalOpen(false);
      setEditingSlotId(null);
      void queryClient.invalidateQueries({ queryKey: ["teacher", "timetable"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const deleteSlotMutation = useMutation({
    mutationFn: (slotId: string) => deleteTimetableSlot(slotId),
    onSuccess: () => {
      toast.success("Créneau supprimé");
      void queryClient.invalidateQueries({ queryKey: ["teacher", "timetable"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const deleteLiveTestMutation = useMutation({
    mutationFn: ({ quizId, classId }: { quizId: string; classId: string }) =>
      removeLiveTestFromClassTimetable(quizId, classId),
    onSuccess: () => {
      toast.success("Test live retiré de l’emploi du temps");
      void queryClient.invalidateQueries({ queryKey: ["teacher", "timetable"] });
    },
    onError: (err) => toast.error(toFrenchErrorMessage(err)),
  });

  const loading = classesQuery.isLoading || (classIds.length > 0 && timetableQuery.isLoading);
  const queryError = classesQuery.error ?? timetableQuery.error;
  const devoirsCount = currentData.slots.filter((s) => s.slot_type === "devoir").length;

  return (
    <>
      <TeacherHero
        icon={CalendarClock}
        accent={activeTheme.id}
        eyebrow="Emploi du temps en ligne"
        title={activeGroup ? `Planning · ${activeGroup.name}` : "Emploi du temps"}
        subtitle={
          activeGroup
            ? `${activeGroup.members.length} élève${activeGroup.members.length > 1 ? "s" : ""} · Planifiez vos Tests et Devoirs en ligne sans chevauchement.`
            : "Aucun groupe attribué pour le moment (demandez à l’administrateur de vous assigner un groupe)."
        }
        actions={
          <>
            <Dialog
              open={modalOpen}
              onOpenChange={(open) => {
                setModalOpen(open);
                if (!open) setEditingSlotId(null);
              }}
            >
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  disabled={!activeGroup}
                  onClick={() => openCreateModal()}
                  className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
                >
                  <Plus className="size-4" /> Ajouter un créneau
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md rounded-[16px]">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <span className={cn("size-3 rounded-full", activeTheme.dot)} />
                    {editingSlotId ? "Modifier le créneau" : "Nouveau créneau"} —{" "}
                    {activeGroup?.name}
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Jour</Label>
                    <Select value={newDay} onValueChange={setNewDay}>
                      <SelectTrigger className="h-10 rounded-[9px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS.map((d) => (
                          <SelectItem key={d.id} value={String(d.id)}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <TextField
                      id="slot-start"
                      label="Début"
                      type="time"
                      value={newStart}
                      onChange={(e) => setNewStart(e.target.value)}
                    />
                    <TextField
                      id="slot-end"
                      label="Fin"
                      type="time"
                      value={newEnd}
                      onChange={(e) => setNewEnd(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <SelectField
                      id="slot-sub"
                      label="Module"
                      value={newSubject}
                      onValueChange={setNewSubject}
                      options={SUBJECTS}
                    />
                    <div className="space-y-1.5">
                      <Label>Type d’évaluation</Label>
                      <Select
                        value={newType}
                        onValueChange={(v) => setNewType(v as TimetableSlotType)}
                      >
                        <SelectTrigger className="h-10 rounded-[9px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SLOT_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {slotMeta[type].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <TextField
                    id="slot-teacher"
                    label="Enseignant (optionnel)"
                    placeholder="Ex. : Marie Dupont"
                    value={newTeacher}
                    onChange={(e) => setNewTeacher(e.target.value)}
                  />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setModalOpen(false)}>
                    Annuler
                  </Button>
                  <Button
                    disabled={saveSlotMutation.isPending}
                    className={cn("bg-gradient-to-r text-white", activeTheme.gradient)}
                    onClick={() => saveSlotMutation.mutate()}
                  >
                    {saveSlotMutation.isPending ? (
                      <Loader2 className="mr-1.5 size-4 animate-spin" />
                    ) : null}
                    {editingSlotId ? "Enregistrer" : "Ajouter le créneau"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Button
              asChild
              size="sm"
              className="bg-white text-indigo-700 shadow-sm hover:bg-white/92"
            >
              <Link to="/enseignant/nouveau-quiz">
                <Sparkles className="size-4" /> Programmer un test live
              </Link>
            </Button>
          </>
        }
      />

      {queryError ? (
        <div
          role="alert"
          className="mb-5 rounded-[14px] border border-danger bg-danger-soft p-4 text-sm text-danger-text"
        >
          {toFrenchErrorMessage(queryError)}
        </div>
      ) : null}

      {/* Choix du groupe */}
      <div
        className="mb-5 flex flex-wrap items-center gap-2 rounded-[18px] border bg-card p-4 shadow-sm"
        role="tablist"
        aria-label="Choisir un groupe"
      >
        {groups.length === 0 && !loading ? (
          <p className="text-sm text-muted-foreground">
            Aucun groupe ne vous est encore attribué. L’administrateur peut vous assigner un groupe
            dans <strong>Classes et groupes</strong>.
          </p>
        ) : null}
        {groups.map((g, idx) => {
          const gTheme = getGroupTheme(idx);
          const active = activeGroup?.id === g.id;
          const gLiveCount = schedulesByGroup[g.id]?.liveTests.length ?? 0;
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectGroupByIndex(idx)}
              className={cn(
                "group relative inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 active:scale-95",
                active ? gTheme.pillActive : gTheme.pillIdle,
              )}
            >
              <span
                className={cn(
                  "size-2 rounded-full transition-transform group-hover:scale-125",
                  active ? "bg-white" : gTheme.dot,
                )}
              />
              <span>{g.name}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                  active ? "bg-white/22 text-white" : "bg-muted text-muted-foreground",
                )}
              >
                {g.members.length} él.
              </span>
              {gLiveCount > 0 ? (
                <span
                  title={`${gLiveCount} test(s) live`}
                  className={cn(
                    "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                    active
                      ? "bg-amber-300 text-amber-950"
                      : "bg-amber-500/18 text-amber-700 dark:text-amber-300",
                  )}
                >
                  <Zap className="size-2.5" />
                  {gLiveCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        key={activeGroup?.id ?? "empty"}
        className={cn("space-y-5", slideDir === "right" ? "qa-slide-right" : "qa-slide-left")}
      >
        <div className="qa-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TeacherStatCard
            label="Groupe affiché"
            value={activeGroup?.name ?? "—"}
            hint={`${activeGroup?.members.length ?? 0} élèves inscrits`}
            icon={Users}
            accent={activeTheme.id}
          />
          <TeacherStatCard
            label="Créneaux / semaine"
            value={String(currentData.slots.length)}
            hint={`${formatTotalDuration(currentData.slots)} au total`}
            icon={Clock}
            accent="cyan"
          />
          <TeacherStatCard
            label="Devoirs planifiés"
            value={String(devoirsCount)}
            hint="Séances de la semaine"
            icon={FlaskConical}
            accent="emerald"
          />
          <TeacherStatCard
            label="Tests live"
            value={String(currentData.liveTests.length)}
            hint="Programmés pour ce groupe"
            icon={Zap}
            accent="amber"
          />
        </div>

        {/* Filtres : Test, Devoir */}
        <div className="flex flex-wrap items-center gap-2">
          {(["all", ...SLOT_TYPES] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={typeFilter === id}
              onClick={() => setTypeFilter(id)}
              className={cn(
                "h-8 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-all",
                typeFilter === id
                  ? cn(
                      "border-transparent bg-gradient-to-r text-white shadow-sm",
                      activeTheme.gradient,
                    )
                  : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
              )}
            >
              {id === "all" ? "Tout afficher" : slotMeta[id].label}
            </button>
          ))}
        </div>

        <div className="qa-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {DAYS.map((day) => {
            const daySlots = currentData.slots.filter(
              (s) =>
                s.day_of_week === day.id && (typeFilter === "all" || s.slot_type === typeFilter),
            );
            const dayTests =
              typeFilter === "all" || typeFilter === "test"
                ? currentData.liveTests.filter(
                    (t) => getLiveTestDayInfo(t.scheduled_start_at)?.dayId === day.id,
                  )
                : [];
            const dayCount = daySlots.length + dayTests.length;

            return (
              <section
                key={day.id}
                className="qa-fade-up flex flex-col overflow-hidden rounded-[16px] border bg-card shadow-xs transition-shadow hover:shadow-md"
              >
                <div
                  className={cn(
                    "flex items-center justify-between border-b bg-gradient-to-r px-3.5 py-2.5",
                    activeTheme.dayHeader,
                  )}
                >
                  <h2 className="text-sm font-bold">{day.label}</h2>
                  <span
                    className={cn(
                      "rounded-full bg-card/85 px-2 py-0.5 text-[11px] font-bold tabular-nums",
                      activeTheme.text,
                    )}
                  >
                    {dayCount}
                  </span>
                </div>

                <div className="flex-1 p-3">
                  {loading ? (
                    <div className="space-y-2.5">
                      <div className="h-20 animate-pulse rounded-[10px] bg-muted/70" />
                      <div className="h-16 animate-pulse rounded-[10px] bg-muted/50" />
                    </div>
                  ) : dayCount === 0 ? (
                    <div className="flex h-28 flex-col items-center justify-center rounded-[12px] border border-dashed bg-muted/20 p-3 text-center">
                      <span className="text-xs font-medium text-muted-foreground">
                        Journée libre
                      </span>
                      {activeGroup ? (
                        <button
                          type="button"
                          onClick={() => openCreateModal(String(day.id))}
                          className={cn(
                            "mt-2 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors hover:underline",
                            activeTheme.text,
                          )}
                        >
                          + Ajouter
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {daySlots.map((s) => {
                        const meta = slotMeta[s.slot_type] ?? slotMeta.test;
                        const TypeIcon = meta.icon;
                        return (
                          <li
                            key={s.id}
                            className={cn(
                              "group relative rounded-[11px] border p-2.5 text-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm",
                              meta.ring,
                            )}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="inline-flex items-center gap-1 font-bold text-foreground tabular-nums">
                                <Clock className="size-3 opacity-70" />
                                {s.start_time}–{s.end_time}
                              </span>
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  aria-label="Modifier ce créneau"
                                  onClick={() => openEditModal(s)}
                                  className="cursor-pointer rounded p-0.5 opacity-40 transition-all hover:bg-primary-soft hover:text-primary-text hover:opacity-100"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Supprimer ce créneau"
                                  onClick={() => deleteSlotMutation.mutate(s.id)}
                                  className="cursor-pointer rounded p-0.5 opacity-40 transition-all hover:bg-danger-soft hover:text-danger-text hover:opacity-100"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="mt-1.5 text-[13px] leading-snug font-semibold text-foreground">
                              {s.subject}
                            </p>
                            {s.teacher_name ? (
                              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                                <UserRound className="size-3 shrink-0" />
                                <span className="truncate">{s.teacher_name}</span>
                              </p>
                            ) : null}
                            <div className="mt-2">
                              <StatusBadge tone={meta.tone}>
                                <TypeIcon className="mr-1 size-3" />
                                {meta.label}
                              </StatusBadge>
                            </div>
                          </li>
                        );
                      })}

                      {dayTests.map((t) => {
                        const info = getLiveTestDayInfo(t.scheduled_start_at);
                        return (
                          <li
                            key={`live-${t.id}`}
                            className="qa-pulse-ring relative rounded-[11px] border border-amber-400 bg-gradient-to-br from-amber-500/18 via-orange-500/12 to-rose-500/10 p-2.5 text-xs transition-transform duration-200 hover:-translate-y-0.5"
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="inline-flex items-center gap-1 font-bold text-amber-800 tabular-nums dark:text-amber-200">
                                <Zap className="size-3.5" />
                                {info?.time} · {t.duration_minutes} min
                              </span>
                              <button
                                type="button"
                                aria-label={`Retirer ${t.title}`}
                                onClick={() =>
                                  activeGroup &&
                                  deleteLiveTestMutation.mutate({
                                    quizId: t.id,
                                    classId: activeGroup.id,
                                  })
                                }
                                className="cursor-pointer rounded p-0.5 text-amber-800/70 transition-colors hover:bg-danger-soft hover:text-danger-text dark:text-amber-200/70"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                            <p className="mt-1.5 text-[13px] leading-snug font-bold text-foreground">
                              {t.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {t.subject} · {info?.dateLabel}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-1">
                              <span className="inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                                Test live
                              </span>
                              <span className="inline-flex items-center rounded-full bg-card/80 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                                {t.status === "published" ? "Publié" : "Brouillon"}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
