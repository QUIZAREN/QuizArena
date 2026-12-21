import { describe, expect, it } from "vitest";

import {
  createSmartGuardViolation,
  getSmartGuardEventCategory,
  getSmartGuardEventLabel,
  isDuplicateSmartGuardViolation,
  isSmartGuardPenalizableEvent,
  type SmartGuardEventType,
  type SmartGuardQuizStage,
  type SmartGuardViolation,
} from "@/lib/smartguard";

const preventiveEvents: SmartGuardEventType[] = [
  "clipboard_copy",
  "clipboard_paste",
  "clipboard_cut",
  "context_menu",
  "restricted_shortcut",
];

const behavioralEvents: SmartGuardEventType[] = ["tab_hidden", "window_blur", "fullscreen_exit"];

const eventLabels: [SmartGuardEventType, string][] = [
  ["clipboard_copy", "Tentative de copie bloquée"],
  ["clipboard_paste", "Tentative de collage bloquée"],
  ["clipboard_cut", "Tentative de couper bloquée"],
  ["context_menu", "Menu contextuel bloqué"],
  ["restricted_shortcut", "Raccourci restreint bloqué"],
  ["tab_hidden", "L’onglet du quiz a été masqué"],
  ["window_blur", "La fenêtre du quiz a perdu le focus"],
  ["fullscreen_exit", "Le mode plein écran a été quitté"],
];

function createViolation(
  eventType: SmartGuardEventType,
  timestamp: number,
  quizStage: SmartGuardQuizStage = "quiz",
): SmartGuardViolation {
  return createSmartGuardViolation({
    eventType,
    timestamp,
    elapsedQuizTime: 42,
    quizStage,
    sequence: 1,
  });
}

describe("SmartGuard event classification", () => {
  it.each(preventiveEvents)("classifies %s as preventive", (eventType) => {
    expect(getSmartGuardEventCategory(eventType)).toBe("preventive");
  });

  it.each(behavioralEvents)("classifies %s as behavioral", (eventType) => {
    expect(getSmartGuardEventCategory(eventType)).toBe("behavioral");
  });

  it.each(preventiveEvents)("does not penalize preventive blocked action %s", (eventType) => {
    expect(isSmartGuardPenalizableEvent(eventType)).toBe(false);
  });

  it.each(behavioralEvents)("penalizes behavioral violation %s", (eventType) => {
    expect(isSmartGuardPenalizableEvent(eventType)).toBe(true);
  });

  it.each(eventLabels)("returns the label for %s", (eventType, label) => {
    expect(getSmartGuardEventLabel(eventType)).toBe(label);
  });
});

describe("createSmartGuardViolation", () => {
  it("creates a complete preventive violation with a stable generated ID", () => {
    const violation = createSmartGuardViolation({
      eventType: "clipboard_copy",
      timestamp: 1_700_000_000_123,
      elapsedQuizTime: 75,
      quizStage: "quiz",
      sequence: 3,
    });

    expect(violation).toEqual({
      id: "clipboard_copy-1700000000123-3",
      eventType: "clipboard_copy",
      category: "preventive",
      outcome: "blocked",
      timestamp: 1_700_000_000_123,
      elapsedQuizTime: 75,
      quizStage: "quiz",
    });
  });

  it("creates a behavioral violation as detected and preserves its quiz stage", () => {
    const violation = createSmartGuardViolation({
      eventType: "fullscreen_exit",
      timestamp: 1_700_000_000_456,
      elapsedQuizTime: 120,
      quizStage: "confirm",
      sequence: 4,
    });

    expect(violation).toEqual({
      id: "fullscreen_exit-1700000000456-4",
      eventType: "fullscreen_exit",
      category: "behavioral",
      outcome: "detected",
      timestamp: 1_700_000_000_456,
      elapsedQuizTime: 120,
      quizStage: "confirm",
    });
  });

  it("uses the sequence to distinguish otherwise identical IDs", () => {
    const first = createViolation("context_menu", 1000);
    const second = createSmartGuardViolation({
      eventType: "context_menu",
      timestamp: 1000,
      elapsedQuizTime: 42,
      quizStage: "quiz",
      sequence: 2,
    });

    expect(first.id).not.toBe(second.id);
  });
});

describe("isDuplicateSmartGuardViolation", () => {
  const previous = createViolation("clipboard_copy", 1000);

  it("returns true for the same event within the one-second window", () => {
    const next = createViolation("clipboard_copy", 2000);

    expect(isDuplicateSmartGuardViolation(previous, next)).toBe(true);
  });

  it("returns false for different event types", () => {
    const next = createViolation("clipboard_cut", 1500);

    expect(isDuplicateSmartGuardViolation(previous, next)).toBe(false);
  });

  it("returns false for events outside the time window", () => {
    const next = createViolation("clipboard_copy", 2001);

    expect(isDuplicateSmartGuardViolation(previous, next)).toBe(false);
  });

  it("returns false for events in different quiz stages", () => {
    const next = createViolation("clipboard_copy", 1500, "confirm");

    expect(isDuplicateSmartGuardViolation(previous, next)).toBe(false);
  });

  it("returns false when the next timestamp is earlier", () => {
    const next = createViolation("clipboard_copy", 999);

    expect(isDuplicateSmartGuardViolation(previous, next)).toBe(false);
  });
});
