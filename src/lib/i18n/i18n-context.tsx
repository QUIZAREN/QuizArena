import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import type { AssessmentType, AttemptStatus } from "@/lib/supabase/database.types";
import { en, type TranslationDict } from "./locales/en";
import { fr } from "./locales/fr";

export type Locale = "fr" | "en";

export const LOCALE_STORAGE_KEY = "quizarena-v2-locale";

const dictionaries: Record<Locale, TranslationDict> = { fr, en };

/* -------------------------------------------------------------------------- */
/* HMR-safe external locale store (immune to Vite Fast Refresh context split) */
/* -------------------------------------------------------------------------- */

type LocaleStore = {
  locale: Locale;
  initialized: boolean;
  listeners: Set<() => void>;
};

const STORE_SYMBOL = Symbol.for("quizarena.i18n.store");
const globalContainer = globalThis as typeof globalThis & { [STORE_SYMBOL]?: LocaleStore };

function getStore(): LocaleStore {
  if (!globalContainer[STORE_SYMBOL]) {
    globalContainer[STORE_SYMBOL] = {
      locale: "fr",
      initialized: false,
      listeners: new Set(),
    };
  }
  return globalContainer[STORE_SYMBOL]!;
}

function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "fr";
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === "en" || saved === "fr") return saved;
  } catch {
    // ignore storage errors
  }
  return "fr";
}

function applyLocaleToDom(locale: Locale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
}

function emit() {
  for (const listener of getStore().listeners) {
    listener();
  }
}

export function setGlobalLocale(next: Locale) {
  const store = getStore();
  if (next !== "fr" && next !== "en") return;
  store.locale = next;
  store.initialized = true;
  applyLocaleToDom(next);
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  emit();
}

export function toggleGlobalLocale() {
  const store = getStore();
  setGlobalLocale(store.locale === "fr" ? "en" : "fr");
}

