import type { ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowRight, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type TeacherAccent =
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "cyan"
  | "violet";

export const HERO_GRADIENTS: Record<TeacherAccent, string> = {
  indigo: "from-indigo-600 via-violet-600 to-fuchsia-600",
  emerald: "from-emerald-600 via-teal-600 to-cyan-600",
  amber: "from-amber-500 via-orange-500 to-rose-500",
  rose: "from-rose-500 via-pink-600 to-violet-600",
  cyan: "from-sky-600 via-cyan-600 to-indigo-600",
  violet: "from-violet-600 via-purple-600 to-pink-600",
};

const STAT_THEMES: Record<
  TeacherAccent,
  { bar: string; iconBg: string; borderHover: string; glow: string }
> = {
  indigo: {
    bar: "from-indigo-500 to-violet-500",
    iconBg: "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300",
    borderHover: "hover:border-indigo-400/60",
    glow: "from-indigo-500/10 to-transparent",
  },
  emerald: {
    bar: "from-emerald-500 to-teal-500",
    iconBg: "bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/20 dark:text-emerald-300",
    borderHover: "hover:border-emerald-400/60",
    glow: "from-emerald-500/10 to-transparent",
  },
  amber: {
    bar: "from-amber-500 to-orange-500",
    iconBg: "bg-amber-500/14 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300",
    borderHover: "hover:border-amber-400/60",
    glow: "from-amber-500/10 to-transparent",
  },
  rose: {
    bar: "from-rose-500 to-pink-500",
    iconBg: "bg-rose-500/12 text-rose-600 dark:bg-rose-400/20 dark:text-rose-300",
    borderHover: "hover:border-rose-400/60",
    glow: "from-rose-500/10 to-transparent",
  },
  cyan: {
    bar: "from-sky-500 to-cyan-500",
    iconBg: "bg-sky-500/12 text-sky-600 dark:bg-sky-400/20 dark:text-sky-300",
    borderHover: "hover:border-sky-400/60",
    glow: "from-sky-500/10 to-transparent",
  },
  violet: {
    bar: "from-violet-500 to-fuchsia-500",
    iconBg: "bg-violet-500/12 text-violet-600 dark:bg-violet-400/20 dark:text-violet-300",
    borderHover: "hover:border-violet-400/60",
    glow: "from-violet-500/10 to-transparent",
  },
};

export type GroupTheme = {
  id: TeacherAccent;
  gradient: string;
  pillActive: string;
  pillIdle: string;
  softBg: string;
  border: string;
  dayHeader: string;
  dot: string;
  text: string;
};

export const GROUP_THEMES: GroupTheme[] = [
  {
    id: "indigo",
    gradient: "from-indigo-600 via-violet-600 to-purple-600",
    pillActive: "bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-transparent shadow-md shadow-indigo-500/25",
    pillIdle: "bg-card text-foreground/80 border-border hover:border-indigo-400/70 hover:bg-indigo-500/8",
    softBg: "bg-indigo-500/8 dark:bg-indigo-400/12",
    border: "border-indigo-300/70 dark:border-indigo-500/40",
    dayHeader: "from-indigo-500/15 to-violet-500/5 border-indigo-200/80 dark:border-indigo-500/30",
    dot: "bg-indigo-500",
    text: "text-indigo-700 dark:text-indigo-300",
  },
  {
    id: "emerald",
    gradient: "from-emerald-600 via-teal-600 to-cyan-600",
    pillActive: "bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-transparent shadow-md shadow-emerald-500/25",
    pillIdle: "bg-card text-foreground/80 border-border hover:border-emerald-400/70 hover:bg-emerald-500/8",
    softBg: "bg-emerald-500/8 dark:bg-emerald-400/12",
    border: "border-emerald-300/70 dark:border-emerald-500/40",
    dayHeader: "from-emerald-500/15 to-teal-500/5 border-emerald-200/80 dark:border-emerald-500/30",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  {
    id: "amber",
    gradient: "from-amber-500 via-orange-500 to-red-500",
    pillActive: "bg-gradient-to-r from-amber-500 to-orange-500 text-white border-transparent shadow-md shadow-orange-500/25",
    pillIdle: "bg-card text-foreground/80 border-border hover:border-amber-400/70 hover:bg-amber-500/8",
    softBg: "bg-amber-500/10 dark:bg-amber-400/12",
    border: "border-amber-300/70 dark:border-amber-500/40",
    dayHeader: "from-amber-500/18 to-orange-500/5 border-amber-200/80 dark:border-amber-500/30",
    dot: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  {
    id: "rose",
    gradient: "from-rose-500 via-pink-600 to-fuchsia-600",
    pillActive: "bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white border-transparent shadow-md shadow-rose-500/25",
    pillIdle: "bg-card text-foreground/80 border-border hover:border-rose-400/70 hover:bg-rose-500/8",
    softBg: "bg-rose-500/8 dark:bg-rose-400/12",
    border: "border-rose-300/70 dark:border-rose-500/40",
    dayHeader: "from-rose-500/15 to-pink-500/5 border-rose-200/80 dark:border-rose-500/30",
    dot: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
  },
  {
    id: "cyan",
    gradient: "from-sky-600 via-cyan-600 to-blue-600",
    pillActive: "bg-gradient-to-r from-sky-600 to-cyan-600 text-white border-transparent shadow-md shadow-sky-500/25",
    pillIdle: "bg-card text-foreground/80 border-border hover:border-sky-400/70 hover:bg-sky-500/8",
    softBg: "bg-sky-500/8 dark:bg-sky-400/12",
    border: "border-sky-300/70 dark:border-sky-500/40",
    dayHeader: "from-sky-500/15 to-cyan-500/5 border-sky-200/80 dark:border-sky-500/30",
    dot: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-300",
  },
];

export function getGroupTheme(index: number): GroupTheme {
  return GROUP_THEMES[Math.abs(index) % GROUP_THEMES.length]!;
}

const SUBJECT_PALETTE = [
  "border-l-indigo-500 bg-indigo-500/8 text-indigo-800 dark:text-indigo-200",
  "border-l-emerald-500 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200",
  "border-l-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  "border-l-rose-500 bg-rose-500/8 text-rose-800 dark:text-rose-200",
  "border-l-sky-500 bg-sky-500/8 text-sky-800 dark:text-sky-200",
  "border-l-violet-500 bg-violet-500/8 text-violet-800 dark:text-violet-200",
  "border-l-teal-500 bg-teal-500/8 text-teal-800 dark:text-teal-200",
];

export function subjectStripeClass(subject: string): string {
  let hash = 0;
  for (let i = 0; i < subject.length; i++) {
    hash = (hash * 31 + subject.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length]!;
}

export function TeacherHero({
  title,
  subtitle,
  icon: Icon,
  accent = "indigo",
  eyebrow,
  actions,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  accent?: TeacherAccent;
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "qa-animated-gradient relative mb-6 overflow-hidden rounded-[20px] bg-gradient-to-r p-6 text-white shadow-lg shadow-indigo-950/12 md:p-7",
        HERO_GRADIENTS[accent],
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="qa-float pointer-events-none absolute -top-12 -right-8 size-44 rounded-full bg-white/12 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 left-1/3 size-48 rounded-full bg-white/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-4 right-1/4 size-2.5 rounded-full bg-white/40"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-14 bottom-5 size-1.5 rounded-full bg-white/50"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <span className="qa-float flex size-12 shrink-0 items-center justify-center rounded-[14px] border border-white/25 bg-white/18 shadow-inner backdrop-blur-sm">
            <Icon className="size-6 text-white" />
          </span>
          <div className="min-w-0">
            {eyebrow ? (
              <span className="mb-1 inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-white/95 uppercase backdrop-blur-sm">
                {eyebrow}
              </span>
            ) : null}
            <h1 className="text-[24px] leading-tight font-bold tracking-tight text-white md:text-[28px]">
              {title}
            </h1>
            {subtitle ? <p className="mt-1 max-w-2xl text-sm text-white/88 md:text-[15px]">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="relative flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {children ? <div className="relative mt-5">{children}</div> : null}
    </div>
  );
}

export function TeacherStatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "indigo",
  onClick,
  active,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  accent?: TeacherAccent;
  onClick?: () => void;
  active?: boolean;
}) {
  const theme = STAT_THEMES[accent];
  const cls = cn(
    "qa-lift group relative overflow-hidden rounded-[16px] border bg-card p-5 text-left",
    theme.borderHover,
    active && "ring-2 ring-primary/40 border-primary",
    onClick && "cursor-pointer",
  );

  const inner = (
    <>
      <span
        aria-hidden="true"
        className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", theme.bar)}
      />
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-300 group-hover:opacity-100", theme.glow)}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-[30px] leading-none font-bold tracking-tight tabular-nums">
            {value}
          </p>
          {hint ? <p className="mt-2 text-xs font-medium text-muted-foreground">{hint}</p> : null}
        </div>
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-[12px] transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3",
            theme.iconBg,
          )}
        >
          <Icon className="size-5" />
        </span>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}

export function TeacherQuickTile({
  to,
  label,
  hint,
  icon: Icon,
  accent = "indigo",
  badge,
}: {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  hint: string;
  icon: LucideIcon;
  accent?: TeacherAccent;
  badge?: string | undefined;
}) {
  const theme = STAT_THEMES[accent];
  return (
    <Link
      to={to}
      className={cn(
        "qa-lift group relative flex items-center gap-3.5 overflow-hidden rounded-[14px] border bg-card p-4",
        theme.borderHover,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-300 group-hover:opacity-100",
          theme.glow,
        )}
      />
      <span
        className={cn(
          "relative flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br text-white shadow-sm transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3",
          theme.bar,
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold text-foreground">{label}</span>
          {badge ? (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary-text uppercase">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{hint}</span>
      </span>
      <ArrowRight className="relative size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
    </Link>
  );
}
