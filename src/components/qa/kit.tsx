import { useState, type ComponentProps, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check, UploadCloud } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/lib/i18n/i18n-context";
import type { AssessmentType } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-[17px] font-bold tracking-tight text-foreground",
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="9" className="fill-primary" />
        <circle
          cx="15"
          cy="15"
          r="7"
          fill="none"
          strokeWidth="3"
          className="stroke-primary-foreground"
        />
        <path
          d="M19.5 19.5 25 25"
          strokeWidth="3"
          strokeLinecap="round"
          className="stroke-primary-foreground"
        />
      </svg>
      QuizArena
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("rounded-[14px] border bg-card p-6", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[14px] border bg-card p-6">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-[30px] leading-none font-bold tracking-tight">{value}</p>
      {hint ? <p className="mt-2 text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export type Tone = "success" | "neutral" | "faint" | "warning" | "primary" | "danger" | "urgent";

const toneClass: Record<Tone, string> = {
  success: "bg-success-soft text-success-text",
  neutral: "bg-muted text-foreground/75",
  faint: "border bg-background text-muted-foreground",
  warning: "bg-warning-soft text-warning-text",
  primary: "bg-primary-soft text-primary-text",
  danger: "bg-danger-soft text-danger-text",
  urgent: "bg-urgent-soft text-urgent-text",
};

const statusTones: Record<string, Tone> = {
  Publié: "success",
  Published: "success",
  Fait: "success",
  Done: "success",
  Validée: "success",
  Validated: "success",
  Remis: "success",
  Submitted: "success",
  submitted: "success",
  Terminé: "success",
  Completed: "success",
  completed: "success",
  Approuvé: "success",
  Approved: "success",
  approved: "success",
  Brouillon: "neutral",
  Draft: "neutral",
  draft: "neutral",
  "À venir": "neutral",
  Upcoming: "neutral",
  upcoming: "neutral",
  "Non commencé": "neutral",
  "Not started": "neutral",
  not_started: "neutral",
  Archivé: "faint",
  Archived: "faint",
  archived: "faint",
  Clôturé: "faint",
  Closed: "faint",
  closed: "faint",
  Bientôt: "warning",
  Soon: "warning",
  "En attente": "warning",
  Pending: "warning",
  pending: "warning",
  "En cours": "primary",
  "In progress": "primary",
  in_progress: "primary",
  Reprendre: "primary",
  Resume: "primary",
  Ouvert: "primary",
  Open: "primary",
  open: "primary",
  Prochain: "primary",
  Next: "primary",
  "Salle d’attente ouverte": "warning",
  "Waiting room open": "warning",
  waiting_room: "warning",
  "En direct": "danger",
  "Live now": "danger",
  live: "danger",
  Urgent: "urgent",
  urgent: "urgent",
  due_soon: "warning",
  "Due soon": "warning",
  "Bientôt dû": "warning",
  Expiré: "danger",
  Expired: "danger",
  expired: "danger",
  "Invalide – Suspicion de fraude": "danger",
  "Invalid – Suspected Fraud": "danger",
  "Pénalisé SmartGuard": "warning",
  "SmartGuard Penalized": "warning",
  Refusé: "danger",
  Rejected: "danger",
  rejected: "danger",
  Suspendu: "danger",
  Suspended: "danger",
  suspended: "danger",
};

const assessmentTypeTones: Record<AssessmentType, Tone> = {
  revision: "success",
  devoir: "primary",
  test: "warning",
};

export function AssessmentTypeBadge({ type }: { type: AssessmentType }) {
  const { formatAssessmentType } = useI18n();
  return <StatusBadge tone={assessmentTypeTones[type]}>{formatAssessmentType(type)}</StatusBadge>;
}

export function statusTone(status: string): Tone {
  return statusTones[status] ?? "neutral";
}

export function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap",
        toneClass[tone],
      )}
    >
      {children}
    </span>
  );
}

