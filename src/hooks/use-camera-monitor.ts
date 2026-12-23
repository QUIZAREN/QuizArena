import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type CameraMonitorStatus = "Active" | "Disabled" | "Permission denied";

export interface UseCameraMonitorOptions {
  enabled: boolean;
  autoStart?: boolean;
}

export interface UseCameraMonitorResult {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraMonitorStatus;
  error: string | null;
  isRequesting: boolean;
  requestCamera: () => Promise<boolean>;
  stopCamera: () => void;
}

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
  const [error, setError] = useState<string | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [streamVersion, setStreamVersion] = useState(0);

  enabledRef.current = enabled;

  const stopCamera = useCallback(() => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setStatus("Disabled");
    }
  }, []);

  const requestCamera = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current) return false;

    const existing = streamRef.current;
    if (existing && existing.getTracks().some((t) => t.readyState === "live")) {
      if (mountedRef.current) {
        setStatus("Active");
        setError(null);
      }
      return true;
    }

    if (requestInFlightRef.current) return false;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      if (mountedRef.current) {
        setStatus("Disabled");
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

      stopMediaStream(streamRef.current);
      streamRef.current = mediaStream;

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }

      setStatus("Active");
      setError(null);
      setStreamVersion((v) => v + 1);
      return true;
    } catch (err) {
      if (mountedRef.current) {
        const classified = classifyCameraError(err);
        setStatus(classified.status);
        setError(classified.message);
      }
      return false;
    } finally {
      requestInFlightRef.current = false;
      if (mountedRef.current) {
        setIsRequesting(false);
      }
    }
  }, []);

  // Keep video element srcObject synchronized across stage transitions
  useEffect(() => {
    if (videoRef.current && streamRef.current && status === "Active") {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
    }
  });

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

  // Stop all tracks on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  // Ensure streamVersion keeps consumers aware of stream attachment
  void streamVersion;

  return {
    videoRef,
    status,
    error,
    isRequesting,
    requestCamera,
    stopCamera,
  };
}
