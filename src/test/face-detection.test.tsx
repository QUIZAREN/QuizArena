import { useRef } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import {
  useFaceDetection,
  type FaceAbsentEvent,
  type FaceLandmarkerInstance,
} from "@/hooks/use-face-detection";

function FaceHarness({
  enabled,
  framesAvailable = true,
  videoReadyState = 2,
  videoWidth = 640,
  videoHeight = 480,
  videoPaused = false,
  gracePeriodMs = 3000,
  cooldownMs = 15000,
  detectionIntervalMs = 500,
  createDetector,
  onFaceAbsent,
}: {
  enabled: boolean;
  framesAvailable?: boolean;
  videoReadyState?: number;
  videoWidth?: number;
  videoHeight?: number;
  videoPaused?: boolean;
  gracePeriodMs?: number;
  cooldownMs?: number;
  detectionIntervalMs?: number;
  createDetector: () => Promise<FaceLandmarkerInstance>;
  onFaceAbsent?: (ev: FaceAbsentEvent) => void;
}) {
  const detectorVideoRef = useRef<HTMLVideoElement | null>({
    readyState: videoReadyState,
    videoWidth,
    videoHeight,
    paused: videoPaused,
    ended: false,
  } as unknown as HTMLVideoElement);
  const panelVideoRef = useRef<HTMLVideoElement | null>(null);
  const { faceStatus, faceAbsentEvents } = useFaceDetection({
    enabled,
    framesAvailable,
    videoRef: detectorVideoRef,
    gracePeriodMs,
    cooldownMs,
    detectionIntervalMs,
    createDetector,
    ...(onFaceAbsent ? { onFaceAbsent } : {}),
  });

  return (
    <div>
      <CameraMonitorPanel
        videoRef={panelVideoRef}
        status={enabled ? "Active" : "Disabled"}
        framesAvailable={framesAvailable}
        error={null}
        isRequesting={false}
        faceStatus={faceStatus}
        onRequestCamera={() => {}}
      />
      <span data-testid="event-count">{faceAbsentEvents.length}</span>
    </div>
  );
}

describe("SmartGuard Face Detection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("detects a face and displays Face detected", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      faceLandmarks: [[{ x: 0.5, y: 0.5, z: 0 }]],
    });

    await act(async () => {
      render(<FaceHarness enabled createDetector={async () => ({ detectForVideo, close })} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Face detected")).toBeInTheDocument();
    expect(screen.getByTestId("event-count")).toHaveTextContent("0");
  });

  it("ignores temporary face absence shorter than the grace period", async () => {
    const close = vi.fn();
    let hasFace = false;
    const detectForVideo = vi.fn(() => ({
      faceLandmarks: hasFace ? [[{ x: 0.5, y: 0.5, z: 0 }]] : [],
    }));
    const onFaceAbsent = vi.fn();

    await act(async () => {
      render(
        <FaceHarness
          enabled
          gracePeriodMs={3000}
          cooldownMs={10000}
          detectionIntervalMs={500}
          createDetector={async () => ({ detectForVideo, close })}
          onFaceAbsent={onFaceAbsent}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("No face detected")).toBeInTheDocument();

    // Advance 2000ms (still below 3000ms grace period)
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(onFaceAbsent).not.toHaveBeenCalled();

    // Face returns before grace period completes
    hasFace = true;
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText("Face detected")).toBeInTheDocument();
    expect(onFaceAbsent).not.toHaveBeenCalled();
    expect(screen.getByTestId("event-count")).toHaveTextContent("0");
  });

  it("records face_absent after grace period and enforces cooldown to avoid duplicates", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({ faceLandmarks: [] });
    const onFaceAbsent = vi.fn();

    await act(async () => {
      render(
        <FaceHarness
          enabled
          gracePeriodMs={2000}
          cooldownMs={10000}
          detectionIntervalMs={500}
          createDetector={async () => ({ detectForVideo, close })}
          onFaceAbsent={onFaceAbsent}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // At 2000ms -> grace period reached -> 1st face_absent event
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(onFaceAbsent).toHaveBeenCalledTimes(1);
    expect(onFaceAbsent.mock.calls[0]?.[0].type).toBe("face_absent");
    expect(screen.getByTestId("event-count")).toHaveTextContent("1");

    // Advance 5000ms (within 10000ms cooldown) -> no duplicate event
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onFaceAbsent).toHaveBeenCalledTimes(1);

    // Advance another 5000ms (10000ms cooldown elapsed) -> 2nd event allowed
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onFaceAbsent).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("event-count")).toHaveTextContent("2");
  });

  it("shows Detection unavailable when detector initialization fails", async () => {
    await act(async () => {
      render(
        <FaceHarness
          enabled
          createDetector={async () => {
            throw new Error("WASM load failed");
          }}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();
  });

  it("stops detection and closes detector resources when disabled or unmounted", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      faceLandmarks: [[{ x: 0.5, y: 0.5, z: 0 }]],
    });
    const createDetector = vi.fn(async () => ({ detectForVideo, close }));

    let rerenderFn!: ReturnType<typeof render>["rerender"];
    let unmountFn!: ReturnType<typeof render>["unmount"];

    await act(async () => {
      const rendered = render(<FaceHarness enabled createDetector={createDetector} />);
      rerenderFn = rendered.rerender;
      unmountFn = rendered.unmount;
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Face detected")).toBeInTheDocument();

    await act(async () => {
      rerenderFn(<FaceHarness enabled={false} createDetector={createDetector} />);
    });

    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();

    // Re-enable and verify unmount calls close on the new instance
    await act(async () => {
      rerenderFn(<FaceHarness enabled createDetector={createDetector} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    unmountFn();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("never reports No face detected when usable video frames are unavailable", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({ faceLandmarks: [] });
    const onFaceAbsent = vi.fn();

    await act(async () => {
      render(
        <FaceHarness
          enabled
          framesAvailable={false}
          videoWidth={0}
          videoHeight={0}
          gracePeriodMs={1000}
          detectionIntervalMs={500}
          createDetector={async () => ({ detectForVideo, close })}
          onFaceAbsent={onFaceAbsent}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(detectForVideo).not.toHaveBeenCalled();
    expect(onFaceAbsent).not.toHaveBeenCalled();
    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();
    expect(screen.queryByText("No face detected")).not.toBeInTheDocument();
  });
});
