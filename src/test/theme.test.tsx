import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ThemeToggle } from "@/components/qa/theme-toggle";
import {
  setGlobalTheme,
  THEME_STORAGE_KEY,
  ThemeProvider,
  useTheme,
} from "@/contexts/theme-context";
import { I18nProvider, setGlobalLocale } from "@/lib/i18n/i18n-context";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

function ThemeProbe() {
  const { theme, isDark } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <span data-testid="is-dark">{String(isDark)}</span>
      <ThemeToggle variant="row" />
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal("localStorage", createMemoryStorage());
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
  setGlobalLocale("fr");
  setGlobalTheme("light");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  document.documentElement.style.colorScheme = "";
  setGlobalLocale("fr");
  setGlobalTheme("light");
});

describe("ThemeProvider and ThemeToggle", () => {
  it("toggles light -> dark -> light and persists to localStorage and <html>", () => {
    render(
      <ThemeProvider>
        <I18nProvider>
          <ThemeProbe />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme")).toHaveTextContent("light");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    const button = screen.getByRole("button");
    fireEvent.click(button);

    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(button);

    expect(screen.getByTestId("theme")).toHaveTextContent("light");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("restores saved dark theme on mount (simulating page reload)", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

    render(
      <ThemeProvider>
        <I18nProvider>
          <ThemeProbe />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("syncs external setGlobalTheme updates without relying on React context identity", () => {
    render(<ThemeProbe />);

    act(() => {
      setGlobalTheme("dark");
    });
    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
