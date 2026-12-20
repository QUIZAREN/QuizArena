import { createFileRoute } from "@tanstack/react-router";

import { BadgeCards, DailyChallenges, Leaderboard } from "@/components/qa/gamification";
import { DataTable, PageHeader, ProgressBar, scoreTone, tdCls, thCls } from "@/components/qa/kit";
import { historiqueEleve } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/performances")({
  head: () => seo("Mes performances", "Votre historique, votre place au classement, vos badges et vos défis du jour."),
  component: Performances,
});

function Performances() {
  return (
    <>
      <PageHeader title="Mes performances" subtitle="Moyenne de 86 % sur 12 quiz" />
      <h2 className="mb-3 text-base font-semibold">Mon historique</h2>
      <DataTable minWidth={560}>
        <thead>
          <tr>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Date</th>
            <th className={thCls}>Score</th>
          </tr>
        </thead>
        <tbody>
          {historiqueEleve.map((h) => (
            <tr key={h.quiz}>
              <td className={`${tdCls} font-medium`}>{h.quiz}</td>
              <td className={`${tdCls} text-muted-foreground`}>{h.date}</td>
              <td className={tdCls}>
                <div className="flex items-center gap-3">
                  <span className="w-12 shrink-0 font-medium tabular-nums">{h.score} %</span>
                  <div className="w-28">
                    <ProgressBar value={h.score} tone={scoreTone(h.score)} label={`Score : ${h.quiz}`} />
                  </div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <h2 className="mt-8 mb-3 text-base font-semibold">Classement de la classe</h2>
      <Leaderboard highlight="Chloé Lambert" />
      <h2 className="mt-8 mb-3 text-base font-semibold">Mes badges</h2>
      <BadgeCards personal />
      <div className="mt-5">
        <DailyChallenges title="Défis du jour" />
      </div>
    </>
  );
}
