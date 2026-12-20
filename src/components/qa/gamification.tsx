import { Award, Flame, Zap } from "lucide-react";

import { classement, defis, succes } from "@/data/sample";
import { cn } from "@/lib/utils";
import { DataTable, Panel, ProgressBar, StatusBadge, tdCls, thCls } from "./kit";

export function Leaderboard({ highlight }: { highlight: string | null }) {
  return (
    <DataTable minWidth={520}>
      <thead>
        <tr>
          <th className={thCls}>Rang</th>
          <th className={thCls}>Élève</th>
          <th className={thCls}>Points</th>
          <th className={thCls}>Moyenne</th>
        </tr>
      </thead>
      <tbody>
        {classement.map((c) => {
          const me = c.nom === highlight;
          return (
            <tr key={c.nom} className={cn(me && "bg-primary-soft")}>
              <td className={`${tdCls} font-semibold tabular-nums`}>{c.rang}</td>
              <td className={`${tdCls} font-medium`}>
                {me ? (
                  <span className="inline-flex items-center gap-2">
                    Vous <StatusBadge tone="primary">{c.nom}</StatusBadge>
                  </span>
                ) : (
                  c.nom
                )}
              </td>
              <td className={`${tdCls} tabular-nums`}>{c.points.toLocaleString("fr-FR")}</td>
              <td className={`${tdCls} tabular-nums`}>{c.moyenne} %</td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

const icons = [Flame, Award, Zap];

export function BadgeCards({ personal }: { personal: boolean }) {
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      {succes.map((s, i) => {
        const Icon = icons[i] ?? Award;
        return (
          <div key={s.titre} className="rounded-[14px] border bg-card p-6">
            <span className="flex size-11 items-center justify-center rounded-full bg-warning-soft text-warning-text">
              <Icon className="size-5" />
            </span>
            <h3 className="mt-4 font-semibold">{s.titre}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
            <p className="mt-3 text-sm font-medium text-success-text">{personal ? "Obtenu" : s.detail}</p>
          </div>
        );
      })}
    </div>
  );
}

export function DailyChallenges({ title }: { title: string }) {
  return (
    <Panel title={title}>
      <ul className="space-y-4">
        {defis.map((d) => (
          <li key={d.titre}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-medium">{d.titre}</span>
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {d.fait} / {d.total}
              </span>
            </div>
            <ProgressBar
              value={(d.fait / d.total) * 100}
              tone={d.fait >= d.total ? "success" : "primary"}
              label={d.titre}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
