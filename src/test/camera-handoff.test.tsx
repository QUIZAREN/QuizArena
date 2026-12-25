import { useState } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import { clearStagedCameraHandoff, useCameraMonitor } from "@/hooks/use-camera-monitor";
import { useFaceDetection, type FaceLandmarkerInstance } from "@/hooks/use-face-detection";

function createMockStream() {
  const stop = vi.fn();
  const track = {
    kind: "video",
    readyState: "live",
    muted: false,
    stop,
  } as unknown as MediaStreamTrack;

  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;

  return { stream, track, stop };
}

function ConsignesStep({ onStartQuiz }: { onStartQuiz: () => void }) {
  const camera = useCameraMonitor({ enabled: true, autoStart: false });

  return (
    <div>
      <CameraMonitorPanel
        videoRef={camera.videoRef}
        status={camera.status}
        framesAvailable={camera.framesAvailable}
        error={camera.error}
        isRequesting={camera.isRequesting}
        onRequestCamera={() => void camera.requestCamera()}
      />
      <button
        type="button"
        onClick={async () => {
          if (camera.status !== "Active") {
            await camera.requestCamera();
          }
          camera.handoffStream();
          onStartQuiz();
        }}
      >
        Démarrer le test
      </button>
    </div>
  );
}

function QuizRunnerStep({
  createDetector,
  onSubmit,
}: {
  createDetector: () => Promise<FaceLandmarkerInstance>;
  onSubmit: () => void;
}) {
  const camera = useCameraMonitor({ enabled: true, autoStart: true });
  const { faceStatus } = useFaceDetection({
    enabled: camera.status === "Active" && camera.framesAvailable,
    framesAvailable: camera.framesAvailable,
    videoRef: camera.videoRef,
    createDetector,
  });

  return (
    <div>
      <CameraMonitorPanel
        videoRef={camera.videoRef}
        status={camera.status}
        framesAvailable={camera.framesAvailable}
        error={camera.error}
        isRequesting={camera.isRequesting}
        faceStatus={faceStatus}
        onRequestCamera={() => void camera.requestCamera()}
      />
      <button
        type="button"
        onClick={() => {
          camera.stopCamera();
          onSubmit();
        }}
      >
        Remettre le quiz
      </button>
    </div>
  );
}

function TransitionFlow({
  createDetector,
}: {
  createDetector: () => Promise<FaceLandmarkerInstance>;
}) {
  const [phase, setPhase] = useState<"consignes" | "quiz" | "done">("consignes");

  if (phase === "consignes") {
    return <ConsignesStep onStartQuiz={() => setPhase("quiz")} />;
  }
  if (phase === "quiz") {
    return <QuizRunnerStep createDetector={createDetector} onSubmit={() => setPhase("done")} />;
  }
  return <div>Quiz remis</div>;
}

describe("SmartGuard camera handoff (/eleve/consignes -> /passer-le-quiz)", () => {
  let getUserMediaMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearStagedCameraHandoff();
    getUserMediaMock = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: getUserMediaMock,
      },
    });
  });

  afterEach(() => {
    clearStagedCameraHandoff();
    cleanup();
    vi.restoreAllMocks();
  });

  it("initializes camera only once across instructions -> quiz and starts MediaPipe only after usable frames arrive", async () => {
    const { stream, stop } = createMockStream();
    getUserMediaMock.mockResolvedValue(stream);

    const close = vi.fn();
    const detectForVideo = vi.fn().mockReturnValue({
      faceLandmarks: [[{ x: 0.5, y: 0.5, z: 0 }]],
    });
    const createDetector = vi.fn(async () => ({ detectForVideo, close }));

    render(<TransitionFlow createDetector={createDetector} />);

    // 1. Student activates camera on /eleve/consignes (first and only getUserMedia call)
    await act(async () => {
      screen.getByRole("button", { name: /Activer la caméra/i }).click();
    });

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });
    expect(getUserMediaMock).toHaveBeenCalledTimes(1);

    // 2. Student clicks Start -> hands off stream and mounts /passer-le-quiz
    await act(async () => {
      screen.getByRole("button", { name: /Démarrer le test/i }).click();
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Remettre le quiz/i })).toBeInTheDocument();
    });

    // Stream must NOT be stopped during handoff and getUserMedia must NOT be called again
    expect(stop).not.toHaveBeenCalled();
    expect(getUserMediaMock).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    const quizVideo = screen.getByLabelText("Flux vidéo SmartGuard") as HTMLVideoElement;
    expect(quizVideo.srcObject).toBe(stream);

    // MediaPipe must NOT start before usable video frames are available
    expect(createDetector).not.toHaveBeenCalled();
    expect(screen.getByText("Detection unavailable")).toBeInTheDocument();

    // 3. Simulate video metadata + playing frames becoming available on the quiz video element
    const playSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(quizVideo, "play", { configurable: true, value: playSpy });
    Object.defineProperty(quizVideo, "readyState", { configurable: true, value: 2 });
    Object.defineProperty(quizVideo, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(quizVideo, "videoHeight", { configurable: true, value: 480 });
    Object.defineProperty(quizVideo, "paused", { configurable: true, value: false });

    await act(async () => {
      quizVideo.dispatchEvent(new Event("loadedmetadata"));
      quizVideo.dispatchEvent(new Event("playing"));
    });

    await waitFor(() => {
      expect(screen.getByText("Images vidéo disponibles")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(createDetector).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByText("Face detected")).toBeInTheDocument();
    });

    // 4. Submit quiz -> stops tracks and closes MediaPipe detector
    await act(async () => {
      screen.getByRole("button", { name: /Remettre le quiz/i }).click();
    });

    expect(screen.getByText("Quiz remis")).toBeInTheDocument();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stops camera tracks if student leaves instructions without starting quiz", async () => {
    const { stream, stop } = createMockStream();
    getUserMediaMock.mockResolvedValue(stream);

    const { unmount } = render(<ConsignesStep onStartQuiz={() => {}} />);

    await act(async () => {
      screen.getByRole("button", { name: /Activer la caméra/i }).click();
    });
    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
