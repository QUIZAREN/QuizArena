import { useRef } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import {
  useObjectDetection,
  type ObjectDetectedEvent,
  type ObjectDetectorInstance,
} from "@/hooks/use-object-detection";
import { classifyRelevantObjects, pickPrimaryDetectedObject } from "@/lib/smartguard-objects";

function ObjectHarness({
  enabled,
  framesAvailable = true,
  persistenceMs = 2000,
  cooldownMs = 10000,
  detectionIntervalMs = 1000,
  createDetector,
  onObjectDetected,
}: {
  enabled: boolean;
  framesAvailable?: boolean;
  persistenceMs?: number;
  cooldownMs?: number;
  detectionIntervalMs?: number;
  createDetector: () => Promise<ObjectDetectorInstance>;
  onObjectDetected?: (event: ObjectDetectedEvent) => void;
}) {
  const detectorVideoRef = useRef<HTMLVideoElement | null>({
    readyState: 2,
    videoWidth: 640,
    videoHeight: 480,
    paused: false,
    ended: false,
  } as unknown as HTMLVideoElement);
  const panelVideoRef = useRef<HTMLVideoElement | null>(null);

  const { objectStatus, detectedObject, objectDetectionError, objectEvents } = useObjectDetection({
    enabled,
    framesAvailable,
    videoRef: detectorVideoRef,
    persistenceMs,
    cooldownMs,
    detectionIntervalMs,
    createDetector,
    ...(onObjectDetected ? { onObjectDetected } : {}),
  });

  return (
    <div>
      <CameraMonitorPanel
        videoRef={panelVideoRef}
        status={enabled ? "Active" : "Disabled"}
        framesAvailable={framesAvailable}
        error={null}
        isRequesting={false}
        faceStatus="Face detected"
        objectStatus={objectStatus}
        detectedObject={detectedObject}
        detectionError={objectDetectionError}
        onRequestCamera={() => {}}
      />
      <span data-testid="object-event-count">{objectEvents.length}</span>
    </div>
  );
}

describe("SmartGuard object classification", () => {
  it("prioritizes mobile phones over secondary objects and ignores unrelated labels", () => {
    const detections = [
      { categories: [{ categoryName: "person", score: 0.99 }] },
      { categories: [{ categoryName: "chair", score: 0.91 }] },
      { categories: [{ categoryName: "book", score: 0.85 }] },
      { categories: [{ categoryName: "cell phone", score: 0.62 }] },
    ];

    const matched = classifyRelevantObjects(detections);
    expect(matched).toHaveLength(2);
    expect(matched[0]?.categoryName).toBe("cell phone");
    expect(matched[0]?.isPhone).toBe(true);
    expect(matched[0]?.label).toBe("Téléphone portable");

    const primary = pickPrimaryDetectedObject(detections);
    expect(primary?.categoryName).toBe("cell phone");
  });

  it("filters out low-confidence detections below thresholds", () => {
    const detections = [
      { categories: [{ categoryName: "cell phone", score: 0.3 }] },
      { categories: [{ categoryName: "laptop", score: 0.42 }] },
    ];
    expect(classifyRelevantObjects(detections)).toHaveLength(0);
    expect(pickPrimaryDetectedObject(detections)).toBeNull();
  });
});

describe("useObjectDetection lifecycle, persistence, cooldown, and cleanup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows Clear when no relevant object is present", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      detections: [{ categories: [{ categoryName: "person", score: 0.95 }] }],
    });

    await act(async () => {
      render(<ObjectHarness enabled createDetector={async () => ({ detectForVideo, close })} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Clear")).toBeInTheDocument();
    expect(screen.getByTestId("object-event-count")).toHaveTextContent("0");
  });

  it("ignores transient objects shorter than persistenceMs and triggers non-blocking alert after persistence + enforces cooldown", async () => {
    const close = vi.fn();
    let phonePresent = true;
    const detectForVideo = vi.fn(() => ({
      detections: phonePresent
        ? [{ categories: [{ categoryName: "cell phone", score: 0.78 }] }]
        : [],
    }));
    const onObjectDetected = vi.fn();

    await act(async () => {
      render(
        <ObjectHarness
          enabled
          persistenceMs={2000}
          cooldownMs={10000}
          detectionIntervalMs={1000}
          createDetector={async () => ({ detectForVideo, close })}
          onObjectDetected={onObjectDetected}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText(/Object detected \(Téléphone portable\)/i)).toBeInTheDocument();
    expect(onObjectDetected).not.toHaveBeenCalled();

    // Remove phone before persistenceMs (1000ms < 2000ms) -> resets persistence
    phonePresent = false;
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("Clear")).toBeInTheDocument();
    expect(onObjectDetected).not.toHaveBeenCalled();

    // Phone reappears and stays for >= 2000ms
    phonePresent = true;
    await act(async () => {
      vi.advanceTimersByTime(1000); // t=0 of new appearance
    });
    expect(onObjectDetected).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(2000); // persistence reached
    });
    expect(onObjectDetected).toHaveBeenCalledTimes(1);
    expect(onObjectDetected.mock.calls[0]?.[0].object.categoryName).toBe("cell phone");
    expect(screen.getByTestId("object-event-count")).toHaveTextContent("1");

    // Within 10000ms cooldown -> no duplicate alert
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onObjectDetected).toHaveBeenCalledTimes(1);

    // After 10000ms cooldown -> 2nd alert allowed
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onObjectDetected).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("object-event-count")).toHaveTextContent("2");
  });

  it("handles missing video frames and initialization errors safely", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn();

    await act(async () => {
      render(
        <ObjectHarness
          enabled
          framesAvailable={false}
          createDetector={async () => ({ detectForVideo, close })}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(detectForVideo).not.toHaveBeenCalled();
    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();

    cleanup();

    await act(async () => {
      render(
        <ObjectHarness
          enabled
          framesAvailable
          createDetector={async () => {
            throw new Error("EfficientDet model unavailable");
          }}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();
    expect(screen.getByText("EfficientDet model unavailable")).toBeInTheDocument();
  });

  it("stops interval and closes detector resources on disable and unmount", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({ detections: [] });
    const createDetector = vi.fn(async () => ({ detectForVideo, close }));

    let rerenderFn!: ReturnType<typeof render>["rerender"];
    let unmountFn!: ReturnType<typeof render>["unmount"];

    await act(async () => {
      const rendered = render(<ObjectHarness enabled createDetector={createDetector} />);
      rerenderFn = rendered.rerender;
      unmountFn = rendered.unmount;
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Clear")).toBeInTheDocument();

    await act(async () => {
      rerenderFn(<ObjectHarness enabled={false} createDetector={createDetector} />);
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();

    await act(async () => {
      rerenderFn(<ObjectHarness enabled createDetector={createDetector} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    unmountFn();
    expect(close).toHaveBeenCalledTimes(2);
  });
});
