import type { LeaderboardRow } from "@/lib/api/analytics";
import { cn } from "@/lib/utils";
import { DataTable, StatusBadge, tdCls, thCls } from "./kit";

export function Leaderboard({
  rows,
  emptyMessage = "Aucun résultat classé pour le moment.",
}: {
  rows: readonly LeaderboardRow[];
  emptyMessage?: string;
}) {
  return (
    <DataTable minWidth={560}>
      <thead>
        <tr>
          <th className={thCls}>Rang</th>
          <th className={thCls}>Élève</th>
          <th className={thCls}>Niveau</th>
          <th className={thCls}>Points</th>
          <th className={thCls}>Moyenne</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.student_id} className={cn(c.is_current_user && "bg-primary-soft")}>
            <td className={`${tdCls} font-semibold tabular-nums`}>{c.rank}</td>
            <td className={`${tdCls} font-medium`}>
              {c.is_current_user ? (
                <span className="inline-flex items-center gap-2">
                  Vous <StatusBadge tone="primary">{c.full_name}</StatusBadge>
                </span>
              ) : (
                c.full_name
              )}
            </td>
            <td className={`${tdCls} tabular-nums`}>Niveau {c.level}</td>
            <td className={`${tdCls} tabular-nums`}>
              {c.total_earned_points.toLocaleString("fr-FR")}
            </td>
            <td className={`${tdCls} tabular-nums`}>{c.average_score} %</td>
          </tr>
        ))}
        {rows.length === 0 ? (
          <tr>
            <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
              {emptyMessage}
            </td>
          </tr>
        ) : null}
      </tbody>
    </DataTable>
  );
}
