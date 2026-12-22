import type { LeaderboardRow } from "@/lib/api/analytics";
import { useI18n } from "@/lib/i18n/i18n-context";
import { cn } from "@/lib/utils";
import { DataTable, StatusBadge, tdCls, thCls } from "./kit";

export function Leaderboard({
  rows,
  emptyMessage,
}: {
  rows: readonly LeaderboardRow[];
  emptyMessage?: string;
}) {
  const { dict, dateLocale } = useI18n();
  return (
    <DataTable minWidth={560}>
      <thead>
        <tr>
          <th className={thCls}>{dict.performances.colRank}</th>
          <th className={thCls}>{dict.performances.colStudent}</th>
          <th className={thCls}>{dict.performances.colLevel}</th>
          <th className={thCls}>{dict.performances.colPoints}</th>
          <th className={thCls}>{dict.performances.colAverage}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.student_id} className={cn(c.is_current_user && "bg-primary-soft")}>
            <td className={`${tdCls} font-semibold tabular-nums`}>{c.rank}</td>
            <td className={`${tdCls} font-medium`}>
              {c.is_current_user ? (
                <span className="inline-flex items-center gap-2">
                  {dict.performances.you} <StatusBadge tone="primary">{c.full_name}</StatusBadge>
                </span>
              ) : (
                c.full_name
              )}
            </td>
            <td className={`${tdCls} tabular-nums`}>
              {dict.common.level} {c.level}
            </td>
            <td className={`${tdCls} tabular-nums`}>
              {c.total_earned_points.toLocaleString(dateLocale)}
            </td>
            <td className={`${tdCls} tabular-nums`}>{c.average_score} %</td>
          </tr>
        ))}
        {rows.length === 0 ? (
          <tr>
            <td colSpan={5} className={`${tdCls} py-10 text-center text-muted-foreground`}>
              {emptyMessage ?? dict.performances.emptyLeaderboard}
            </td>
          </tr>
        ) : null}
      </tbody>
    </DataTable>
  );
}
