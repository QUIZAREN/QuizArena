import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import { useSmartGuard } from "@/hooks/use-smartguard";
import type { SmartGuardQuizStage } from "@/lib/smartguard";

type HarnessProps = {
  enabled: boolean;
  elapsedQuizTime?: number;
  quizStage?: SmartGuardQuizStage;
  children?: ReactNode;
  onResult: (result: ReturnType<typeof useSmartGuard>) => void;
};

function SmartGuardHarness({
  enabled,
  elapsedQuizTime = 90,
  quizStage = "quiz",
  children,
  onResult,
}: HarnessProps) {
  const result = useSmartGuard({ enabled, elapsedQuizTime, quizStage });
  onResult(result);

  return (
    <main ref={result.quizAreaRef} data-testid="quiz-area">
      {children}
    </main>
  );
}

function createHarness(options: Omit<HarnessProps, "children" | "onResult">) {
  let latestResult: ReturnType<typeof useSmartGuard> | undefined;
  const onResult = (result: ReturnType<typeof useSmartGuard>) => {
    latestResult = result;
  };

  const view = render(
    <SmartGuardHarness {...options} onResult={onResult}>
      <button type="button">Answer</button>
    </SmartGuardHarness>,
  );

  return {
    ...view,
    result: () => {
      if (!latestResult) throw new Error("SmartGuard hook has not rendered.");
      return latestResult;
    },
    rerenderWith: (nextOptions: Omit<HarnessProps, "children" | "onResult">) => {
      view.rerender(
        <SmartGuardHarness {...nextOptions} onResult={onResult}>
          <button type="button">Answer</button>
        </SmartGuardHarness>,
      );
    },
  };
}

function dispatchCancelable(target: EventTarget, event: Event): Event {
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function dispatchPreventiveActions(target: EventTarget): Event[] {
  const events = ["copy", "paste", "cut"].map((type) =>
    dispatchCancelable(target, new Event(type, { bubbles: true, cancelable: true })),
  );
  events.push(
    dispatchCancelable(target, new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
    dispatchCancelable(
      target,
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "c",
        ctrlKey: true,
      }),
    ),
  );
  return events;
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
}

function setFullscreenElement(element: Element | null) {
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => element,
  });
}

const originalVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, "visibilityState");
const originalFullscreenDescriptor = Object.getOwnPropertyDescriptor(document, "fullscreenElement");

