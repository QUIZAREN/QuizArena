import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type CameraMonitorStatus = "Active" | "Disabled" | "Permission denied";

export interface UseCameraMonitorOptions {
  enabled: boolean;
  autoStart?: boolean;
}

export interface UseCameraMonitorResult {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraMonitorStatus;
  framesAvailable: boolean;
  error: string | null;
  isRequesting: boolean;
  requestCamera: () => Promise<boolean>;
  handoffStream: () => MediaStream | null;
  stopCamera: () => void;
}

// Module-level handoff slot so /eleve/consignes can pass a live MediaStream
// to /passer-le-quiz without stopping tracks or calling getUserMedia() twice.
let stagedHandoffStream: MediaStream | null = null;
let stagedHandoffTimer: number | null = null;

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore track stop errors during teardown
    }
  }
}

export function clearStagedCameraHandoff() {
  if (stagedHandoffTimer !== null) {
    window.clearTimeout(stagedHandoffTimer);
    stagedHandoffTimer = null;
  }
  if (stagedHandoffStream) {
    stopMediaStream(stagedHandoffStream);
    stagedHandoffStream = null;
  }
}

function stageCameraHandoff(stream: MediaStream) {
  clearStagedCameraHandoff();
  stagedHandoffStream = stream;
  // Safety TTL: if navigation fails or is aborted, stop tracks automatically
  stagedHandoffTimer = window.setTimeout(() => {
    clearStagedCameraHandoff();
  }, 15_000);
}

function consumeStagedCameraHandoff(): MediaStream | null {
  if (stagedHandoffTimer !== null) {
    window.clearTimeout(stagedHandoffTimer);
    stagedHandoffTimer = null;
  }
  const stream = stagedHandoffStream;
  stagedHandoffStream = null;
  return stream;
}

function hasLiveVideoTrack(stream: MediaStream | null): boolean {
  if (!stream) return false;
  const videoTracks =
    typeof stream.getVideoTracks === "function"
      ? stream.getVideoTracks()
      : stream.getTracks().filter((t) => t.kind === "video");
  return videoTracks.some((t) => t.readyState === "live" && !t.muted);
}

function hasUsableVideoFrames(video: HTMLVideoElement | null, stream: MediaStream | null): boolean {
  if (!video || !stream) return false;
  if (!hasLiveVideoTrack(stream)) return false;
  return (
    video.readyState >= 2 &&
    video.videoWidth > 0 &&
    video.videoHeight > 0 &&
    !video.paused &&
    !video.ended
  );
}

function classifyCameraError(err: unknown): {
  status: CameraMonitorStatus;
  message: string;
} {
  const name =
    err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return {
      status: "Permission denied",
      message:
        "Autorisation caméra refusée. Activez l’accès à la caméra dans les paramètres de votre navigateur.",
    };
  }

  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      status: "Disabled",
      message: "Aucune caméra détectée sur cet appareil.",
    };
  }

  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      status: "Disabled",
      message: "La caméra est déjà utilisée par une autre application ou inaccessible.",
    };
  }

  return {
    status: "Disabled",
    message: "Impossible de démarrer la caméra sur cet appareil.",
  };
}

