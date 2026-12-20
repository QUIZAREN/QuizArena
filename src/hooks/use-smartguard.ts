import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import {
  createSmartGuardViolation,
  isDuplicateSmartGuardViolation,
  type SmartGuardEventType,
  type SmartGuardQuizStage,
  type SmartGuardViolation,
} from "@/lib/smartguard";

type UseSmartGuardOptions = {
  enabled: boolean;
  elapsedQuizTime: number;
  quizStage: SmartGuardQuizStage;
};

type UseSmartGuardResult = {
  quizAreaRef: RefObject<HTMLElement | null>;
  violations: SmartGuardViolation[];
  behavioralViolations: SmartGuardViolation[];
  latestBehavioralViolation: SmartGuardViolation | null;
};

export function useSmartGuard({
  enabled,
  elapsedQuizTime,
  quizStage,
}: UseSmartGuardOptions): UseSmartGuardResult {
  const quizAreaRef = useRef<HTMLElement | null>(null);
  const [violations, setViolations] = useState<SmartGuardViolation[]>([]);
  const violationsRef = useRef<SmartGuardViolation[]>([]);
  const sequenceRef = useRef(0);
  const contextRef = useRef({ elapsedQuizTime, quizStage });
  const awayEpisodeRef = useRef(false);
  const documentVisibleRef = useRef(true);
  const windowFocusedRef = useRef(true);

  contextRef.current = { elapsedQuizTime, quizStage };

  const isActive = enabled && (quizStage === "quiz" || quizStage === "confirm");

  useEffect(() => {
    if (!isActive) return undefined;

    const recordViolation = (eventType: SmartGuardEventType) => {
      const { elapsedQuizTime: elapsed, quizStage: stage } = contextRef.current;
      const timestamp = Date.now();
      const violation = createSmartGuardViolation({
        eventType,
        timestamp,
        elapsedQuizTime: elapsed,
        quizStage: stage,
        sequence: ++sequenceRef.current,
      });

      for (let index = violationsRef.current.length - 1; index >= 0; index--) {
        const previous = violationsRef.current[index];
        if (previous?.eventType === eventType) {
          if (isDuplicateSmartGuardViolation(previous, violation)) return;
          break;
        }
      }

      const nextViolations = [...violationsRef.current, violation];
      violationsRef.current = nextViolations;
      setViolations(nextViolations);
    };

    const quizArea = quizAreaRef.current;

    const preventClipboardAction = (
      event: ClipboardEvent,
      eventType: "clipboard_copy" | "clipboard_paste" | "clipboard_cut",
    ) => {
      event.preventDefault();
      recordViolation(eventType);
    };

    const handleCopy = (event: ClipboardEvent) => preventClipboardAction(event, "clipboard_copy");
    const handlePaste = (event: ClipboardEvent) => preventClipboardAction(event, "clipboard_paste");
    const handleCut = (event: ClipboardEvent) => preventClipboardAction(event, "clipboard_cut");

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      recordViolation("context_menu");
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      const key = event.key.toLowerCase();
      const eventType =
        key === "c"
          ? "clipboard_copy"
          : key === "x"
            ? "clipboard_cut"
            : key === "v"
              ? "clipboard_paste"
              : null;

      if (!eventType) return;

      event.preventDefault();
      if (!event.repeat) recordViolation(eventType);
    };

    if (quizArea) {
      quizArea.addEventListener("copy", handleCopy);
      quizArea.addEventListener("paste", handlePaste);
      quizArea.addEventListener("cut", handleCut);
      quizArea.addEventListener("contextmenu", handleContextMenu);
      quizArea.addEventListener("keydown", handleKeyDown);
    }

    documentVisibleRef.current = document.visibilityState === "visible";

    const resetAwayEpisodeWhenReturned = () => {
      if (documentVisibleRef.current && windowFocusedRef.current) {
        awayEpisodeRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      documentVisibleRef.current = document.visibilityState === "visible";
      if (!documentVisibleRef.current) {
        if (!awayEpisodeRef.current) recordViolation("tab_hidden");
        awayEpisodeRef.current = true;
        return;
      }

      resetAwayEpisodeWhenReturned();
    };

    const handleWindowBlur = () => {
      windowFocusedRef.current = false;
      if (!awayEpisodeRef.current) recordViolation("window_blur");
      awayEpisodeRef.current = true;
    };

    const handleWindowFocus = () => {
      windowFocusedRef.current = true;
      resetAwayEpisodeWhenReturned();
    };

    let wasFullscreen = document.fullscreenElement !== null;
    const handleFullscreenChange = () => {
      const isFullscreen = document.fullscreenElement !== null;
      if (wasFullscreen && !isFullscreen) recordViolation("fullscreen_exit");
      wasFullscreen = isFullscreen;
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      if (quizArea) {
        quizArea.removeEventListener("copy", handleCopy);
        quizArea.removeEventListener("paste", handlePaste);
        quizArea.removeEventListener("cut", handleCut);
        quizArea.removeEventListener("contextmenu", handleContextMenu);
        quizArea.removeEventListener("keydown", handleKeyDown);
      }

      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [isActive, quizStage]);

  const behavioralViolations = useMemo(
    () => violations.filter((violation) => violation.category === "behavioral"),
    [violations],
  );
  const latestBehavioralViolation = behavioralViolations[behavioralViolations.length - 1] ?? null;

  return {
    quizAreaRef,
    violations,
    behavioralViolations,
    latestBehavioralViolation,
  };
}
