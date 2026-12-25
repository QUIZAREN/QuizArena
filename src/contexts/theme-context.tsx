import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "quizarena-v2-theme";

export type ThemeContextValue = {
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

/* -------------------------------------------------------------------------- */
/* HMR-safe external theme store (immune to Vite Fast Refresh context split)  */
/* -------------------------------------------------------------------------- */

type ThemeStore = {
  theme: Theme;
  initialized: boolean;
  listeners: Set<() => void>;
};

const STORE_SYMBOL = Symbol.for("quizarena.theme.store");
const globalContainer = globalThis as typeof globalThis & { [STORE_SYMBOL]?: ThemeStore };

function getStore(): ThemeStore {
  if (!globalContainer[STORE_SYMBOL]) {
    globalContainer[STORE_SYMBOL] = {
      theme: "light",
      initialized: false,
      listeners: new Set(),
    };
  }
  return globalContainer[STORE_SYMBOL]!;
}

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // ignore storage failures
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemeToDom(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

function emit() {
  for (const listener of getStore().listeners) {
    listener();
  }
}

export function setGlobalTheme(next: Theme) {
  const store = getStore();
  if (next !== "light" && next !== "dark") return;
  store.theme = next;
  store.initialized = true;
  applyThemeToDom(next);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // ignore storage failures
  }
  emit();
}

export function toggleGlobalTheme() {
  const store = getStore();
  setGlobalTheme(store.theme === "dark" ? "light" : "dark");
}

function subscribeTheme(listener: () => void): () => void {
  const store = getStore();
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

function getClientSnapshot(): Theme {
  return getStore().theme;
}

function getServerSnapshot(): Theme {
  return "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const store = getStore();
    const initial = document.documentElement.classList.contains("dark")
      ? "dark"
      : readInitialTheme();
    store.initialized = true;
    applyThemeToDom(initial);
    if (store.theme !== initial) {
      store.theme = initial;
      emit();
    }

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === THEME_STORAGE_KEY &&
        (event.newValue === "light" || event.newValue === "dark")
      ) {
        store.theme = event.newValue;
        applyThemeToDom(event.newValue);
        emit();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return <>{children}</>;
}

export function useTheme(): ThemeContextValue {
  const theme = useSyncExternalStore(subscribeTheme, getClientSnapshot, getServerSnapshot);
  return useMemo(
    () => ({
      theme,
      isDark: theme === "dark",
      setTheme: setGlobalTheme,
      toggleTheme: toggleGlobalTheme,
    }),
    [theme],
  );
}
