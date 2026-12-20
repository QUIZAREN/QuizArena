import { createFileRoute, Link } from "@tanstack/react-router";

import { DataTable, PageHeader, ProgressBar, scoreTone, tdCls, thCls } from "@/components/qa/kit";
import { resultats } from "@/data/sample";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/resultats-eleves")({
  head: () => seo("Résultats des élèves", "Le score et le temps de chaque élève, quiz par quiz."),
  component: ResultatsEleves,
});

function ResultatsEleves() {
  return (
    <>
      <PageHeader title="Résultats des élèves" subtitle="Les 10 dernières copies de la classe de 5e B." />
      <DataTable minWidth={720}>
        <thead>
          <tr>
            <th className={thCls}>Élève</th>
            <th className={thCls}>Quiz</th>
            <th className={thCls}>Score</th>
            <th className={thCls}>Temps</th>
          </tr>
        </thead>
        <tbody>
          {resultats.map((r) => (
            <tr key={r.eleve}>
              <td className={tdCls}>
                <Link to="/enseignant/fiche-eleve" className="font-medium hover:text-primary-text hover:underline">
                  {r.eleve}
                </Link>
              </td>
              <td className={`${tdCls} text-muted-foreground`}>{r.quiz}</td>
              <td className={tdCls}>
                <div className="flex items-center gap-3">
                  <span className="w-12 shrink-0 font-medium tabular-nums">{r.score} %</span>
                  <div className="w-32">
                    <ProgressBar value={r.score} tone={scoreTone(r.score)} label={`Score de ${r.eleve}`} />
                  </div>
                </div>
              </td>
              <td className={`${tdCls} text-muted-foreground tabular-nums`}>{r.temps}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </>
  );
}
