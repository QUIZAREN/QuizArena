import { createFileRoute, Link } from "@tanstack/react-router";
import { BarChart3, BookOpen, Clock, FilePenLine, GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Logo } from "@/components/qa/kit";
import { LanguageToggle } from "@/components/qa/language-toggle";
import { ThemeToggle } from "@/components/qa/theme-toggle";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () =>
    seo(
      "QuizArena — Online quizzes for schools",
      "Create, publish, and analyze classroom quizzes. Students practice, take tests, and track progress.",
    ),
  component: Index,
});

function Index() {
  const { dict } = useI18n();

  const roles = [
    {
      role: "enseignant",
      icon: GraduationCap,
      title: dict.landing.teacherCardTitle,
      text: dict.landing.teacherCardText,
    },
    {
      role: "eleve",
      icon: BookOpen,
      title: dict.landing.studentCardTitle,
      text: dict.landing.studentCardText,
    },
  ] as const;

  const features = [
    {
      icon: FilePenLine,
      title: dict.landing.feature1Title,
      text: dict.landing.feature1Text,
    },
    {
      icon: Clock,
      title: dict.landing.feature2Title,
      text: dict.landing.feature2Text,
    },
    {
      icon: BarChart3,
      title: dict.landing.feature3Title,
      text: dict.landing.feature3Text,
    },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b bg-sidebar">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-3 px-4 md:px-10">
          <Logo />
          <div className="flex items-center gap-2">
            <LanguageToggle variant="compact" />
            <ThemeToggle variant="icon" />
            <Button asChild variant="outline" className="hidden sm:inline-flex">
              <Link to="/" hash="roles">
                {dict.landing.signIn}
              </Link>
            </Button>
            <Button asChild>
              <Link to="/" hash="roles">
                {dict.landing.createAccount}
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 md:px-10">
        <section className="py-12 text-center md:py-20">
          <h1 className="mx-auto max-w-3xl text-[34px] leading-[1.1] font-bold tracking-tight text-balance md:text-[52px]">
            {dict.landing.heroTitle}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[17px] text-muted-foreground">
            {dict.landing.heroSubtitle}
          </p>

          <div id="roles" className="mt-10 grid scroll-mt-6 gap-5 text-left md:grid-cols-2">
            {roles.map((r, i) => (
              <div
                key={r.role}
                className="rounded-[18px] border bg-card p-6 shadow-[0_6px_24px_-14px_rgba(32,51,84,0.14)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 md:p-8"
              >
                <span
                  className={
                    i === 0
                      ? "flex size-12 items-center justify-center rounded-[12px] bg-surface-tint-1 text-primary-text"
                      : "flex size-12 items-center justify-center rounded-[12px] bg-surface-tint-3 text-primary-text"
                  }
                >
                  <r.icon className="size-6" strokeWidth={1.75} />
                </span>
                <h2 className="mt-5 text-xl font-bold tracking-tight">{r.title}</h2>
                <p className="mt-2 text-muted-foreground">{r.text}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to="/connexion/$role" params={{ role: r.role }}>
                      {dict.landing.signIn}
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/inscription/$role" params={{ role: r.role }}>
                      {dict.landing.signUp}
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-5 pb-16 md:grid-cols-3" aria-label="Features">
          {features.map((f) => (
            <div
              key={f.title}
              className="rounded-[16px] border bg-card p-6 shadow-[0_4px_16px_-10px_rgba(32,51,84,0.1)]"
            >
              <span className="flex size-10 items-center justify-center rounded-[10px] bg-surface-tint-2 text-primary-text">
                <f.icon className="size-5" strokeWidth={1.75} />
              </span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t bg-sidebar">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-muted-foreground md:px-10">
          <span>{dict.landing.footerRights}</span>
          <div className="flex items-center gap-4">
            <span>{dict.landing.tagline}</span>
            <Link
              to="/connexion/$role"
              params={{ role: "admin" }}
              className="hover:text-foreground hover:underline"
            >
              {dict.landing.adminLink}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
