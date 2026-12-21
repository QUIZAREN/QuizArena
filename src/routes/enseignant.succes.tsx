import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { DataTable, PageHeader, Panel, ProgressBar, tdCls, thCls } from "@/components/qa/kit";
import { getLeaderboard } from "@/lib/api/analytics";
import { useAuth } from "@/lib/auth/auth-context";
import { computeLevelProgress, POINTS_PER_LEVEL } from "@/lib/domain/assessment";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/succes")({
  head: () =>
    seo(
      "Niveaux et progression",
      "Progression des élèves selon la règle confirmée de 100 points gagnés par niveau.",
    ),
  component: Succes,
});

function Succes() {
  const { profile } = useAuth();
  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", "teacher", "all"],
    queryFn: () => getLeaderboard(null),
    enabled: Boolean(profile?.id),
  });

  const rows = leaderboardQuery.data ?? [];

  return (
    <>
      <PageHeader
        title="Niveaux et progression"
        subtitle={`Règle de progression : ${POINTS_PER_LEVEL} points gagnés cumulés par niveau.`}
      />
      <Panel className="mb-5">
        <p className="text-sm text-muted-foreground">
          Aucun badge ou défi supplémentaire n’est activé tant que leurs règles métier ne sont pas
          définies. La progression ci-dessous reflète uniquement les points réellement gagnés lors
          des évaluations remises et corrigées côté serveur.
        </p>
      </Panel>
      {leaderboardQuery.isLoading ? (
        <div className="flex items-center gap-2 py-12 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Chargement de la progression…
        </div>
      ) : (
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
                  <td className={`${tdCls} font-medium`}>{s.full_name}</td>
                  <td className={`${tdCls} tabular-nums`}>
                    {s.total_earned_points.toLocaleString("fr-FR")}
                  </td>
                  <td className={`${tdCls} font-semibold tabular-nums`}>Niveau {info.level}</td>
                  <td className={tdCls}>
                    <div className="flex items-center gap-3">
                      <div className="w-36">
                        <ProgressBar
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
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                  Aucun élève classé pour le moment.
                </td>
              </tr>
            ) : null}
          </tbody>
        </DataTable>
      )}
    </>
  );
}
