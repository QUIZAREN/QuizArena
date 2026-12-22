import type { ReactNode } from "react";
import { Link, useNavigate, useRouterState, type LinkProps } from "@tanstack/react-router";
import { LogOut, type LucideIcon } from "lucide-react";

import { useAuth } from "@/lib/auth/auth-context";
import { useI18n } from "@/lib/i18n/i18n-context";
import { cn } from "@/lib/utils";
import { Logo } from "./kit";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

export type NavItem = { to: NonNullable<LinkProps["to"]>; label: string; icon: LucideIcon };
export type NavGroup = { title: string | null; items: NavItem[] };

export function SpaceShell({
  module,
  groups,
  children,
}: {
  module: string;
  groups: NavGroup[];
  children: ReactNode;
}) {
  const path = useRouterState({ select: (s) => s.location.pathname }).replace(/\/$/, "");
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const { dict } = useI18n();
  const all = groups.flatMap((g) => g.items);

  const handleSignOut = async () => {
    await signOut();
    void navigate({ to: "/" });
  };

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col border-r bg-sidebar md:flex">
        <div className="px-5 pt-6 pb-5">
          <Logo />
          <p className="mt-1.5 text-sm text-muted-foreground">{module}</p>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label={module}>
          {groups.map((g, gi) => (
            <div key={g.title ?? gi}>
              {g.title ? (
                <p className="px-2.5 pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {g.title}
                </p>
              ) : null}
              <ul className="space-y-0.5">
                {g.items.map((item) => {
                  const active = item.to === path;
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-primary-soft text-primary-text"
                            : "text-foreground/80 hover:bg-muted",
                        )}
                      >
                        <item.icon className="size-4 shrink-0" strokeWidth={1.75} />
                        <span className="min-w-0 truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="space-y-1 border-t p-3">
          {profile ? (
            <div className="px-2.5 pb-1.5">
              <p className="truncate text-sm font-medium text-foreground">{profile.full_name}</p>
              <p className="truncate text-xs text-muted-foreground">{profile.email}</p>
            </div>
          ) : null}
          <LanguageToggle variant="row" />
          <ThemeToggle variant="row" />
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <LogOut className="size-4 shrink-0" strokeWidth={1.75} />
            <span>{dict.common.signOut}</span>
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b bg-sidebar md:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Logo />
            <span className="hidden truncate text-sm text-muted-foreground sm:inline">
              · {module}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageToggle variant="compact" />
            <ThemeToggle variant="icon" />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={dict.common.signOut}
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border bg-card text-muted-foreground hover:text-foreground"
            >
              <LogOut className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2" aria-label={`${module} tabs`}>
          {all.map((item) => {
            const active = item.to === path;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                  active ? "bg-primary-soft text-primary-text" : "text-foreground/75",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-[1120px] px-4 py-6 md:px-10 md:py-8">{children}</div>
      </main>
    </div>
  );
}
