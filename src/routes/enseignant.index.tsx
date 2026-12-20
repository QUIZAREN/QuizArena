import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PageHeader, Panel, StatCard } from "@/components/qa/kit";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/enseignant/")({
  head: () => seo("Accueil enseignant", "Vue d’ensemble de vos quiz, de votre banque de questions et de vos brouillons."),
  component: Accueil,
});

const shortcuts = [
  { to: "/enseignant/nouveau-quiz", label: "Créer un nouveau quiz", hint: "Détails, calendrier et notation en 3 étapes" },
  { to: "/enseignant/importer", label: "Importer des questions", hint: "Depuis un fichier CSV ou JSON" },
  { to: "/enseignant/pdf", label: "Générer des questions depuis un PDF", hint: "À partir d’un cours ou d’un chapitre" },
  { to: "/enseignant/resultats", label: "Voir les résultats de la classe", hint: "Moyenne, réalisation et élèves à surveiller" },
] as const;

function Accueil() {
  return (
    <>
      <PageHeader title="Bonjour, Marie" subtitle="Voici où en sont vos quiz cette semaine." />
      <div className="grid gap-5 sm:grid-cols-3">
        <StatCard label="Quiz" value="8" hint="dont 4 publiés" />
        <StatCard label="Questions dans la banque" value="126" hint="+12 ce mois-ci" />
        <StatCard label="Brouillons à terminer" value="2" hint="La photosynthèse, Present perfect" />
      </div>
      <Panel title="Raccourcis" className="mt-5">
        <ul className="grid gap-3 sm:grid-cols-2">
          {shortcuts.map((s) => (
            <li key={s.to}>
              <Link
                to={s.to}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[9px] border px-4 py-3 transition-colors hover:border-primary hover:bg-primary-soft/40"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{s.label}</span>
                  <span className="block text-sm text-muted-foreground">{s.hint}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
