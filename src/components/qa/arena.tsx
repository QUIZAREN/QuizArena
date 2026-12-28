import type { ComponentProps, ReactNode } from "react";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, GraduationCap, type LucideIcon } from "lucide-react";

import { Logo } from "@/components/qa/kit";
import { LanguageToggle } from "@/components/qa/language-toggle";
import { ThemeToggle } from "@/components/qa/theme-toggle";
import { useI18n } from "@/lib/i18n/i18n-context";
import { cn } from "@/lib/utils";

export const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#8b2cff] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_28px_-8px_rgba(139,44,255,0.8)] transition-colors hover:bg-[#7a1fe8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b2cff] disabled:opacity-60";

export const ghostBtn =
  "inline-flex items-center justify-center rounded-[10px] border border-[#d5d9e8] px-5 py-3 text-sm font-semibold text-[#141a2b] transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#8b2cff] dark:border-[#313c57] dark:text-white dark:hover:bg-white/5";

export function ArenaPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#f6f7fc] text-[#141a2b] dark:bg-[#0d1220] dark:text-white">
      {children}
    </div>
  );
}

export function ArenaLogo() {
  return (
    <Link to="/" className="inline-flex items-center">
      <Logo />
    </Link>
  );
}

export function ArenaField({
  id,
  label,
  icon: Icon,
  trailing,
  className,
  ...props
}: ComponentProps<"input"> & {
  id: string;
  label: string;
  icon: LucideIcon;
  trailing?: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <div className="relative mt-2">
        <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#7f889e]" />
        <input
          id={id}
          {...props}
          className={cn(
            "h-10 w-full rounded-[8px] border border-[#dfe2ee] bg-white pr-3 pl-10 text-sm outline-none placeholder:text-[#6f7890] focus:border-[#8b2cff] focus:ring-2 focus:ring-[#8b2cff]/30 dark:border-[#2c354e] dark:bg-[#0f1424]",
            trailing ? "pr-10" : undefined,
            className,
          )}
        />
        {trailing}
      </div>
    </div>
  );
}

// Same props as AuthLayout, so sign-in can use it by changing only its import.
export function ArenaAuthLayout({ label, children }: { label: ReactNode; children: ReactNode }) {
  const { dict } = useI18n();
  const { role } = useParams({ strict: false }) as { role?: string };
  const signingUp = useLocation().pathname.startsWith("/inscription");
  const fr = /connect/i.test(dict.landing.signIn);
  const roles = [
    { value: "enseignant", icon: GraduationCap, label: fr ? "Enseignant" : "Teacher" },
    { value: "eleve", icon: BookOpen, label: fr ? "Élève" : "Student" },
  ];
  const tab = "border-b-2 py-2.5";
  const on = "border-[#8b2cff] text-[#7c1fe8] dark:text-[#b277ff]";
  const off = "border-transparent text-[#5d667d] dark:text-[#9aa3b8]";

  return (
    <ArenaPage>
      <header className="border-b border-[#e3e6f0] bg-white dark:border-[#232b40] dark:bg-[#101627]">
        <div className="mx-auto flex h-16 max-w-[1024px] items-center justify-between gap-3 px-4">
          <ArenaLogo />
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2 text-sm text-[#5d667d] dark:text-[#9aa3b8]"
            >
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">{dict.common.backHome}</span>
            </Link>
            <LanguageToggle variant="compact" />
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-12">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute top-1/3 -left-1/4 h-64 w-3/4 rotate-[18deg] rounded-full bg-[#6a2cd9]/15 blur-[90px] dark:bg-[#6a2cd9]/30" />
          <div className="absolute top-1/4 -right-1/4 h-52 w-3/4 rotate-[14deg] rounded-full bg-[#5b35c9]/15 blur-[80px] dark:bg-[#5b35c9]/30" />
          <div className="absolute top-1/2 -right-1/4 h-40 w-2/3 rotate-[20deg] rounded-full bg-[#0e8f96]/15 blur-[80px] dark:bg-[#0e8f96]/30" />
        </div>
        <div className="relative w-full max-w-[400px] rounded-[14px] border border-[#ddd6f5] bg-white p-6 shadow-[0_0_44px_-10px_rgba(139,44,255,0.4)] [--color-primary:#8b2cff] [--primary-foreground:#fff] [--primary-text:#7c1fe8] [--primary:#8b2cff] [--ring:#8b2cff] dark:border-[#3a3466] dark:bg-[#141a2b] dark:[--primary-text:#b277ff]">
          {role === "enseignant" || role === "eleve" ? (
            <div className="mb-5">
              <div className="grid grid-cols-2 rounded-full border border-[#dfe2ee] bg-[#f0f1f8] p-1 dark:border-[#2c354e] dark:bg-[#1b2236]">
                {roles.map((item) => (
                  <Link
                    key={item.value}
                    to={signingUp ? "/inscription/$role" : "/connexion/$role"}
                    params={{ role: item.value }}
                    replace
                    className={`flex items-center justify-center gap-2 rounded-full py-2 text-sm font-semibold ${
                      role === item.value
                        ? "bg-[#8b2cff] text-white"
                        : "text-[#5d667d] dark:text-[#9aa3b8]"
                    }`}
                  >
                    <item.icon className="size-4" />
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 text-center text-sm font-semibold">
                <Link
                  to="/connexion/$role"
                  params={{ role }}
                  className={`${tab} ${signingUp ? off : on}`}
                >
                  {dict.landing.signIn}
                </Link>
                <Link
                  to="/inscription/$role"
                  params={{ role }}
                  className={`${tab} ${signingUp ? on : off}`}
                >
                  {dict.landing.signUp}
                </Link>
              </div>
            </div>
          ) : (
            <p className="text-sm font-medium">{label}</p>
          )}
          {children}
        </div>
      </main>
      <footer className="px-4 py-5 text-center text-xs text-[#5d667d] dark:text-[#7f889e]">
        {dict.landing.footerRights}
      </footer>
    </ArenaPage>
  );
}
