import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarClock,
  Clock,
  FlaskConical,
  MapPin,
  NotebookPen,
  Plus,
  RotateCcw,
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
import {
  djangoTeacherApi,
  type DjangoGroup,
  type DjangoQuiz,
  type DjangoTimetableSlot,
} from "@/lib/api/django-teacher";
import { listTeacherClasses } from "@/lib/api/classes";
import { SUBJECTS } from "@/lib/domain/assessment";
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
] as const;

type SlotType = "course" | "exam" | "lab";

const slotMeta: Record<
  SlotType,
  { label: string; icon: typeof BookOpen; tone: "primary" | "warning" | "neutral"; ring: string }
> = {
  course: {
    label: "Test",
    icon: BookOpen,
    tone: "neutral",
    ring: "border-l-4 border-l-indigo-500 bg-card hover:bg-indigo-500/5",
  },
  exam: {
    label: "Devoir",
    icon: NotebookPen,
    tone: "primary",
    ring: "border-l-4 border-l-emerald-500 bg-emerald-500/6 hover:bg-emerald-500/12",
  },
  lab: {
    label: "Révision",
    icon: RotateCcw,
    tone: "warning",
    ring: "border-l-4 border-l-cyan-500 bg-cyan-500/6 hover:bg-cyan-500/12",
  },
};

const SLOT_TYPES: SlotType[] = ["course", "exam", "lab"];

type GroupScheduleData = {
  slots: DjangoTimetableSlot[];
  live_tests: DjangoQuiz[];
};

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return (h ?? 0) * 60 + (m ?? 0);
}

