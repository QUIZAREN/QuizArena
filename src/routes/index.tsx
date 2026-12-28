import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BarChart3, Clock, FilePenLine, Sparkles } from "lucide-react";

import { ArenaLogo, ArenaPage, ghostBtn, primaryBtn } from "@/components/qa/arena";
import { ThemeToggle } from "@/components/qa/theme-toggle";
import { LanguageToggle } from "@/components/qa/language-toggle";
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
  // New texts for this design: move them into your i18n dictionaries when you can.
  const fr = /connect/i.test(dict.landing.signIn);
  const t = fr
    ? {
        nav: ["Fonctionnalités", "Enseignants", "Élèves"],
        badge: "La plateforme de quiz en ligne",
        title: ["Des quiz clairs,", "pour toute la classe."],
        subtitle:
          "Créez, configurez et analysez vos quiz en quelques clics depuis un espace coloré et dynamique.",
        discover: "Découvrir la plateforme",
        points: ["Évaluations instantanées", "Utilisation simple", "100% en ligne"],
      }
    : {
        nav: ["Features", "Teachers", "Students"],
        badge: "The online quiz platform",
        title: ["Clear quizzes,", "for the whole class."],
        subtitle:
          "Create, set up and analyze your quizzes in a few clicks from a colorful, lively space.",
        discover: "Discover the platform",
        points: ["Instant assessments", "Easy to use", "100% online"],
      };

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

  const card =
    "rounded-[16px] border border-[#e3e6f0] dark:border-[#273049] bg-white dark:bg-[#141a2b] p-6";

  return (
    <ArenaPage>
      <header className="border-b border-[#e3e6f0] dark:border-[#232b40] bg-white dark:bg-[#101627]">
        <div className="mx-auto flex h-[70px] max-w-[1120px] items-center justify-between gap-3 px-4 md:px-6">
          <ArenaLogo />
          <nav className="hidden gap-8 text-sm text-[#5d667d] dark:text-[#9aa3b8] lg:flex">
            <Link to="/" hash="features" className="hover:text-[#141a2b] dark:hover:text-white">
              {t.nav[0]}
            </Link>
            <Link
              to="/inscription/$role"
              params={{ role: "enseignant" }}
              className="hover:text-[#141a2b] dark:hover:text-white"
            >
              {t.nav[1]}
            </Link>
            <Link
              to="/inscription/$role"
              params={{ role: "eleve" }}
              className="hover:text-[#141a2b] dark:hover:text-white"
            >
              {t.nav[2]}
            </Link>
          </nav>
          <div className="flex items-center gap-3">
            <LanguageToggle variant="compact" />
            <ThemeToggle variant="icon" />
            <Link
              to="/connexion/$role"
              params={{ role: "enseignant" }}
              className="hidden text-sm sm:block text-[#5d667d] dark:text-[#9aa3b8] hover:text-[#141a2b] dark:hover:text-white"
            >
              {dict.landing.signIn}
            </Link>
            <Link
              to="/inscription/$role"
              params={{ role: "enseignant" }}
              className={`${primaryBtn} !px-4 !py-2.5`}
            >
              {dict.landing.createAccount}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 md:px-6">
        <section className="grid items-center gap-8 py-14 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#b56bff] bg-gradient-to-r from-[#6b3df5] to-[#a63cf5] px-4 py-1.5 text-[13px] font-semibold text-white uppercase">
              <Sparkles className="size-3.5" />
              {t.badge}
            </span>
            <h1 className="mt-6 text-[36px] leading-[1.08] font-bold tracking-tight md:text-[52px]">
              <span className="block bg-gradient-to-r from-[#9b2cff] to-[#3b8cff] bg-clip-text text-transparent">
                QuizArena
              </span>
              {t.title[0]}
              <br />
              {t.title[1]}
            </h1>
            <p className="mt-5 max-w-[520px] text-[17px] leading-relaxed text-[#5d667d] dark:text-[#9aa3b8]">
              {t.subtitle}
            </p>
            <Link to="/" hash="features" className={`${ghostBtn} mt-8`}>
              {t.discover}
              <ArrowRight className="ml-2 size-4" />
            </Link>
            <ul className="mt-8 flex flex-wrap gap-x-7 gap-y-2 text-sm text-[#5d667d] dark:text-[#9aa3b8]">
              {t.points.map((p) => (
                <li key={p} className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-[#9b5cff]" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <img
            src="/quizarena-hero.webp"
            alt=""
            width={500}
            height={450}
            className="mx-auto w-full max-w-[520px] [mask-image:radial-gradient(closest-side,black_75%,transparent)]"
          />
        </section>

        <section id="features" className="grid scroll-mt-6 gap-5 pb-16 md:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className={card}>
              <f.icon className="size-6 text-[#4f9cff]" strokeWidth={1.75} />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-[#5d667d] dark:text-[#9aa3b8]">{f.text}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t border-[#e3e6f0] dark:border-[#232b40] bg-white dark:bg-[#101627]">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-[#5d667d] dark:text-[#9aa3b8] md:px-10">
          <span>{dict.landing.footerRights}</span>
          <div className="flex items-center gap-4">
            <span>{dict.landing.tagline}</span>
            <Link
              to="/connexion/$role"
              params={{ role: "admin" }}
              className="hover:text-[#141a2b] dark:hover:text-white hover:underline"
            >
              {dict.landing.adminLink}
            </Link>
          </div>
        </div>
      </footer>
    </ArenaPage>
  );
}
