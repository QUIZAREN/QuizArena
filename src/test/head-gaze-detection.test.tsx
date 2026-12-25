import { useRef } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import {
  useFaceDetection,
  type AttentionAlertEvent,
  type FaceLandmarkerInstance,
} from "@/hooks/use-face-detection";
import {
  analyzeAttentionFromLandmarks,
  estimateGazeDirection,
  estimateHeadOrientation,
  type NormalizedLandmark,
} from "@/lib/smartguard-attention";

function makeFaceLandmarks(overrides?: {
  count?: number;
  noseX?: number;
  noseY?: number;
  leftIrisX?: number;
  rightIrisX?: number;
}): NormalizedLandmark[] {
  const count = overrides?.count ?? 478;
  const list: NormalizedLandmark[] = Array.from({ length: count }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
  }));

  // Standard MediaPipe face geometry (centered)
  list[1] = { x: overrides?.noseX ?? 0.5, y: overrides?.noseY ?? 0.5, z: 0 }; // nose tip
  list[10] = { x: 0.5, y: 0.2, z: 0 }; // forehead
  list[152] = { x: 0.5, y: 0.9, z: 0 }; // chin (faceHeight = 0.7; neutral noseY = 0.2 + 0.43*0.7 = 0.501)
  list[33] = { x: 0.35, y: 0.4, z: 0 }; // left eye outer
  list[133] = { x: 0.43, y: 0.4, z: 0 }; // left eye inner (width 0.08, mid 0.39)
  list[362] = { x: 0.57, y: 0.4, z: 0 }; // right eye inner
  list[263] = { x: 0.65, y: 0.4, z: 0 }; // right eye outer (width 0.08, mid 0.61)

  if (count >= 478) {
    list[468] = { x: overrides?.leftIrisX ?? 0.39, y: 0.4, z: 0 }; // left iris center
    list[473] = { x: overrides?.rightIrisX ?? 0.61, y: 0.4, z: 0 }; // right iris center
  }

  return list;
}

function AttentionHarness({
  enabled,
  attentionPersistenceMs = 2000,
  attentionCooldownMs = 10000,
  detectionIntervalMs = 500,
  createDetector,
  onAttentionAlert,
}: {
  enabled: boolean;
  attentionPersistenceMs?: number;
  attentionCooldownMs?: number;
  detectionIntervalMs?: number;
  createDetector: () => Promise<FaceLandmarkerInstance>;
  onAttentionAlert?: (event: AttentionAlertEvent) => void;
}) {
  const detectorVideoRef = useRef<HTMLVideoElement | null>({
    readyState: 2,
    videoWidth: 640,
    videoHeight: 480,
    paused: false,
    ended: false,
  } as unknown as HTMLVideoElement);
  const panelVideoRef = useRef<HTMLVideoElement | null>(null);

  const { faceStatus, headOrientation, gazeDirection, attentionStatus, attentionEvents } =
    useFaceDetection({
      enabled,
      framesAvailable: true,
      videoRef: detectorVideoRef,
      attentionPersistenceMs,
      attentionCooldownMs,
      detectionIntervalMs,
      createDetector,
      ...(onAttentionAlert ? { onAttentionAlert } : {}),
    });

  return (
    <div>
      <CameraMonitorPanel
        videoRef={panelVideoRef}
        status={enabled ? "Active" : "Disabled"}
        framesAvailable
        error={null}
        isRequesting={false}
        faceStatus={faceStatus}
        attentionStatus={attentionStatus}
        onRequestCamera={() => {}}
      />
      <span data-testid="head-dir">{headOrientation}</span>
      <span data-testid="gaze-dir">{gazeDirection}</span>
      <span data-testid="attention-count">{attentionEvents.length}</span>
    </div>
  );
}

