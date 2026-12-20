import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { DataTable, FilterPills, PageHeader, StatusBadge, tdCls, thCls, type Tone } from "@/components/qa/kit";
import { banque } from "@/data/sample";
import { searchText } from "@/lib/search";
import { seo } from "@/lib/seo";

type BankSearch = { matiere?: string; q?: string };

export const Route = createFileRoute("/enseignant/banque")({
  validateSearch: (search: Record<string, unknown>): BankSearch => {
    const out: BankSearch = {};
    const matiere = searchText(search["matiere"]);
    const q = searchText(search["q"]);
    if (matiere) out.matiere = matiere;
    if (q) out.q = q;
    return out;
  },
  head: () => seo("Banque de questions", "Toutes vos questions, classées par matière, difficulté et source."),
  component: Banque,
});

const subjects = ["Toutes", ...Array.from(new Set(banque.map((b) => b.matiere)))];
const difficultyTone: Record<string, Tone> = { Facile: "success", Moyen: "warning", Difficile: "danger" };

function Banque() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const matiere = search.matiere ?? "Toutes";
  const q = search.q ?? "";

  const update = (nextMatiere: string, nextQ: string) => {
    const next: BankSearch = {};
    if (nextMatiere !== "Toutes") next.matiere = nextMatiere;
    if (nextQ) next.q = nextQ;
    void navigate({ to: ".", search: next, replace: true });
  };

  const needle = q.trim().toLowerCase();
  const rows = banque.filter(
    (b) =>
      (matiere === "Toutes" || b.matiere === matiere) &&
      (!needle || `${b.question} ${b.reponse}`.toLowerCase().includes(needle)),
  );

  return (
    <>
      <PageHeader title="Banque de questions" subtitle="126 questions réutilisables dans vos quiz." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterPills label="Filtrer par matière" options={subjects} value={matiere} onChange={(v) => update(v, q)} />
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Rechercher une question"
            placeholder="Rechercher une question"
            className="pl-9"
            value={q}
            onChange={(e) => update(matiere, e.target.value)}
          />
        </div>
      </div>
      <DataTable minWidth={720}>
        <thead>
          <tr>
            <th className={thCls}>Question</th>
            <th className={thCls}>Matière</th>
            <th className={thCls}>Difficulté</th>
            <th className={thCls}>Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.question}>
              <td className={tdCls}>
                <span className="block font-medium">{b.question}</span>
                <span className="block text-sm text-muted-foreground">Réponse : {b.reponse}</span>
              </td>
              <td className={tdCls}>{b.matiere}</td>
              <td className={tdCls}>
                <StatusBadge tone={difficultyTone[b.difficulte] ?? "neutral"}>{b.difficulte}</StatusBadge>
              </td>
              <td className={`${tdCls} text-muted-foreground`}>{b.source}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className={`${tdCls} py-10 text-center text-muted-foreground`}>
                Aucune question ne correspond à votre recherche.
              </td>
            </tr>
          ) : null}
        </tbody>
      </DataTable>
    </>
  );
}