function subscribeLocale(listener: () => void): () => void {
  const store = getStore();
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

function getClientSnapshot(): Locale {
  return getStore().locale;
}

function getServerSnapshot(): Locale {
  return "fr";
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`,
  );
}

/** Map canonical availability/DB labels (French or English) to localized labels. */
function translateStatusLabel(raw: string, dict: TranslationDict): string {
  const s = raw.trim();
  const map: Record<string, string> = {
    Publié: dict.statuses.published,
    Published: dict.statuses.published,
    Fait: dict.statuses.done,
    Done: dict.statuses.done,
    Validée: dict.statuses.validated,
    Validated: dict.statuses.validated,
    Remis: dict.statuses.submitted,
    Submitted: dict.statuses.submitted,
    Terminé: dict.statuses.completed,
    Completed: dict.statuses.completed,
    Approuvé: dict.statuses.approved,
    Approved: dict.statuses.approved,
    Brouillon: dict.statuses.draft,
    Draft: dict.statuses.draft,
    "À venir": dict.statuses.upcoming,
    Upcoming: dict.statuses.upcoming,
    "Non commencé": dict.statuses.notStarted,
    "Not started": dict.statuses.notStarted,
    Archivé: dict.statuses.archived,
    Archived: dict.statuses.archived,
    Clôturé: dict.statuses.closed,
    Closed: dict.statuses.closed,
    Bientôt: dict.statuses.soon,
    Soon: dict.statuses.soon,
    "En attente": dict.statuses.pending,
    Pending: dict.statuses.pending,
    "En cours": dict.statuses.inProgress,
    "In progress": dict.statuses.inProgress,
    Reprendre: dict.statuses.resume,
    Resume: dict.statuses.resume,
    Ouvert: dict.statuses.open,
    Open: dict.statuses.open,
    Prochain: dict.statuses.next,
    Next: dict.statuses.next,
    "Salle d’attente ouverte": dict.statuses.waitingRoom,
    "Waiting room open": dict.statuses.waitingRoom,
    "En direct": dict.statuses.live,
    "Live now": dict.statuses.live,
    Expiré: dict.statuses.expired,
    Expired: dict.statuses.expired,
    "Invalide – Suspicion de fraude": dict.statuses.fraudInvalidated,
    "Invalid – Suspected Fraud": dict.statuses.fraudInvalidated,
    "Pénalisé SmartGuard": dict.statuses.smartguardPenalized,
    "SmartGuard Penalized": dict.statuses.smartguardPenalized,
    Refusé: dict.statuses.rejected,
    Rejected: dict.statuses.rejected,
    Suspendu: dict.statuses.suspended,
    Suspended: dict.statuses.suspended,
    "Non planifié": dict.statuses.unscheduled,
    Unscheduled: dict.statuses.unscheduled,
    // Availability state keys returned by Django
    open: dict.statuses.open,
    in_progress: dict.statuses.inProgress,
    upcoming: dict.statuses.upcoming,
    waiting_room: dict.statuses.waitingRoom,
    live: dict.statuses.live,
    closed: dict.statuses.closed,
    completed: dict.statuses.completed,
    expired: dict.statuses.expired,
    submitted: dict.statuses.submitted,
    not_started: dict.statuses.notStarted,
    pending: dict.statuses.pending,
    approved: dict.statuses.approved,
    rejected: dict.statuses.rejected,
    suspended: dict.statuses.suspended,
  };
  return map[s] ?? s;
}

function translateError(error: unknown, dict: TranslationDict): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);

  const lower = raw.toLowerCase();
  if (lower.includes("invalid login credentials")) return dict.errors.invalidCredentials;
  if (lower.includes("user already registered")) return dict.errors.userExists;
  if (lower.includes("email not confirmed")) return dict.errors.emailNotConfirmed;
  if (lower.includes("forbidden")) return dict.errors.forbidden;
  if (lower.includes("maximum number of attempts")) return dict.errors.maxAttempts;
  if (lower.includes("not open yet")) return dict.errors.notOpenYet;
  if (lower.includes("deadline for this devoir has passed")) return dict.errors.deadlinePassed;
  if (lower.includes("waiting room opens 15 minutes")) return dict.errors.waitingRoomRule;
  if (lower.includes("already finished")) return dict.errors.alreadyFinished;
  if (lower.includes("add at least one question")) return dict.errors.addQuestionFirst;
  if (lower.includes("marked correct choice")) return dict.errors.markedCorrectRequired;
  if (lower.includes("at least one student or group")) return dict.errors.selectRecipientRequired;
  if (lower.includes("revision assessments")) return dict.errors.revisionNoRecipients;
  if (lower.includes("django inaccessible") || lower.includes("api django")) {
    return dict.errors.apiUnreachable;
  }
  return raw || dict.errors.unexpected;
}

export interface I18nContextValue {
  locale: Locale;
  dateLocale: string;
  dict: TranslationDict;
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  format: (template: string, params?: Record<string, string | number>) => string;
  formatDateTime: (iso: string | null | undefined) => string;
  formatDate: (iso: string | null | undefined) => string;
  formatTimeOfDay: (iso: string | null | undefined) => string;
  formatDuration: (seconds: number | null | undefined) => string;
  formatStatus: (raw: string) => string;
  formatAssessmentType: (type: AssessmentType) => string;
  formatAttemptStatus: (status: AttemptStatus | "not_started") => string;
  formatError: (error: unknown) => string;
}

function buildValue(locale: Locale): I18nContextValue {
  const dict = dictionaries[locale];
  const dateLocale = locale === "en" ? "en-US" : "fr-FR";

  return {
    locale,
    dateLocale,
    dict,
    setLocale: setGlobalLocale,
    toggleLocale: toggleGlobalLocale,
    format: interpolate,
    formatDateTime: (iso) => {
      if (!iso) return "—";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "—";
      return d.toLocaleString(dateLocale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    formatDate: (iso) => {
      if (!iso) return dict.studentDashboard.tbd;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return dict.studentDashboard.tbd;
      return d.toLocaleDateString(dateLocale, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    },
    formatTimeOfDay: (iso) => {
      if (!iso) return "—";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "—";
      return d.toLocaleTimeString(dateLocale, {
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    formatDuration: (seconds) => {
      if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "—";
      const s = Math.max(0, Math.floor(seconds));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const rem = s % 60;
      if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
      if (m > 0 && rem > 0) return `${m} min ${String(rem).padStart(2, "0")} s`;
      if (m > 0) return `${m} min`;
      return `${rem} s`;
    },
    formatStatus: (raw) => translateStatusLabel(raw, dict),
    formatAssessmentType: (type) => dict.types[type],
    formatAttemptStatus: (status) => translateStatusLabel(status, dict),
    formatError: (error) => translateError(error, dict),
  };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const store = getStore();
    const initial = readStoredLocale();
    store.initialized = true;
    applyLocaleToDom(initial);
    if (store.locale !== initial) {
      store.locale = initial;
      emit();
    }

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === LOCALE_STORAGE_KEY &&
        (event.newValue === "en" || event.newValue === "fr")
      ) {
        store.locale = event.newValue;
        applyLocaleToDom(event.newValue);
        emit();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return <>{children}</>;
}

export function useI18n(): I18nContextValue {
  const locale = useSyncExternalStore(subscribeLocale, getClientSnapshot, getServerSnapshot);
  return useMemo(() => buildValue(locale), [locale]);
}