describe("Head orientation & gaze estimation helpers", () => {
  it("classifies centered head and ignores small movements within thresholds", () => {
    const centered = makeFaceLandmarks();
    expect(estimateHeadOrientation(centered)).toBe("center");

    // Small yaw offset (0.03 / 0.30 = 0.10 < 0.18 threshold)
    const smallTurn = makeFaceLandmarks({ noseX: 0.53 });
    expect(estimateHeadOrientation(smallTurn)).toBe("center");
  });

  it("classifies left, right, up, and down head movements beyond thresholds", () => {
    expect(estimateHeadOrientation(makeFaceLandmarks({ noseX: 0.42 }))).toBe("left");
    expect(estimateHeadOrientation(makeFaceLandmarks({ noseX: 0.58 }))).toBe("right");
    expect(estimateHeadOrientation(makeFaceLandmarks({ noseY: 0.32 }))).toBe("up");
    expect(estimateHeadOrientation(makeFaceLandmarks({ noseY: 0.68 }))).toBe("down");
  });

  it("estimates center, left, and right gaze from iris landmarks and handles missing iris landmarks", () => {
    expect(estimateGazeDirection(makeFaceLandmarks())).toBe("center");
    // Left eye [0.35..0.43] (width 0.08), right eye [0.57..0.65] (width 0.08)
    expect(estimateGazeDirection(makeFaceLandmarks({ leftIrisX: 0.36, rightIrisX: 0.58 }))).toBe(
      "left",
    );
    expect(estimateGazeDirection(makeFaceLandmarks({ leftIrisX: 0.42, rightIrisX: 0.64 }))).toBe(
      "right",
    );

    // Fewer than 478 landmarks (no iris landmarks) -> unavailable without error
    const noIris = makeFaceLandmarks({ count: 468 });
    expect(estimateGazeDirection(noIris)).toBe("unavailable");
    const analysis = analyzeAttentionFromLandmarks(noIris);
    expect(analysis.headOrientation).toBe("center");
    expect(analysis.gazeDirection).toBe("unavailable");
    expect(analysis.attentionStatus).toBe("Focused");
  });

  it("returns unavailable gracefully when landmarks are missing or incomplete", () => {
    expect(estimateHeadOrientation(undefined)).toBe("unavailable");
    expect(estimateHeadOrientation([])).toBe("unavailable");
    expect(estimateGazeDirection([])).toBe("unavailable");
    const result = analyzeAttentionFromLandmarks(undefined);
    expect(result.attentionStatus).toBe("Unavailable");
    expect(result.isLookingAway).toBe(false);
  });
});

describe("useFaceDetection head & gaze persistence, cooldown, and cleanup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("ignores brief head turns shorter than persistence duration", async () => {
    const close = vi.fn();
    let turned = true;
    const detectForVideo = vi.fn(() => ({
      faceLandmarks: [turned ? makeFaceLandmarks({ noseX: 0.58 }) : makeFaceLandmarks()],
    }));
    const onAttentionAlert = vi.fn();

    await act(async () => {
      render(
        <AttentionHarness
          enabled
          attentionPersistenceMs={2000}
          attentionCooldownMs={10000}
          detectionIntervalMs={500}
          createDetector={async () => ({ detectForVideo, close })}
          onAttentionAlert={onAttentionAlert}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Looking away")).toBeInTheDocument();
    expect(screen.getByTestId("head-dir")).toHaveTextContent("right");

    // 1500ms < 2000ms persistence -> no alert yet
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(onAttentionAlert).not.toHaveBeenCalled();

    // Student looks back at center before 2000ms
    turned = false;
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText("Focused")).toBeInTheDocument();
    expect(onAttentionAlert).not.toHaveBeenCalled();
    expect(screen.getByTestId("attention-count")).toHaveTextContent("0");
  });

  it("triggers head_turned/gaze_away after persistence duration and enforces cooldown", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      faceLandmarks: [makeFaceLandmarks({ leftIrisX: 0.36, rightIrisX: 0.58 })],
    });
    const onAttentionAlert = vi.fn();

    await act(async () => {
      render(
        <AttentionHarness
          enabled
          attentionPersistenceMs={2000}
          attentionCooldownMs={10000}
          detectionIntervalMs={500}
          createDetector={async () => ({ detectForVideo, close })}
          onAttentionAlert={onAttentionAlert}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("gaze-dir")).toHaveTextContent("left");

    // Persistence reached at 2000ms -> 1st gaze_away alert
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(onAttentionAlert).toHaveBeenCalledTimes(1);
    expect(onAttentionAlert.mock.calls[0]?.[0].type).toBe("gaze_away");
    expect(screen.getByTestId("attention-count")).toHaveTextContent("1");

    // Within 10000ms cooldown -> no duplicate alert
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onAttentionAlert).toHaveBeenCalledTimes(1);

    // After 10000ms cooldown -> 2nd alert allowed
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onAttentionAlert).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("attention-count")).toHaveTextContent("2");
  });

  it("cleans up detector and resets attention status on disable and unmount", async () => {
    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      faceLandmarks: [makeFaceLandmarks()],
    });
    const createDetector = vi.fn(async () => ({ detectForVideo, close }));

    let rerenderFn!: ReturnType<typeof render>["rerender"];
    let unmountFn!: ReturnType<typeof render>["unmount"];

    await act(async () => {
      const rendered = render(<AttentionHarness enabled createDetector={createDetector} />);
      rerenderFn = rendered.rerender;
      unmountFn = rendered.unmount;
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("Focused")).toBeInTheDocument();

    await act(async () => {
      rerenderFn(<AttentionHarness enabled={false} createDetector={createDetector} />);
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Unavailable")).toBeInTheDocument();

    await act(async () => {
      rerenderFn(<AttentionHarness enabled createDetector={createDetector} />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    unmountFn();
    expect(close).toHaveBeenCalledTimes(2);
  });
});
