import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, CalendarCheck, CheckCircle2, Clock, Plus, RefreshCw, Trash2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader, Panel, SelectField, StatusBadge, TextField } from "@/components/qa/kit";
import {
  djangoTeacherApi,
  formatWallClockDateTimeFr,
  type DjangoAvailabilityResult,
  type DjangoGroup,
  type DjangoQuiz,
  type DjangoTimetableSlot,
} from "@/lib/api/django-teacher";
import { SUBJECTS } from "@/lib/domain/assessment";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/enseignant/emploi-du-temps")({
  head: () =>
    seo(
      "Emploi du temps",
      "Visualisez l’emploi du temps et les tests live de vos groupes, et vérifiez les disponibilités avant de planifier.",
    ),
  component: EmploiDuTemps,
});

const DAYS = [
  { id: 1, label: "Lundi" },
  { id: 2, label: "Mardi" },
  { id: 3, label: "Mercredi" },
  { id: 4, label: "Jeudi" },
  { id: 5, label: "Vendredi" },
] as const;

const slotLabels: Record<string, string> = {
  course: "Cours",
  lab: "TP / Labo",
  exam: "Devoir",
};

function EmploiDuTemps() {
  const [groups, setGroups] = useState<DjangoGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [slots, setSlots] = useState<DjangoTimetableSlot[]>([]);
  const [liveTests, setLiveTests] = useState<DjangoQuiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Availability checker
  const [checkDate, setCheckDate] = useState("2027-01-11");
  const [checkTime, setCheckTime] = useState("08:15");
  const [checkDuration, setCheckDuration] = useState(30);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<DjangoAvailabilityResult | null>(null);

  // Add slot dialog
  const [modalOpen, setModalOpen] = useState(false);
  const [newDay, setNewDay] = useState("1");
  const [newStart, setNewStart] = useState("15:00");
  const [newEnd, setNewEnd] = useState("16:00");
  const [newSubject, setNewSubject] = useState<string>(SUBJECTS[0]);
  const [newRoom, setNewRoom] = useState("Salle 101");
  const [newType, setNewType] = useState<"course" | "lab" | "exam">("course");

  useEffect(() => {
    djangoTeacherApi
      .listGroups()
      .then((res) => {
        setGroups(res.groups);
        if (res.groups[0]) setSelectedGroupId(res.groups[0].id);
        setApiError(null);
      })
      .catch((err) => {
        setApiError(err instanceof Error ? err.message : "Backend Django indisponible.");
        setLoading(false);
      });
  }, []);

  const loadTimetable = useCallback(async (gid: number) => {
    setLoading(true);
    try {
      const res = await djangoTeacherApi.getGroupTimetable(gid);
      setSlots(res.slots);
      setLiveTests(res.live_tests);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedGroupId) {
      void loadTimetable(selectedGroupId);
      setCheckResult(null);
    }
  }, [selectedGroupId, loadTimetable]);

  const handleCheck = async (overrideDate?: string, overrideTime?: string) => {
    if (!selectedGroupId) return;
    setChecking(true);
    try {
      const targetDate = overrideDate ?? checkDate;
      const targetTime = overrideTime ?? checkTime;
      const res = await djangoTeacherApi.checkAvailability({
        group_id: selectedGroupId,
        date: targetDate,
        start_time: targetTime,
        duration_minutes: Number(checkDuration) || 30,
      });
      if (overrideDate) setCheckDate(overrideDate);
      if (overrideTime) setCheckTime(overrideTime);
      setCheckResult(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Vérification impossible.");
    } finally {
      setChecking(false);
    }
  };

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
        slot_type: newType,
      });
      toast.success("Créneau ajouté à l’emploi du temps");
      setModalOpen(false);
      await loadTimetable(selectedGroupId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible d’ajouter le créneau.");
    }
  };

  const activeGroup = groups.find((g) => g.id === selectedGroupId);

  return (
    <>
      <PageHeader
        title="Emploi du temps & tests live"
        subtitle={
          activeGroup
            ? `Groupe ${activeGroup.name} · ${activeGroup.student_count} élèves · Vérifiez la disponibilité avant de programmer un test live.`
            : "Consultez les cours et les tests live de chaque groupe."
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" disabled={!selectedGroupId}>
                  <Plus className="size-4" /> Ajouter un créneau
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md rounded-[14px]">
                <DialogHeader>
                  <DialogTitle>Nouveau créneau — {activeGroup?.name}</DialogTitle>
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
                      <Select
                        value={newType}
                        onValueChange={(v) => setNewType(v as "course" | "lab" | "exam")}
                      >
                        <SelectTrigger className="h-10 rounded-[9px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="course">Cours</SelectItem>
                          <SelectItem value="lab">TP / Labo</SelectItem>
                          <SelectItem value="exam">Devoir</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setModalOpen(false)}>
                    Annuler
                  </Button>
                  <Button onClick={() => void handleAddSlot()}>Ajouter</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Button asChild size="sm">
              <Link to="/enseignant/nouveau-quiz">Programmer un test live</Link>
            </Button>
          </div>
        }
      />

      {apiError ? (
        <div role="alert" className="mb-5 rounded-[12px] border border-danger bg-danger-soft p-4 text-sm text-danger-text">
          {apiError}
        </div>
      ) : null}

      {/* Group filter pills */}
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Sélectionner un groupe">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setSelectedGroupId(g.id)}
            className={cn(
              "h-9 cursor-pointer rounded-full border px-4 text-sm font-medium transition-colors",
              selectedGroupId === g.id
                ? "border-primary bg-primary-soft text-primary-text"
                : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {g.name} ({g.student_count} él.)
          </button>
        ))}
      </div>

      {/* Interactive availability checker */}
      <Panel title="Vérifier la disponibilité du groupe avant un test live" className="mb-5">
        <div className="grid items-end gap-3 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="chk-date">Date souhaitée</Label>
            <Input
              id="chk-date"
              type="date"
              value={checkDate}
              onChange={(e) => setCheckDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="chk-time">Heure de début</Label>
            <Input
              id="chk-time"
              type="time"
              value={checkTime}
              onChange={(e) => setCheckTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="chk-dur">Durée (minutes)</Label>
            <Input
              id="chk-dur"
              type="number"
              min={5}
              max={180}
              value={checkDuration}
              onChange={(e) => setCheckDuration(Number(e.target.value) || 30)}
            />
          </div>
          <Button disabled={checking || !selectedGroupId} onClick={() => void handleCheck()}>
            <CalendarCheck className="size-4" />
            {checking ? "Vérification…" : "Vérifier"}
          </Button>
        </div>

        {checkResult ? (
          <div
            role="status"
            className={cn(
              "mt-4 rounded-[12px] border p-4",
              checkResult.available
                ? "border-success bg-success-soft text-success-text"
                : "border-danger bg-danger-soft text-danger-text",
            )}
          >
            {checkResult.available ? (
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                <div>
                  <p className="font-semibold">
                    Créneau libre ! Le groupe {checkResult.group.name} est disponible.
                  </p>
                  <p className="text-sm opacity-90">
                    {checkResult.day_label} {checkResult.date} de {checkResult.start_time} à{" "}
                    {checkResult.end_time}.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      Groupe {checkResult.group.name} occupé ({checkResult.start_time}–
                      {checkResult.end_time})
                    </p>
                    <ul className="mt-1 list-disc pl-4 text-sm">
                      {checkResult.conflicts.map((c, idx) => (
                        <li key={idx}>
                          <strong>{c.title}</strong> ({c.start_time}–{c.end_time}) — {c.detail}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                {checkResult.suggested_slots.length > 0 ? (
                  <div className="border-t border-danger-text/20 pt-2.5">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                      <Clock className="size-3.5" /> Autres horaires libres proposés :
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {checkResult.suggested_slots.map((s) => (
                        <Button
                          key={`${s.date}-${s.start_time}`}
                          type="button"
                          size="sm"
                          variant="outline"
                          className="bg-card text-foreground hover:bg-primary-soft"
                          onClick={() => void handleCheck(s.date, s.start_time)}
                        >
                          {s.day_label} {s.start_time}–{s.end_time}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </Panel>

      {/* Weekly timetable grid */}
      <div className="grid gap-4 md:grid-cols-5">
        {DAYS.map((day) => {
          const daySlots = slots.filter((s) => s.day_of_week === day.id);
          return (
            <section key={day.id} className="rounded-[14px] border bg-card p-4">
              <h2 className="mb-3 border-b pb-2 text-sm font-semibold">{day.label}</h2>
              {loading ? (
                <p className="text-xs text-muted-foreground">Chargement…</p>
              ) : daySlots.length === 0 ? (
                <p className="text-xs text-muted-foreground">Journée libre</p>
              ) : (
                <ul className="space-y-2.5">
                  {daySlots.map((s) => (
                    <li
                      key={s.id}
                      className={cn(
                        "rounded-[9px] border p-2.5 text-xs",
                        s.slot_type === "exam" && "border-warning bg-warning-soft/70",
                        s.slot_type === "lab" && "border-primary/40 bg-primary-soft/50",
                        s.slot_type === "course" && "bg-muted/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-semibold text-foreground">
                          {s.start_time} – {s.end_time}
                        </span>
                        <button
                          type="button"
                          aria-label="Supprimer ce créneau"
                          onClick={async () => {
                            if (!selectedGroupId) return;
                            try {
                              await djangoTeacherApi.deleteSlot(s.id);
                              toast.success("Créneau supprimé");
                              await loadTimetable(selectedGroupId);
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Erreur.");
                            }
                          }}
                          className="cursor-pointer opacity-60 hover:text-danger-text hover:opacity-100"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      <p className="mt-1 font-medium text-foreground">{s.subject}</p>
                      <p className="mt-0.5 text-muted-foreground">
                        {s.room || "Salle ?"} · {s.teacher_name || "—"}
                      </p>
                      <div className="mt-1.5">
                        <StatusBadge
                          tone={s.slot_type === "exam" ? "warning" : s.slot_type === "lab" ? "primary" : "neutral"}
                        >
                          {slotLabels[s.slot_type] ?? s.slot_type}
                        </StatusBadge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Live tests scheduled for this group */}
      <Panel
        title={`Tests live programmés — ${activeGroup?.name ?? ""}`}
        className="mt-5"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!selectedGroupId || loading}
            onClick={() => selectedGroupId && void loadTimetable(selectedGroupId)}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            Actualiser
          </Button>
        }
      >
        {liveTests.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun test live programmé pour ce groupe pour le moment.
          </p>
        ) : (
          <ul className="divide-y">
            {liveTests.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="font-medium">{t.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {t.subject} · {formatWallClockDateTimeFr(t.scheduled_start_at)} ·{" "}
                    {t.duration_minutes} min
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone="warning">Test live</StatusBadge>
                  <StatusBadge tone={t.status === "published" ? "success" : "neutral"}>
                    {t.status === "published" ? "Publié" : "Brouillon"}
                  </StatusBadge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title="Retirer ce test live"
                    aria-label={`Retirer ${t.title}`}
                    onClick={async () => {
                      if (!selectedGroupId) return;
                      try {
                        await djangoTeacherApi.deleteQuiz(t.id);
                        toast.success("Test live retiré de l’emploi du temps");
                        await loadTimetable(selectedGroupId);
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Suppression impossible.");
                      }
                    }}
                  >
                    <Trash2 className="size-4 text-danger-text" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