export function useCameraMonitor({
  enabled,
  autoStart = false,
}: UseCameraMonitorOptions): UseCameraMonitorResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const enabledRef = useRef(enabled);
  const requestInFlightRef = useRef(false);

  const [status, setStatus] = useState<CameraMonitorStatus>("Disabled");
  const [framesAvailable, setFramesAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [streamVersion, setStreamVersion] = useState(0);

  enabledRef.current = enabled;

  const refreshFrameAvailability = useCallback(() => {
    if (!mountedRef.current) return;
    setFramesAvailable(hasUsableVideoFrames(videoRef.current, streamRef.current));
  }, []);

  const stopCamera = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    clearStagedCameraHandoff();
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setStatus("Disabled");
      setFramesAvailable(false);
    }
  }, []);

  const handoffStream = useCallback((): MediaStream | null => {
    const stream = streamRef.current;
    if (!stream || !hasLiveVideoTrack(stream)) {
      return null;
    }
    // Detach from current video element WITHOUT stopping tracks so next route reuses it
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    stageCameraHandoff(stream);
    if (mountedRef.current) {
      setStatus("Disabled");
      setFramesAvailable(false);
    }
    return stream;
  }, []);

  const attachAndPlayStream = useCallback(
    async (videoEl: HTMLVideoElement, mediaStream: MediaStream) => {
      if (videoEl.srcObject !== mediaStream) {
        videoEl.srcObject = mediaStream;
      }
      videoEl.muted = true;
      videoEl.playsInline = true;

      if (videoEl.readyState < 1) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            videoEl.removeEventListener("loadedmetadata", finish);
            videoEl.removeEventListener("loadeddata", finish);
            window.clearTimeout(timeoutId);
            resolve();
          };
          const timeoutId = window.setTimeout(finish, 1500);
          videoEl.addEventListener("loadedmetadata", finish, { once: true });
          videoEl.addEventListener("loadeddata", finish, { once: true });
        });
      }

      if (!mountedRef.current || streamRef.current !== mediaStream) return;

      try {
        if (typeof videoEl.play === "function") {
          const playPromise = videoEl.play();
          if (playPromise && typeof playPromise.then === "function") {
            await playPromise;
          }
        }
      } catch {
        if (mountedRef.current) {
          setError("La lecture du flux vidéo a été bloquée par le navigateur.");
        }
      }

      refreshFrameAvailability();
    },
    [refreshFrameAvailability],
  );

  const requestCamera = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current) return false;

    const existing = streamRef.current;
    if (existing && hasLiveVideoTrack(existing)) {
      if (mountedRef.current) {
        setStatus("Active");
        setError(null);
      }
      if (videoRef.current) {
        await attachAndPlayStream(videoRef.current, existing);
      }
      return true;
    }

    // Reuse a live stream handed off from /eleve/consignes without calling getUserMedia() again
    const handedOff = consumeStagedCameraHandoff();
    if (handedOff) {
      if (hasLiveVideoTrack(handedOff)) {
        streamRef.current = handedOff;
        if (mountedRef.current) {
          setStatus("Active");
          setError(null);
          setStreamVersion((v) => v + 1);
        }
        if (videoRef.current) {
          await attachAndPlayStream(videoRef.current, handedOff);
        }
        return true;
      }
      stopMediaStream(handedOff);
    }

    if (requestInFlightRef.current) return false;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      if (mountedRef.current) {
        setStatus("Disabled");
        setFramesAvailable(false);
        setError("La caméra n’est pas prise en charge par ce navigateur.");
      }
      return false;
    }

    requestInFlightRef.current = true;
    if (mountedRef.current) {
      setIsRequesting(true);
      setError(null);
    }

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });

      if (!mountedRef.current || !enabledRef.current) {
        stopMediaStream(mediaStream);
        return false;
      }

      const videoTracks =
        typeof mediaStream.getVideoTracks === "function"
          ? mediaStream.getVideoTracks()
          : mediaStream.getTracks().filter((t) => t.kind === "video");

      if (videoTracks.length === 0 || !videoTracks.some((t) => t.readyState === "live")) {
        stopMediaStream(mediaStream);
        setStatus("Disabled");
        setFramesAvailable(false);
        setError("La caméra n’a fourni aucun flux vidéo actif.");
        return false;
      }

      stopMediaStream(streamRef.current);
      streamRef.current = mediaStream;

      setStatus("Active");
      setError(null);
      setStreamVersion((v) => v + 1);

      if (videoRef.current) {
        await attachAndPlayStream(videoRef.current, mediaStream);
      }

      return true;
    } catch (err) {
      if (mountedRef.current) {
        const classified = classifyCameraError(err);
        setStatus(classified.status);
        setFramesAvailable(false);
        setError(classified.message);
      }
      return false;
    } finally {
      requestInFlightRef.current = false;
      if (mountedRef.current) {
        setIsRequesting(false);
      }
    }
  }, [attachAndPlayStream]);

  // Attach stream, call video.play(), and monitor video + track frame events whenever mounted
  useEffect(() => {
    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (status !== "Active" || !videoEl || !stream) return undefined;

    void attachAndPlayStream(videoEl, stream);

    const handleFrameChange = () => refreshFrameAvailability();
    videoEl.addEventListener("loadedmetadata", handleFrameChange);
    videoEl.addEventListener("loadeddata", handleFrameChange);
    videoEl.addEventListener("playing", handleFrameChange);
    videoEl.addEventListener("pause", handleFrameChange);
    videoEl.addEventListener("ended", handleFrameChange);
    videoEl.addEventListener("emptied", handleFrameChange);

    const tracks = stream.getTracks();
    for (const track of tracks) {
      track.addEventListener?.("mute", handleFrameChange);
      track.addEventListener?.("unmute", handleFrameChange);
      track.addEventListener?.("ended", handleFrameChange);
    }

    return () => {
      videoEl.removeEventListener("loadedmetadata", handleFrameChange);
      videoEl.removeEventListener("loadeddata", handleFrameChange);
      videoEl.removeEventListener("playing", handleFrameChange);
      videoEl.removeEventListener("pause", handleFrameChange);
      videoEl.removeEventListener("ended", handleFrameChange);
      videoEl.removeEventListener("emptied", handleFrameChange);
      for (const track of tracks) {
        track.removeEventListener?.("mute", handleFrameChange);
        track.removeEventListener?.("unmute", handleFrameChange);
        track.removeEventListener?.("ended", handleFrameChange);
      }
    };
  }, [status, streamVersion, attachAndPlayStream, refreshFrameAvailability]);

  // Auto-start when enabled + stop immediately when disabled
  useEffect(() => {
    if (!enabled) {
      stopCamera();
      setError(null);
      return undefined;
    }

    if (autoStart) {
      void requestCamera();
    }

    const handlePageHide = () => {
      stopCamera();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [enabled, autoStart, requestCamera, stopCamera]);

  // Stop all tracks on unmount (unless handed off via handoffStream())
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  return {
    videoRef,
    status,
    framesAvailable,
    error,
    isRequesting,
    requestCamera,
    handoffStream,
    stopCamera,
  };
}
