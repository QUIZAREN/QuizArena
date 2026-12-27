import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  Mail,
  MessageSquare,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { PageHeader, Panel, StatCard, tdCls, thCls, DataTable } from "@/components/qa/kit";
import { getAdminDashboardStats } from "@/lib/api/admin-dashboard";
import { ASSESSMENT_TYPE_LABELS } from "@/lib/domain/assessment";
import { toFrenchErrorMessage } from "@/lib/domain/errors";
import { seo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/")({
  head: () =>
    seo(
      "Tableau de bord Admin",
      "Vue d’ensemble en temps réel des utilisateurs, classes, évaluations et messagerie.",
    ),
  component: AdminDashboard,
});

const DAY_OPTIONS: (7 | 30 | 90)[] = [7, 30, 90];

const TYPE_COLORS: Record<string, string> = {
  revision: "var(--chart-3)",
  devoir: "var(--chart-1)",
  test: "var(--chart-2)",
};

function shortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function AdminDashboard() {
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const statsQuery = useQuery({
    queryKey: ["admin", "dashboard", days],
    queryFn: () => getAdminDashboardStats(days),
  });

  const data = statsQuery.data;
  const totals = data?.totals;

  const regChartData = (data?.registration_trends ?? []).map((r) => ({
    ...r,
    label: shortDate(r.date),
  }));

  const actChartData = (data?.activity_trends ?? []).map((a) => ({
    ...a,
    label: shortDate(a.date),
  }));

  const typeChartData = (data?.assessments_by_type ?? []).map((t) => ({
    type: t.type,
    label: ASSESSMENT_TYPE_LABELS[t.type],
    count: t.count,
  }));

  return (
    <>
      <PageHeader
        title="Tableau de bord de la plateforme"
        subtitle="Indicateurs et analyses calculés en direct depuis Supabase."
        actions={
          <div
            role="group"
            aria-label="Période d’analyse"
            className="inline-flex items-center gap-1 rounded-[11px] border bg-card p-1"
          >
            {DAY_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={cn(
                  "cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors",
                  days === d
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {d} jours
              </button>
            ))}
          </div>
        }
      />

      {statsQuery.isLoading ? (
        <div className="space-y-5" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-[14px] border bg-card p-5" />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="h-72 animate-pulse rounded-[14px] border bg-card p-6" />
            <div className="h-72 animate-pulse rounded-[14px] border bg-card p-6" />
          </div>
        </div>
      ) : statsQuery.isError || !totals ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-4 py-3 text-sm text-danger-text"
        >
          {toFrenchErrorMessage(statsQuery.error)}
        </p>
      ) : (
        <div className="space-y-6">
          {/* Main 10 KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Utilisateurs totaux"
              value={String(totals.total_users)}
              hint="Comptes enregistrés"
            />
            <StatCard
              label="Élèves actifs"
              value={String(totals.active_students)}
              hint={`Moyenne : ${totals.avg_student_score} %`}
            />
            <StatCard
              label="Enseignants approuvés"
              value={String(totals.approved_teachers)}
              hint="Comptes validés"
            />
            <StatCard
              label="Enseignants en attente"
              value={String(totals.pending_teachers)}
              hint="À examiner"
            />
            <StatCard
              label="Classes & groupes"
              value={String(totals.total_classes)}
              hint={`${totals.total_subjects} matière${totals.total_subjects > 1 ? "s" : ""}`}
            />
            <StatCard
              label="Matières actives"
              value={String(totals.total_subjects)}
              hint="Modules utilisés"
            />
            <StatCard
              label="Évaluations totales"
              value={String(totals.total_assessments)}
              hint="Révision, Devoir, Test"
            />
            <StatCard
              label="Tentatives remises"
              value={String(totals.completed_attempts)}
              hint={`${totals.expired_attempts} expirée${totals.expired_attempts > 1 ? "s" : ""} · ${totals.in_progress_attempts} en cours`}
            />
            <StatCard
              label="Conversations ouvertes"
              value={String(totals.open_conversations)}
              hint="Messagerie active"
            />
            <StatCard
              label="Messages non lus"
              value={String(totals.unread_messages)}
              hint="En attente de lecture admin"
            />
          </div>

          {/* Charts Row 1 */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title={`Tendances d’inscription (${days} jours)`}>
              {regChartData.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Aucune nouvelle inscription sur les {days} derniers jours.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={regChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="students"
                        name="Élèves"
                        stroke="var(--chart-1)"
                        fill="var(--chart-1)"
                        fillOpacity={0.22}
                      />
                      <Area
                        type="monotone"
                        dataKey="teachers"
                        name="Enseignants"
                        stroke="var(--chart-2)"
                        fill="var(--chart-2)"
                        fillOpacity={0.22}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            <Panel title={`Activité de la plateforme (${days} jours)`}>
              {actChartData.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Aucune activité enregistrée sur les {days} derniers jours.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={actChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="attempts"
                        name="Tentatives"
                        stroke="var(--chart-1)"
                        fill="var(--chart-1)"
                        fillOpacity={0.25}
                      />
                      <Area
                        type="monotone"
                        dataKey="quizzes"
                        name="Quiz créés"
                        stroke="var(--chart-3)"
                        fill="var(--chart-3)"
                        fillOpacity={0.22}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
          </div>

          {/* Charts Row 2 */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Répartition des élèves par classe">
              {data.students_by_class.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Aucune classe créée pour le moment.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.students_by_class}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      />
                      <Bar
                        dataKey="student_count"
                        name="Élèves"
                        fill="var(--chart-1)"
                        radius={[8, 8, 0, 0]}
                      />
                      <Bar
                        dataKey="teacher_count"
                        name="Enseignants"
                        fill="var(--chart-3)"
                        radius={[8, 8, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>

            <Panel title="Répartition des évaluations par type">
              {totals.total_assessments === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  Aucune évaluation créée pour le moment.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={typeChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: 10,
                          fontSize: 13,
                        }}
                      />
                      <Bar dataKey="count" name="Évaluations" radius={[8, 8, 0, 0]}>
                        {typeChartData.map((entry) => (
                          <Cell
                            key={entry.type}
                            fill={TYPE_COLORS[entry.type] ?? "var(--chart-1)"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
          </div>

          {/* Teacher & Student Statistics */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Panel title="Statistiques par enseignant approuvé">
              {data.teacher_stats.length === 0 ? (
                <p className="py-6 text-sm text-muted-foreground">
                  Aucun enseignant approuvé enregistré.
                </p>
              ) : (
                <DataTable minWidth={480}>
                  <thead>
                    <tr>
                      <th className={thCls}>Enseignant</th>
                      <th className={thCls}>Groupes</th>
                      <th className={thCls}>Quiz</th>
                      <th className={thCls}>Copies remises</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.teacher_stats.map((t) => (
                      <tr key={t.teacher_id}>
                        <td className={`${tdCls} font-medium`}>{t.full_name}</td>
                        <td className={`${tdCls} tabular-nums`}>{t.class_count}</td>
                        <td className={`${tdCls} tabular-nums`}>{t.quiz_count}</td>
                        <td className={`${tdCls} tabular-nums`}>{t.submitted_attempts}</td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>

            <Panel title="Synthèse élèves & messagerie">
              <ul className="space-y-3 text-sm">
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Users className="size-4 text-primary" /> Élèves actifs
                  </span>
                  <strong className="tabular-nums">{totals.active_students}</strong>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <CheckCircle2 className="size-4 text-success" /> Moyenne générale
                  </span>
                  <strong className="tabular-nums">{totals.avg_student_score} %</strong>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Activity className="size-4 text-primary" /> Copies remises
                  </span>
                  <strong className="tabular-nums">{totals.completed_attempts}</strong>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Clock className="size-4 text-warning" /> En cours / Expirées
                  </span>
                  <strong className="tabular-nums">
                    {totals.in_progress_attempts} / {totals.expired_attempts}
                  </strong>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <MessageSquare className="size-4 text-primary" /> Conversations ouvertes
                  </span>
                  <strong className="tabular-nums">{totals.open_conversations}</strong>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-[10px] border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Mail className="size-4 text-warning" /> Messages non lus
                  </span>
                  <strong className="tabular-nums">{totals.unread_messages}</strong>
                </li>
                <li className="hidden">
                  <BookOpen /> <FileText /> <GraduationCap /> <ShieldCheck />
                </li>
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