export function FilterPills({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "h-9 cursor-pointer rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/35 focus-visible:outline-hidden",
            o === value
              ? "border-primary bg-primary-soft text-primary-text"
              : "bg-card text-muted-foreground hover:bg-muted",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export type BarTone = "primary" | "success" | "warning" | "danger";
const barClass: Record<BarTone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

export function scoreTone(score: number): BarTone {
  if (score >= 70) return "success";
  if (score >= 50) return "warning";
  return "danger";
}

export function ProgressBar({
  value,
  tone = "primary",
  label,
}: {
  value: number;
  tone?: BarTone;
  label: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
    >
      <div className={cn("h-full rounded-full", barClass[tone])} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Ring({
  value,
  label,
  size = 136,
  stroke = 11,
}: {
  value: number;
  label?: string;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ? `${value} % ${label}` : `${value} %`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-muted"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          className="stroke-primary"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] leading-none font-bold tracking-tight">{value} %</span>
        {label ? <span className="mt-1.5 text-sm text-muted-foreground">{label}</span> : null}
      </div>
    </div>
  );
}

export const thCls = "px-5 py-3 text-[13px] font-medium text-muted-foreground whitespace-nowrap";
export const tdCls = "border-t px-5 py-3.5 align-middle";

export function DataTable({
  children,
  minWidth = 640,
}: {
  children: ReactNode;
  minWidth?: number;
}) {
  return (
    <div className="overflow-hidden rounded-[14px] border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-left" style={{ minWidth }}>
          {children}
        </table>
      </div>
    </div>
  );
}

export function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
      {steps.map((s, i) => (
        <li
          key={s}
          className="flex items-center gap-3"
          aria-current={i === current ? "step" : undefined}
        >
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
              i < current && "bg-success-soft text-success-text",
              i === current && "bg-primary text-primary-foreground",
              i > current && "bg-muted text-muted-foreground",
            )}
          >
            {i < current ? <Check className="size-4" /> : i + 1}
          </span>
          <span
            className={cn(
              "text-sm font-medium",
              i === current ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {s}
          </span>
          {i < steps.length - 1 ? <span className="hidden h-px w-8 bg-border sm:block" /> : null}
        </li>
      ))}
    </ol>
  );
}

export function DropZone({
  title,
  hint,
  accept,
  fileName,
  onFile,
}: {
  title: string;
  hint: string;
  accept: string;
  fileName: string | null;
  onFile: (name: string) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f.name);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed bg-card px-6 py-12 text-center transition-colors focus-within:border-primary hover:border-primary hover:bg-primary-soft/40",
        over && "border-primary bg-primary-soft/40",
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-text">
        <UploadCloud className="size-6" />
      </span>
      <span className="mt-1 font-semibold break-all">{fileName ?? title}</span>
      <span className="text-sm text-muted-foreground">
        {fileName ? "Cliquez pour choisir un autre fichier" : hint}
      </span>
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f.name);
        }}
      />
    </label>
  );
}

export function TextField({
  id,
  label,
  ...props
}: { id: string; label: string } & ComponentProps<"input">) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  );
}

export function SelectField({
  id,
  label,
  value,
  onValueChange,
  options,
  placeholder = "Choisir",
}: {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly string[];
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          id={id}
          className="h-10 w-full rounded-[9px] bg-card text-[15px] shadow-none"
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function AuthLayout({ label, children }: { label: string; children: ReactNode }) {
  const { dict } = useI18n();
  return (
    <div className="flex min-h-screen flex-col items-center px-4 py-10">
      <div className="flex w-full max-w-[420px] items-center justify-between gap-2">
        <Link to="/" aria-label={`QuizArena — ${dict.common.backHome}`}>
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageToggle variant="compact" />
          <ThemeToggle variant="icon" />
        </div>
      </div>
      <main className="mt-8 w-full max-w-[420px] rounded-[16px] border bg-card p-6 shadow-[0_8px_28px_-16px_rgba(32,51,84,0.14)] sm:p-8">
        <StatusBadge tone="primary">{label}</StatusBadge>
        {children}
      </main>
      <Link to="/" className="mt-6 text-sm text-muted-foreground hover:text-foreground">
        ← {dict.common.backHome}
      </Link>
    </div>
  );
}
