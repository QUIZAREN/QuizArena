import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { LanguageToggle } from "@/components/qa/language-toggle";
import {
  I18nProvider,
  LOCALE_STORAGE_KEY,
  setGlobalLocale,
  useI18n,
} from "@/lib/i18n/i18n-context";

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

function Probe() {
  const { locale, dict, format } = useI18n();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="hello">{format(dict.studentDashboard.hello, { name: "Sarah" })}</span>
      <span data-testid="home">{dict.nav.student.home}</span>
      <span data-testid="tests">{dict.studentDashboard.testsTitle}</span>
      <LanguageToggle variant="row" />
    </div>
  );
}

beforeEach(() => {
  vi.stubGlobal("localStorage", createMemoryStorage());
  setGlobalLocale("fr");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setGlobalLocale("fr");
});

describe("EN / FR internationalization and LanguageToggle", () => {
  it("switches FR -> EN -> FR immediately and persists in localStorage", () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByTestId("locale")).toHaveTextContent("fr");
    expect(screen.getByTestId("hello")).toHaveTextContent("Bonjour, Sarah !");
    expect(screen.getByTestId("home")).toHaveTextContent("Accueil");

    const enButton = screen.getByRole("button", { name: "EN" });
    const frButton = screen.getByRole("button", { name: "FR" });

    fireEvent.click(enButton);
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
    expect(screen.getByTestId("hello")).toHaveTextContent("Hello, Sarah!");
    expect(screen.getByTestId("home")).toHaveTextContent("Home");
    expect(enButton).toHaveAttribute("aria-pressed", "true");
    expect(frButton).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en");

    fireEvent.click(frButton);
    expect(screen.getByTestId("locale")).toHaveTextContent("fr");
    expect(screen.getByTestId("hello")).toHaveTextContent("Bonjour, Sarah !");
    expect(frButton).toHaveAttribute("aria-pressed", "true");
    expect(enButton).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.lang).toBe("fr");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("fr");
  });

  it("restores saved English locale on mount (simulating page refresh)", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "en");

    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByTestId("locale")).toHaveTextContent("en");
    expect(screen.getByTestId("hello")).toHaveTextContent("Hello, Sarah!");
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("Dark mode palette invariants", () => {
  it("uses deep navy dark mode and a dark blue welcome banner instead of grey/light", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../styles.css"), "utf8");
    const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
    const darkBlock = css.slice(css.indexOf(".dark {"));

    expect(darkBlock).toContain("--background: oklch(0.148 0.024 258);");
    expect(darkBlock).toContain("--banner: oklch(0.242 0.048 257);");
    expect(darkBlock).toContain("--banner-foreground: oklch(0.968 0.014 95);");
    expect(darkBlock).toContain("--primary: oklch(0.495 0.074 257);");
    expect(darkBlock).not.toContain("--primary: oklch(0.945");

    // Soft light green (success) and light red (danger/urgent) exist in both themes
    expect(rootBlock).toContain("--success: oklch(0.585 0.105 156);");
    expect(rootBlock).toContain("--danger: oklch(0.595 0.128 22);");
    expect(rootBlock).toContain("--urgent: var(--danger);");
    expect(darkBlock).toContain("--success: oklch(0.665 0.095 156);");
    expect(darkBlock).toContain("--danger: oklch(0.685 0.115 22);");
    expect(darkBlock).toContain("--urgent: var(--danger);");
  });
});
