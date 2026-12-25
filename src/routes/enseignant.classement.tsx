import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, Medal, Trophy } from "lucide-react";

import { Leaderboard } from "@/components/qa/gamification";
import {
  DataTable,
  Panel,
  SelectField,
  StatusBadge,
  tdCls,
  thCls,
} from "@/components/qa/kit";
import { AnimatedProgressBar, StatsEmptyState, StatsSkeletonGrid } from "@/components/qa/stats-ui";
import { TeacherHero } from "@/components/qa/teacher-fx";
import { getLeaderboard } from "@/lib/api/analytics";
import { listTeacherClasses } from "@/lib/api/classes";
import { useAuth } from "@/lib/auth/auth-context";
import { computeLevelProgress, POINTS_PER_LEVEL } from "@/lib/domain/assessment";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/classement")({
  head: () =>
    seo(
      "Classement et distinctions",
      "Classement des élèves, niveaux et progression (100 points gagnés par niveau).",
    ),
  component: Classement,
});

function Classement() {
  const { profile } = useAuth();
  const [className, setClassName] = useState("Toutes mes classes");

  const classesQuery = useQuery({
    queryKey: ["teacher", "classes", profile?.id],
    queryFn: () => listTeacherClasses(profile!.id),
    enabled: Boolean(profile?.id),
  });

  const classes = classesQuery.data ?? [];
  const selectedClass = classes.find((c) => c.name === className) ?? null;

  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", "teacher", selectedClass?.id ?? "all"],
    queryFn: () => getLeaderboard(selectedClass?.id ?? null),
    enabled: Boolean(profile?.id),
  });

  const rows = leaderboardQuery.data ?? [];
  const podium = rows.slice(0, 3);

  return (
    <>
      <TeacherHero
        icon={Trophy}
        accent="amber"
        eyebrow="Palmarès"
        title="Classement et distinctions"
        subtitle={`Mis à jour automatiquement après chaque quiz remis (${POINTS_PER_LEVEL} pts / niveau).`}
      />
      {classes.length > 0 ? (
        <div className="mb-5 max-w-sm">
          <SelectField
            id="class-filter"
            label="Classe"
            value={className}
            onValueChange={setClassName}
            options={["Toutes mes classes", ...classes.map((c) => c.name)]}
          />
        </div>
      ) : null}

      {leaderboardQuery.isLoading ? (
        <StatsSkeletonGrid cards={3} />
      ) : rows.length === 0 ? (
        <StatsEmptyState
          title="Aucun élève classé pour le moment"
          description="Le classement et les niveaux apparaîtront dès que les élèves auront remis au moins une évaluation notée."
        />
      ) : (
        <div className="space-y-6">
          {podium.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {podium.map((student, idx) => (
                <Link
                  key={student.student_id}
                  to="/enseignant/fiche-eleve"
                  search={{ studentId: student.student_id }}
                  style={{ animationDelay: `${idx * 70}ms` }}
                  className="qa-fade-up qa-card-hover block rounded-[14px] border bg-gradient-to-br from-card via-card to-primary-soft/25 p-5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge tone={idx === 0 ? "primary" : idx === 1 ? "success" : "neutral"}>
                      <Medal className="mr-1 size-3.5" /> #{student.rank}
                    </StatusBadge>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-text">
                      <Trophy className="size-3.5" /> Niveau {student.level}
                    </span>
                  </div>
                  <p className="mt-3 truncate text-lg font-bold tracking-tight">
                    {student.full_name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                    {student.total_earned_points.toLocaleString("fr-FR")} pts · Moyenne{" "}
                    {student.average_score} %
                  </p>
                </Link>
              ))}
            </div>
          ) : null}

          <Leaderboard rows={rows} />

          <Panel
            title="Niveaux et progression"
            className="qa-fade-up"
            action={
              <StatusBadge tone="primary">
                <Award className="mr-1 size-3.5" /> {POINTS_PER_LEVEL} pts / niveau
              </StatusBadge>
            }
          >
            <p className="mb-4 text-sm text-muted-foreground">
              La progression reflète uniquement les points réellement gagnés lors des évaluations
              remises et corrigées côté serveur.
            </p>
            <DataTable minWidth={620}>
              <thead>
                <tr>
                  <th className={thCls}>Élève</th>
                  <th className={thCls}>Points gagnés</th>
                  <th className={thCls}>Niveau</th>
                  <th className={thCls}>Progression vers le niveau suivant</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const info = computeLevelProgress(s.total_earned_points);
                  return (
                    <tr key={s.student_id}>
                      <td className={`${tdCls} font-medium`}>
                        <Link
                          to="/enseignant/fiche-eleve"
                          search={{ studentId: s.student_id }}
                          className="hover:text-primary-text hover:underline"
                        >
                          {s.full_name}
                        </Link>
                      </td>
                      <td className={`${tdCls} tabular-nums`}>
                        {s.total_earned_points.toLocaleString("fr-FR")}
                      </td>
                      <td className={`${tdCls} font-semibold tabular-nums`}>Niveau {info.level}</td>
                      <td className={tdCls}>
                        <div className="flex items-center gap-3">
                          <div className="w-36">
                            <AnimatedProgressBar
                              value={info.progressPercent}
                              label={`Progression de ${s.full_name}`}
                            />
                          </div>
                          <span className="text-sm text-muted-foreground tabular-nums">
                            {info.pointsInCurrentLevel} / {POINTS_PER_LEVEL}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Panel>
        </div>
      )}
    </>
  );
}
