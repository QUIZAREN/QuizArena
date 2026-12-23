import { useEffect, useRef, useState, type RefObject } from "react";

export type FaceDetectionStatus = "Face detected" | "No face detected" | "Detection unavailable";

export interface FaceAbsentEvent {
  type: "face_absent";
  timestamp: number;
  absenceDurationMs: number;
}

export interface FaceLandmarkerInstance {
  detectForVideo: (video: HTMLVideoElement, timestampMs: number) => { faceLandmarks?: unknown[][] };
  close: () => void;
}

export interface UseFaceDetectionOptions {
  enabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  gracePeriodMs?: number;
  cooldownMs?: number;
  detectionIntervalMs?: number;
  onFaceAbsent?: (event: FaceAbsentEvent) => void;
  createDetector?: () => Promise<FaceLandmarkerInstance>;
}

export interface UseFaceDetectionResult {
  faceStatus: FaceDetectionStatus;
  faceAbsentEvents: FaceAbsentEvent[];
}

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

async function defaultCreateDetector(): Promise<FaceLandmarkerInstance> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: FACE_LANDMARKER_MODEL_URL,
    },
    runningMode: "VIDEO",
    numFaces: 1,
  });
}

export function useFaceDetection({
  enabled,
  videoRef,
  gracePeriodMs = 3000,
  cooldownMs = 15000,
  detectionIntervalMs = 500,
  onFaceAbsent,
  createDetector = defaultCreateDetector,
}: UseFaceDetectionOptions): UseFaceDetectionResult {
  const [faceStatus, setFaceStatus] = useState<FaceDetectionStatus>("Detection unavailable");
  const [faceAbsentEvents, setFaceAbsentEvents] = useState<FaceAbsentEvent[]>([]);

  const onFaceAbsentRef = useRef(onFaceAbsent);
  onFaceAbsentRef.current = onFaceAbsent;

  const createDetectorRef = useRef(createDetector);
  createDetectorRef.current = createDetector;

  const absenceStartRef = useRef<number | null>(null);
  const lastEventAtRef = useRef<number | null>(null);
  const lastVideoTimestampRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) {
      absenceStartRef.current = null;
      setFaceStatus("Detection unavailable");
      return undefined;
    }

    let cancelled = false;
    let detector: FaceLandmarkerInstance | null = null;
    let intervalId: number | null = null;

    const cleanup = () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      absenceStartRef.current = null;
      if (detector) {
        try {
          detector.close();
        } catch {
          // Ignore close errors during teardown
        }
        detector = null;
      }
    };

    const runDetectionTick = () => {
      if (cancelled || !detector) return;
      const videoEl = videoRef.current;
      if (!videoEl || videoEl.readyState < 2) return;

      try {
        const now = Date.now();
        const perfNow = Math.max(lastVideoTimestampRef.current + 1, Math.round(performance.now()));
        lastVideoTimestampRef.current = perfNow;

        const result = detector.detectForVideo(videoEl, perfNow);
        const hasFace = Array.isArray(result.faceLandmarks) && result.faceLandmarks.length > 0;

        if (hasFace) {
          absenceStartRef.current = null;
          setFaceStatus("Face detected");
          return;
        }

        setFaceStatus("No face detected");
        if (absenceStartRef.current === null) {
          absenceStartRef.current = now;
          return;
        }

        const absenceDurationMs = now - absenceStartRef.current;
        if (absenceDurationMs < gracePeriodMs) return;

        const cooldownReady =
          lastEventAtRef.current === null || now - lastEventAtRef.current >= cooldownMs;
        if (!cooldownReady) return;

        lastEventAtRef.current = now;
        const event: FaceAbsentEvent = {
          type: "face_absent",
          timestamp: now,
          absenceDurationMs,
        };
        setFaceAbsentEvents((prev) => [...prev, event]);
        onFaceAbsentRef.current?.(event);
      } catch {
        setFaceStatus("Detection unavailable");
      }
    };

    void createDetectorRef
      .current()
      .then((instance) => {
        if (cancelled) {
          try {
            instance.close();
          } catch {
            // Ignore close errors if cancelled during initialization
          }
          return;
        }
        detector = instance;
        runDetectionTick();
        intervalId = window.setInterval(runDetectionTick, detectionIntervalMs);
      })
      .catch(() => {
        if (!cancelled) {
          setFaceStatus("Detection unavailable");
        }
      });

    return cleanup;
  }, [enabled, videoRef, gracePeriodMs, cooldownMs, detectionIntervalMs]);

  return {
    faceStatus,
    faceAbsentEvents,
  };
}
