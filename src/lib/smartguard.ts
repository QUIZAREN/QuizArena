export type SmartGuardPreventiveEventType =
  "clipboard_copy" | "clipboard_paste" | "clipboard_cut" | "context_menu" | "restricted_shortcut";

export type SmartGuardBehavioralEventType = "tab_hidden" | "window_blur" | "fullscreen_exit";

export type SmartGuardEventType = SmartGuardPreventiveEventType | SmartGuardBehavioralEventType;

export type SmartGuardCategory = "preventive" | "behavioral";

export type SmartGuardOutcome = "blocked" | "detected";

export type SmartGuardQuizStage = "quiz" | "confirm" | "done";

export type SmartGuardViolation = {
  id: string;
  eventType: SmartGuardEventType;
  category: SmartGuardCategory;
  outcome: SmartGuardOutcome;
  timestamp: number;
  elapsedQuizTime: number;
  quizStage: SmartGuardQuizStage;
};

export const SMARTGUARD_EVENT_LABELS: Record<SmartGuardEventType, string> = {
  clipboard_copy: "Tentative de copie bloquée",
  clipboard_paste: "Tentative de collage bloquée",
  clipboard_cut: "Tentative de couper bloquée",
  context_menu: "Menu contextuel bloqué",
  restricted_shortcut: "Raccourci restreint bloqué",
  tab_hidden: "L’onglet du quiz a été masqué",
  window_blur: "La fenêtre du quiz a perdu le focus",
  fullscreen_exit: "Le mode plein écran a été quitté",
};

const PREVENTIVE_EVENT_TYPES: readonly SmartGuardPreventiveEventType[] = [
  "clipboard_copy",
  "clipboard_paste",
  "clipboard_cut",
  "context_menu",
  "restricted_shortcut",
];

export function getSmartGuardEventCategory(eventType: SmartGuardEventType): SmartGuardCategory {
  return PREVENTIVE_EVENT_TYPES.includes(eventType as SmartGuardPreventiveEventType)
    ? "preventive"
    : "behavioral";
}

/** Only behavioral violations (window_blur, tab_hidden, fullscreen_exit) trigger warnings/penalties. */
export function isSmartGuardPenalizableEvent(eventType: SmartGuardEventType): boolean {
  return getSmartGuardEventCategory(eventType) === "behavioral";
}

export function getSmartGuardEventLabel(eventType: SmartGuardEventType): string {
  return SMARTGUARD_EVENT_LABELS[eventType];
}

export function createSmartGuardViolationId(
  eventType: SmartGuardEventType,
  timestamp: number,
  sequence: number,
): string {
  return `${eventType}-${timestamp}-${sequence}`;
}

export function createSmartGuardViolation(
  input: Omit<SmartGuardViolation, "id" | "category" | "outcome"> & {
    sequence: number;
  },
): SmartGuardViolation {
  const category = getSmartGuardEventCategory(input.eventType);

  return {
    id: createSmartGuardViolationId(input.eventType, input.timestamp, input.sequence),
    eventType: input.eventType,
    category,
    outcome: category === "preventive" ? "blocked" : "detected",
    timestamp: input.timestamp,
    elapsedQuizTime: input.elapsedQuizTime,
    quizStage: input.quizStage,
  };
}

export function isDuplicateSmartGuardViolation(
  previous: SmartGuardViolation,
  next: SmartGuardViolation,
  windowMilliseconds = 1000,
): boolean {
  return (
    previous.eventType === next.eventType &&
    previous.category === next.category &&
    previous.quizStage === next.quizStage &&
    next.timestamp - previous.timestamp >= 0 &&
    next.timestamp - previous.timestamp <= windowMilliseconds
  );
}