beforeEach(() => {
  setVisibilityState("visible");
  setFullscreenElement(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();

  if (originalVisibilityDescriptor) {
    Object.defineProperty(document, "visibilityState", originalVisibilityDescriptor);
  } else {
    Reflect.deleteProperty(document, "visibilityState");
  }

  if (originalFullscreenDescriptor) {
    Object.defineProperty(document, "fullscreenElement", originalFullscreenDescriptor);
  } else {
    Reflect.deleteProperty(document, "fullscreenElement");
  }
});

describe("useSmartGuard", () => {
  it("does not prevent actions or record violations when disabled", () => {
    const documentAdd = vi.spyOn(document, "addEventListener");
    const windowAdd = vi.spyOn(window, "addEventListener");
    const harness = createHarness({ enabled: false });
    const area = screen.getByTestId("quiz-area");

    const preventiveEvents = dispatchPreventiveActions(area);
    dispatchCancelable(window, new Event("blur"));

    expect(preventiveEvents.every((event) => !event.defaultPrevented)).toBe(true);
    expect(harness.result().violations).toEqual([]);
    expect(documentAdd).not.toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(documentAdd).not.toHaveBeenCalledWith("fullscreenchange", expect.any(Function));
    expect(windowAdd).not.toHaveBeenCalledWith("blur", expect.any(Function));
    expect(windowAdd).not.toHaveBeenCalledWith("focus", expect.any(Function));
  });

  it("prevents clipboard and context-menu events inside the quiz area", () => {
    const harness = createHarness({ enabled: true });
    const area = screen.getByTestId("quiz-area");
    const eventTypes = ["copy", "paste", "cut"];

    const events = eventTypes.map((type) =>
      dispatchCancelable(area, new Event(type, { bubbles: true, cancelable: true })),
    );
    events.push(
      dispatchCancelable(area, new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
    );

    expect(events.every((event) => event.defaultPrevented)).toBe(true);
    expect(harness.result().violations.map((violation) => violation.eventType)).toEqual([
      "clipboard_copy",
      "clipboard_paste",
      "clipboard_cut",
      "context_menu",
    ]);
    expect(harness.result().violations.every((violation) => violation.outcome === "blocked")).toBe(
      true,
    );
  });

  it.each([
    ["c", "ctrlKey"],
    ["x", "ctrlKey"],
    ["v", "ctrlKey"],
    ["c", "metaKey"],
    ["x", "metaKey"],
    ["v", "metaKey"],
  ] as const)("prevents Ctrl/Cmd+%s inside the quiz area", (key, modifier) => {
    const harness = createHarness({ enabled: true });
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key,
      [modifier]: true,
    });

    dispatchCancelable(screen.getByTestId("quiz-area"), event);

    expect(event.defaultPrevented).toBe(true);
    expect(harness.result().violations).toHaveLength(1);
    expect(harness.result().violations[0]?.outcome).toBe("blocked");
  });

  it("prevents repeated clipboard shortcut keydowns without recording duplicates", () => {
    const harness = createHarness({ enabled: true });
    const area = screen.getByTestId("quiz-area");
    const first = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "c",
      ctrlKey: true,
    });
    const repeated = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "c",
      ctrlKey: true,
      repeat: true,
    });

    dispatchCancelable(area, first);
    dispatchCancelable(area, repeated);

    expect(first.defaultPrevented).toBe(true);
    expect(repeated.defaultPrevented).toBe(true);
    expect(harness.result().violations).toHaveLength(1);
  });

  it.each(["tab_hidden", "window_blur"] as const)(
    "records %s as a behavioral violation",
    (eventType) => {
      const harness = createHarness({ enabled: true });

      if (eventType === "tab_hidden") {
        setVisibilityState("hidden");
        dispatchCancelable(document, new Event("visibilitychange"));
      } else {
        dispatchCancelable(window, new Event("blur"));
      }

      expect(harness.result().violations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventType,
            category: "behavioral",
            outcome: "detected",
          }),
        ]),
      );
    },
  );

  it("records only one incident when a hidden tab and blur describe the same episode", () => {
    const harness = createHarness({ enabled: true });

    setVisibilityState("hidden");
    dispatchCancelable(document, new Event("visibilitychange"));
    dispatchCancelable(window, new Event("blur"));

    expect(harness.result().violations).toHaveLength(1);
    expect(harness.result().violations[0]?.eventType).toBe("tab_hidden");
  });

  it("records a new away incident after returning to visible and focused", () => {
    let timestamp = 1000;
    vi.spyOn(Date, "now").mockImplementation(() => timestamp);

    const harness = createHarness({ enabled: true });
    dispatchCancelable(window, new Event("blur"));
    setVisibilityState("hidden");
    dispatchCancelable(document, new Event("visibilitychange"));

    setVisibilityState("visible");
    dispatchCancelable(document, new Event("visibilitychange"));
    dispatchCancelable(window, new Event("focus"));

    timestamp = 2101;
    dispatchCancelable(window, new Event("blur"));

    expect(harness.result().violations.map((violation) => violation.eventType)).toEqual([
      "window_blur",
      "window_blur",
    ]);
  });

  it("records fullscreen exit only after fullscreen has been entered", () => {
    const harness = createHarness({ enabled: true });

    dispatchCancelable(document, new Event("fullscreenchange"));
    expect(harness.result().violations).toEqual([]);

    const fullscreenElement = document.createElement("div");
    setFullscreenElement(fullscreenElement);
    dispatchCancelable(document, new Event("fullscreenchange"));
    setFullscreenElement(null);
    dispatchCancelable(document, new Event("fullscreenchange"));

    expect(harness.result().violations).toHaveLength(1);
    expect(harness.result().violations[0]).toEqual(
      expect.objectContaining({
        eventType: "fullscreen_exit",
        category: "behavioral",
        outcome: "detected",
      }),
    );
  });

  it("removes listeners when disabled", () => {
    const documentAdd = vi.spyOn(document, "addEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");
    const windowAdd = vi.spyOn(window, "addEventListener");
    const windowRemove = vi.spyOn(window, "removeEventListener");
    const harness = createHarness({ enabled: true });
    const area = screen.getByTestId("quiz-area");

    const visibilityListener = documentAdd.mock.calls.find(
      ([type]) => type === "visibilitychange",
    )?.[1];
    const fullscreenListener = documentAdd.mock.calls.find(
      ([type]) => type === "fullscreenchange",
    )?.[1];
    const blurListener = windowAdd.mock.calls.find(([type]) => type === "blur")?.[1];
    const focusListener = windowAdd.mock.calls.find(([type]) => type === "focus")?.[1];

    harness.rerenderWith({ enabled: false });

    expect(documentRemove).toHaveBeenCalledWith("visibilitychange", visibilityListener);
    expect(documentRemove).toHaveBeenCalledWith("fullscreenchange", fullscreenListener);
    expect(windowRemove).toHaveBeenCalledWith("blur", blurListener);
    expect(windowRemove).toHaveBeenCalledWith("focus", focusListener);

    expect(dispatchPreventiveActions(area).every((event) => !event.defaultPrevented)).toBe(true);
    expect(harness.result().violations).toEqual([]);
  });

  it("removes listeners when unmounted", () => {
    const documentAdd = vi.spyOn(document, "addEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");
    const windowAdd = vi.spyOn(window, "addEventListener");
    const windowRemove = vi.spyOn(window, "removeEventListener");
    const harness = createHarness({ enabled: true });
    const area = screen.getByTestId("quiz-area");

    const visibilityListener = documentAdd.mock.calls.find(
      ([type]) => type === "visibilitychange",
    )?.[1];
    const fullscreenListener = documentAdd.mock.calls.find(
      ([type]) => type === "fullscreenchange",
    )?.[1];
    const blurListener = windowAdd.mock.calls.find(([type]) => type === "blur")?.[1];
    const focusListener = windowAdd.mock.calls.find(([type]) => type === "focus")?.[1];

    harness.unmount();

    expect(documentRemove).toHaveBeenCalledWith("visibilitychange", visibilityListener);
    expect(documentRemove).toHaveBeenCalledWith("fullscreenchange", fullscreenListener);
    expect(windowRemove).toHaveBeenCalledWith("blur", blurListener);
    expect(windowRemove).toHaveBeenCalledWith("focus", focusListener);

    expect(dispatchPreventiveActions(area).every((event) => !event.defaultPrevented)).toBe(true);
  });
});
