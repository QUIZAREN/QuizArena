import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, BookOpen, GraduationCap, PencilLine, Timer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Logo } from "@/components/qa/kit";
import { ThemeToggle } from "@/components/qa/theme-toggle";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () =>
    seo(
      "Quiz en ligne pour les écoles",
      "Créez, publiez et analysez vos quiz en classe. Les élèves passent les quiz, révisent et suivent leurs progrès.",
    ),
  component: Index,
});

const roles = [
  {
    role: "enseignant",
    icon: GraduationCap,
    title: "Je suis enseignant",
    text: "Créez vos quiz, publiez-les pour vos classes et analysez les résultats en un coup d’œil.",
  },
  {
    role: "eleve",
    icon: BookOpen,
    title: "Je suis élève",
    text: "Passez vos quiz, révisez à votre rythme et suivez vos progrès semaine après semaine.",
  },
] as const;

const features = [
  {
    icon: PencilLine,
    title: "Création de quiz",
    text: "Rédigez vos questions, importez-les ou piochez dans la banque de questions.",
  },
  {
    icon: Timer,
    title: "Passage de quiz avec minuteur",
    text: "Un écran calme, un compte à rebours clair et une carte des questions.",
  },
  {
    icon: BarChart3,
    title: "Résultats et analyses",
    text: "Moyennes, questions difficiles et élèves à accompagner, sans tableur.",
  },
];

function Index() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-[1100px] items-center justify-between gap-3 px-4 md:px-10">
          <Logo />
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <Button asChild variant="outline" className="hidden sm:inline-flex">
              <Link to="/" hash="roles">
                Se connecter
              </Link>
            </Button>
            <Button asChild>
              <Link to="/" hash="roles">
                Créer un compte
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 md:px-10">
        <section className="py-12 text-center md:py-20">
          <h1 className="mx-auto max-w-3xl text-[34px] leading-[1.1] font-bold tracking-tight text-balance md:text-[52px]">
            Des quiz clairs, pour toute la classe
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[17px] text-muted-foreground">
            QuizArena aide les enseignants à créer et analyser leurs quiz, et les élèves à réviser
            sereinement.
          </p>

          <div id="roles" className="mt-10 grid scroll-mt-6 gap-5 text-left md:grid-cols-2">
            {roles.map((r) => (
              <div key={r.role} className="rounded-[14px] border bg-card p-6 md:p-8">
                <span className="flex size-12 items-center justify-center rounded-[12px] bg-primary-soft text-primary-text">
                  <r.icon className="size-6" />
                </span>
                <h2 className="mt-5 text-xl font-bold tracking-tight">{r.title}</h2>
                <p className="mt-2 text-muted-foreground">{r.text}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to="/connexion/$role" params={{ role: r.role }}>
                      Se connecter
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/inscription/$role" params={{ role: r.role }}>
                      S’inscrire
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-5 pb-16 md:grid-cols-3" aria-label="Fonctionnalités">
          {features.map((f) => (
            <div key={f.title} className="rounded-[14px] border bg-card p-6">
              <f.icon className="size-5 text-primary-text" />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-muted-foreground md:px-10">
          <span>© 2026 QuizArena</span>
          <div className="flex items-center gap-4">
            <span>La plateforme de quiz pour les écoles</span>
            <Link
              to="/connexion/$role"
              params={{ role: "admin" }}
              className="hover:text-foreground hover:underline"
            >
              Administration
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
