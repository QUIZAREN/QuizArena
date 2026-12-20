import { createFileRoute } from "@tanstack/react-router";

import { DataTable, PageHeader, ProgressBar, StatCard, scoreTone, tdCls, thCls } from "@/components/qa/kit";
import { historiqueEleve } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/fiche-eleve")({
  head: () => seo("Fiche d’un élève", "La moyenne, la tendance, le niveau et l’historique d’un élève."),
  component: FicheEleve,
});

function FicheEleve() {
  return (
    <>
      <PageHeader title="Chloé Lambert" subtitle="5e B · 12 quiz terminés" />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard label="Moyenne" value="86 %" hint="12 points au-dessus de la classe" />
        <StatCard label="Tendance" value="+4 pts" hint="Sur les 5 derniers quiz" />
        <StatCard label="Niveau" value="8" hint="2 450 points" />
      </div>
      <h2 className="mt-8 mb-3 text-base font-semibold">Historique</h2>
      <DataTable>
        <thead>
          <tr>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Date</th>
            <th className={thCls}>Score</th>
            <th className={thCls}>Temps</th>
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
              <td className={`${tdCls} text-muted-foreground`}>{h.temps}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </>
  );
}
