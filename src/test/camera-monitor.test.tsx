import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CameraMonitorPanel } from "@/components/qa/camera-monitor-panel";
import { useCameraMonitor } from "@/hooks/use-camera-monitor";

function createMockStream(options?: { live?: boolean; muted?: boolean }) {
  const stop = vi.fn();
  const track = {
    kind: "video",
    readyState: options?.live === false ? "ended" : "live",
    muted: options?.muted ?? false,
    stop,
  } as unknown as MediaStreamTrack;

  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;

  return { stream, track, stop };
}

function CameraHarness({ enabled, autoStart = false }: { enabled: boolean; autoStart?: boolean }) {
  const camera = useCameraMonitor({ enabled, autoStart });
  return (
    <CameraMonitorPanel
      videoRef={camera.videoRef}
      status={camera.status}
      framesAvailable={camera.framesAvailable}
      error={camera.error}
      isRequesting={camera.isRequesting}
      onRequestCamera={() => void camera.requestCamera()}
    />
  );
}

describe("SmartGuard Camera Monitor", () => {
  let getUserMediaMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getUserMediaMock = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: getUserMediaMock,
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("starts with Disabled status when autoStart is false and activates on explicit permission request", async () => {
    const { stream, stop } = createMockStream();
    getUserMediaMock.mockResolvedValue(stream);

    render(<CameraHarness enabled autoStart={false} />);

    expect(screen.getByText("Disabled")).toBeInTheDocument();
    expect(getUserMediaMock).not.toHaveBeenCalled();

    const button = screen.getByRole("button", { name: /Activer la caméra/i });
    await act(async () => {
      button.click();
    });

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    expect(getUserMediaMock).toHaveBeenCalledWith({ video: true, audio: false });
    const video = screen.getByLabelText("Flux vidéo SmartGuard") as HTMLVideoElement;
    expect(video.srcObject).toBe(stream);
    expect(stop).not.toHaveBeenCalled();
  });

  it("handles permission denial gracefully with Permission denied status", async () => {
    const deniedError = new DOMException("Permission denied", "NotAllowedError");
    getUserMediaMock.mockRejectedValue(deniedError);

    render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Permission denied")).toBeInTheDocument();
    });
    expect(screen.getByText(/Autorisation caméra refusée/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Réessayer l’accès caméra/i })).toBeInTheDocument();
  });

  it("handles missing camera gracefully with Disabled status", async () => {
    const notFoundError = new DOMException("Requested device not found", "NotFoundError");
    getUserMediaMock.mockRejectedValue(notFoundError);

    render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Disabled")).toBeInTheDocument();
    });
    expect(screen.getByText(/Aucune caméra détectée/i)).toBeInTheDocument();
  });

  it("handles missing MediaDevices API gracefully", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    });

    render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Disabled")).toBeInTheDocument();
    });
    expect(screen.getByText(/n’est pas prise en charge/i)).toBeInTheDocument();
  });

  it("stops all camera tracks when disabled (e.g. test submitted) and on unmount", async () => {
    const { stream, stop } = createMockStream();
    getUserMediaMock.mockResolvedValue(stream);

    const { rerender, unmount } = render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    rerender(<CameraHarness enabled={false} autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Disabled")).toBeInTheDocument();
    });
    expect(stop).toHaveBeenCalledTimes(1);

    // Re-enable and verify unmount cleanup stops the new stream
    const second = createMockStream();
    getUserMediaMock.mockResolvedValue(second.stream);
    rerender(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    unmount();
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it("distinguishes camera active with no usable frames vs usable video frames after play()", async () => {
    const { stream } = createMockStream();
    getUserMediaMock.mockResolvedValue(stream);

    render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Active")).toBeInTheDocument();
    });

    // In JSDOM, video starts with readyState=0 / videoWidth=0 -> no usable frames yet
    expect(screen.getByText("Aucune image vidéo utilisable")).toBeInTheDocument();

    const video = screen.getByLabelText("Flux vidéo SmartGuard") as HTMLVideoElement;
    const playSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(video, "play", { configurable: true, value: playSpy });
    Object.defineProperty(video, "readyState", { configurable: true, value: 2 });
    Object.defineProperty(video, "videoWidth", { configurable: true, value: 640 });
    Object.defineProperty(video, "videoHeight", { configurable: true, value: 480 });
    Object.defineProperty(video, "paused", { configurable: true, value: false });

    await act(async () => {
      video.dispatchEvent(new Event("loadedmetadata"));
      video.dispatchEvent(new Event("playing"));
    });

    await waitFor(() => {
      expect(screen.getByText("Images vidéo disponibles")).toBeInTheDocument();
    });
  });

  it("rejects streams with no live video tracks gracefully", async () => {
    const { stream, stop } = createMockStream({ live: false });
    getUserMediaMock.mockResolvedValue(stream);

    render(<CameraHarness enabled autoStart />);

    await waitFor(() => {
      expect(screen.getByText("Disabled")).toBeInTheDocument();
    });
    expect(screen.getByText(/aucun flux vidéo actif/i)).toBeInTheDocument();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