function formatTotalDuration(slots: DjangoTimetableSlot[]): string {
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
  const [groups, setGroups] = useState<DjangoGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [schedulesByGroup, setSchedulesByGroup] = useState<Record<number, GroupScheduleData>>({});
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [slideDir, setSlideDir] = useState<"right" | "left">("right");
  const [typeFilter, setTypeFilter] = useState<"all" | SlotType>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [newDay, setNewDay] = useState("1");
  const [newStart, setNewStart] = useState("15:00");
  const [newEnd, setNewEnd] = useState("16:00");
  const [newSubject, setNewSubject] = useState<string>(SUBJECTS[0]);
  const [newRoom, setNewRoom] = useState("Salle 101");
  const [newTeacher, setNewTeacher] = useState("");
  const [newType, setNewType] = useState<SlotType>("course");

  const loadGroupTimetable = useCallback(async (gid: number, showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await djangoTeacherApi.getGroupTimetable(gid);
      setSchedulesByGroup((prev) => ({
        ...prev,
        [gid]: { slots: res.slots, live_tests: res.live_tests },
      }));
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const nameKey = (name: string) => name.toLowerCase().replace(/\s+/g, "");
    // RLS : seules les classes attribuées à l’enseignant connecté sont renvoyées
    Promise.all([djangoTeacherApi.listGroups(), listTeacherClasses("")])
      .then(([res, classes]) => {
        const mine = new Set(classes.map((c) => nameKey(c.name)));
        const assigned = res.groups.filter((g) => mine.has(nameKey(g.name)));
        setGroups(assigned);
        setApiError(null);
        const [first, ...others] = assigned;
        if (!first) {
          setLoading(false);
          return;
        }
        setSelectedGroupId(first.id);
        void loadGroupTimetable(first.id);
        // Précharge les autres groupes (compteurs de tests live, changement instantané)
        others.forEach((g) => void loadGroupTimetable(g.id, false));
      })
      .catch((err) => {
        setApiError(err instanceof Error ? err.message : "Impossible de charger vos groupes.");
        setLoading(false);
      });
  }, [loadGroupTimetable]);

  const activeIndex = useMemo(() => {
    const idx = groups.findIndex((g) => g.id === selectedGroupId);
    return idx >= 0 ? idx : 0;
  }, [groups, selectedGroupId]);

  const activeGroup = groups[activeIndex] ?? null;
  const activeTheme = getGroupTheme(activeIndex);
  const currentData = (activeGroup && schedulesByGroup[activeGroup.id]) || {
    slots: [],
    live_tests: [],
  };

  const selectGroupByIndex = useCallback(
    (nextIndex: number, forcedDir?: "left" | "right") => {
      if (groups.length === 0) return;
      const wrapped = (nextIndex + groups.length) % groups.length;
      const target = groups[wrapped];
      if (!target) return;
      setSlideDir(forcedDir ?? (wrapped >= activeIndex ? "right" : "left"));
      setSelectedGroupId(target.id);
      if (!schedulesByGroup[target.id]) {
        void loadGroupTimetable(target.id);
      }
    },
    [activeIndex, groups, loadGroupTimetable, schedulesByGroup],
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

  const handleAddSlot = async () => {
    if (!selectedGroupId) return;
    try {
      await djangoTeacherApi.addSlot({
        group: selectedGroupId,
        day_of_week: Number(newDay),
        start_time: newStart,
        end_time: newEnd,
        subject: newSubject,
        room: newRoom,
        teacher_name: newTeacher.trim(),
        slot_type: newType,
      });
      toast.success("Créneau ajouté à l’emploi du temps");
      setModalOpen(false);
      setNewTeacher("");
      await loadGroupTimetable(selectedGroupId, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible d’ajouter le créneau.");
    }
  };

  const handleDeleteSlot = async (slotId: number, groupId: number) => {
    try {
      await djangoTeacherApi.deleteSlot(slotId);
      toast.success("Créneau supprimé");
      await loadGroupTimetable(groupId, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur.");
    }
  };

  const handleDeleteLiveTest = async (quizId: number, groupId: number) => {
    try {
      await djangoTeacherApi.deleteQuiz(quizId);
      toast.success("Test live retiré de l’emploi du temps");
      await loadGroupTimetable(groupId, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Suppression impossible.");
    }
  };

  const devoirsAndRevisions = currentData.slots.filter(
    (s) => s.slot_type === "exam" || s.slot_type === "lab",
  ).length;

  return (
    <>
      <TeacherHero
        icon={CalendarClock}
        accent={activeTheme.id}
        eyebrow="Emploi du temps par groupe"
        title={activeGroup ? `Planning · ${activeGroup.name}` : "Emploi du temps"}
        subtitle={
          activeGroup
            ? `${activeGroup.student_count} élèves · Cliquez sur un groupe pour afficher son planning.`
            : "Aucun groupe à afficher."
        }
        actions={
          <>
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  disabled={!selectedGroupId}
                  className="border border-white/25 bg-white/18 text-white hover:bg-white/28"
                >
                  <Plus className="size-4" /> Ajouter un créneau
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md rounded-[16px]">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <span className={cn("size-3 rounded-full", activeTheme.dot)} />
                    Nouveau créneau — {activeGroup?.name}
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
                  <SelectField
                    id="slot-sub"
                    label="Matière"
                    value={newSubject}
                    onValueChange={setNewSubject}
                    options={SUBJECTS}
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <TextField
                      id="slot-room"
                      label="Salle"
                      value={newRoom}
                      onChange={(e) => setNewRoom(e.target.value)}
                    />
                    <div className="space-y-1.5">
                      <Label>Type</Label>
                      <Select value={newType} onValueChange={(v) => setNewType(v as SlotType)}>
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
                    className={cn("bg-gradient-to-r text-white", activeTheme.gradient)}
                    onClick={() => void handleAddSlot()}
                  >
                    Ajouter le créneau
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

      {apiError ? (
        <div
          role="alert"
          className="mb-5 rounded-[14px] border border-danger bg-danger-soft p-4 text-sm text-danger-text"
        >
          {apiError}
        </div>
      ) : null}

      {/* Choix du groupe */}
      <div
        className="mb-5 flex flex-wrap items-center gap-2 rounded-[18px] border bg-card p-4 shadow-sm"
        role="tablist"
        aria-label="Choisir un groupe"
      >
        {groups.map((g, idx) => {
          const gTheme = getGroupTheme(idx);
          const active = selectedGroupId === g.id;
          const gLiveCount = schedulesByGroup[g.id]?.live_tests.length ?? 0;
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
                {g.student_count} él.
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
        key={selectedGroupId}
        className={cn("space-y-5", slideDir === "right" ? "qa-slide-right" : "qa-slide-left")}
      >
        <div className="qa-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TeacherStatCard
            label="Groupe affiché"
            value={activeGroup?.name ?? "—"}
            hint={`${activeGroup?.student_count ?? 0} élèves inscrits`}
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
            label="Devoirs & révisions"
            value={String(devoirsAndRevisions)}
            hint="Séances de la semaine"
            icon={FlaskConical}
            accent="emerald"
          />
          <TeacherStatCard
            label="Tests live"
            value={String(currentData.live_tests.length)}
            hint="Programmés pour ce groupe"
            icon={Zap}
            accent="amber"
          />
        </div>

        {/* Filtres : Test, Devoir, Révision */}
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
                  ? cn("border-transparent bg-gradient-to-r text-white shadow-sm", activeTheme.gradient)
                  : "bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
              )}
            >
              {id === "all" ? "Tout afficher" : slotMeta[id].label}
            </button>
          ))}
        </div>

        <div className="qa-stagger grid gap-4 md:grid-cols-5">
          {DAYS.map((day) => {
            const daySlots = currentData.slots.filter(
              (s) => s.day_of_week === day.id && (typeFilter === "all" || s.slot_type === typeFilter),
            );
            const dayTests =
              typeFilter === "all" || typeFilter === "course"
                ? currentData.live_tests.filter(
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
                      <span className="text-xs font-medium text-muted-foreground">Journée libre</span>
                      <button
                        type="button"
                        onClick={() => {
                          setNewDay(String(day.id));
                          setModalOpen(true);
                        }}
                        className={cn(
                          "mt-2 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors hover:underline",
                          activeTheme.text,
                        )}
                      >
                        + Ajouter
                      </button>
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {daySlots.map((s) => {
                        const meta = slotMeta[s.slot_type as SlotType] ?? slotMeta.course;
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
                              <button
                                type="button"
                                aria-label="Supprimer ce créneau"
                                onClick={() =>
                                  activeGroup && void handleDeleteSlot(s.id, activeGroup.id)
                                }
                                className="cursor-pointer rounded p-0.5 opacity-40 transition-all hover:bg-danger-soft hover:text-danger-text hover:opacity-100"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                            <p className="mt-1.5 text-[13px] leading-snug font-semibold text-foreground">
                              {s.subject}
                            </p>
                            <div className="mt-1.5 space-y-0.5 text-[11px] text-muted-foreground">
                              <p className="flex items-center gap-1">
                                <MapPin className="size-3 shrink-0" />
                                <span className="truncate">{s.room || "Salle ?"}</span>
                              </p>
                              {s.teacher_name ? (
                                <p className="flex items-center gap-1">
                                  <UserRound className="size-3 shrink-0" />
                                  <span className="truncate">{s.teacher_name}</span>
                                </p>
                              ) : null}
                            </div>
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
                                  activeGroup && void handleDeleteLiveTest(t.id, activeGroup.id)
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
