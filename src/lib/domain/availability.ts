import type { ClassScheduleData } from "@/lib/api/timetable";

export interface GroupAvailability {
  group: { id: string; name: string };
  available: boolean;
  conflicts: { title: string; start_time: string; end_time: string; detail: string }[];
}

const MINUTE = 60_000;
const hhmm = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Date et heure locales : "2026-12-27" + "09:30"
const at = (date: string, time: string) => new Date(`${date}T${time.slice(0, 5)}`).getTime();

export function checkGroupAvailability(
  group: { id: string; name: string },
  schedule: ClassScheduleData | undefined,
  startLocal: string, // valeur d'un champ datetime-local
  durationMinutes: number,
  excludeQuizId?: string,
): GroupAvailability {
  const date = startLocal.slice(0, 10);
  const start = new Date(startLocal).getTime();
  const end = start + durationMinutes * MINUTE;
  const day = new Date(start).getDay() + 1; // Dimanche = 1, comme la page Emploi du temps
  const overlaps = (s: number, e: number) => start < e && s < end;

  const slots = (schedule?.slots ?? [])
    .filter((s) => s.day_of_week === day && overlaps(at(date, s.start_time), at(date, s.end_time)))
    .map((s) => ({
      title: s.subject,
      start_time: s.start_time.slice(0, 5),
      end_time: s.end_time.slice(0, 5),
      detail: s.teacher_name || "Créneau planifié",
    }));

  const tests = (schedule?.liveTests ?? []).flatMap((t) => {
    if (t.id === excludeQuizId || t.status === "archived") return [];
    const s = new Date(t.scheduled_start_at).getTime();
    const e = s + t.duration_minutes * MINUTE;
    if (!overlaps(s, e)) return [];
    return [
      {
        title: `Test live : ${t.title}`,
        start_time: hhmm(new Date(s)),
        end_time: hhmm(new Date(e)),
        detail: t.subject,
      },
    ];
  });

  const conflicts = [...slots, ...tests];
  return { group, available: conflicts.length === 0, conflicts };
}

/** Horaires du même jour (08:00–18:00) libres pour tous les groupes. */
export function suggestFreeTimes(
  groups: { id: string; name: string }[],
  schedules: Record<string, ClassScheduleData>,
  startLocal: string,
  durationMinutes: number,
  excludeQuizId?: string,
): string[] {
  const date = startLocal.slice(0, 10);
  const free: string[] = [];
  for (let m = 8 * 60; m + durationMinutes <= 18 * 60 && free.length < 5; m += 30) {
    const candidate = `${date}T${hhmm(new Date(2000, 0, 1, 0, m))}`;
    if (new Date(candidate).getTime() < Date.now()) continue;
    const ok = groups.every(
      (g) =>
        checkGroupAvailability(g, schedules[g.id], candidate, durationMinutes, excludeQuizId)
          .available,
    );
    if (ok) free.push(candidate);
  }
  return free;
}