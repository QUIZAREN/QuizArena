import { useEffect, useRef, useState, type RefObject } from "react";

import {
  pickPrimaryDetectedObject,
  type ObjectClassificationOptions,
  type ObjectDetectionStatus,
  type RawObjectDetection,
  type RelevantDetectedObject,
} from "@/lib/smartguard-objects";

export interface ObjectDetectedEvent {
  type: "object_detected";
  object: RelevantDetectedObject;
  timestamp: number;
  durationMs: number;
}

export interface ObjectDetectorInstance {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number,
  ) => { detections?: RawObjectDetection[] };
  close: () => void;
}

export interface UseObjectDetectionOptions extends ObjectClassificationOptions {
  enabled: boolean;
  framesAvailable?: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  persistenceMs?: number;
  cooldownMs?: number;
  detectionIntervalMs?: number;
  onObjectDetected?: (event: ObjectDetectedEvent) => void;
  createDetector?: () => Promise<ObjectDetectorInstance>;
}

export interface UseObjectDetectionResult {
  objectStatus: ObjectDetectionStatus;
  detectedObject: RelevantDetectedObject | null;
  objectDetectionError: string | null;
  objectEvents: ObjectDetectedEvent[];
}

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const OBJECT_DETECTOR_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

function isVideoFeedUsable(videoEl: HTMLVideoElement | null, framesAvailable: boolean): boolean {
  if (!framesAvailable || !videoEl) return false;
  return (
    videoEl.readyState >= 2 &&
    videoEl.videoWidth > 0 &&
    videoEl.videoHeight > 0 &&
    !videoEl.paused &&
    !videoEl.ended
  );
}

async function defaultCreateObjectDetector(): Promise<ObjectDetectorInstance> {
  const { ObjectDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
  return ObjectDetector.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: OBJECT_DETECTOR_MODEL_URL,
    },
    runningMode: "VIDEO",
    scoreThreshold: 0.4,
    maxResults: 5,
  });
}

export function useObjectDetection({
  enabled,
  framesAvailable = true,
  videoRef,
  persistenceMs = 2000,
  cooldownMs = 15000,
  detectionIntervalMs = 1500,
  minScore,
  phoneMinScore,
  onObjectDetected,
  createDetector = defaultCreateObjectDetector,
}: UseObjectDetectionOptions): UseObjectDetectionResult {
  const [objectStatus, setObjectStatus] = useState<ObjectDetectionStatus>("Detection unavailable");
  const [detectedObject, setDetectedObject] = useState<RelevantDetectedObject | null>(null);
  const [objectDetectionError, setObjectDetectionError] = useState<string | null>(null);
  const [objectEvents, setObjectEvents] = useState<ObjectDetectedEvent[]>([]);

  const onObjectDetectedRef = useRef(onObjectDetected);
  onObjectDetectedRef.current = onObjectDetected;

  const createDetectorRef = useRef(createDetector);
  createDetectorRef.current = createDetector;

  const framesAvailableRef = useRef(framesAvailable);
  framesAvailableRef.current = framesAvailable;

  const thresholdsRef = useRef<ObjectClassificationOptions>({});
  thresholdsRef.current = {
    ...(minScore !== undefined ? { minScore } : {}),
    ...(phoneMinScore !== undefined ? { phoneMinScore } : {}),
  };

  const detectionStartRef = useRef<number | null>(null);
  const lastEventAtRef = useRef<number | null>(null);
  const lastVideoTimestampRef = useRef<number>(0);

  useEffect(() => {
    const resetUnavailable = () => {
      detectionStartRef.current = null;
      setDetectedObject(null);
      setObjectStatus("Detection unavailable");
    };

    if (!enabled) {
      resetUnavailable();
      setObjectDetectionError(null);
      return undefined;
    }

    let cancelled = false;
    let detector: ObjectDetectorInstance | null = null;
    let intervalId: number | null = null;

    const cleanup = () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      detectionStartRef.current = null;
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

      if (!isVideoFeedUsable(videoEl, framesAvailableRef.current)) {
        resetUnavailable();
        return;
      }

      try {
        const now = Date.now();
        const perfNow = Math.max(lastVideoTimestampRef.current + 1, Math.round(performance.now()));
        lastVideoTimestampRef.current = perfNow;

        const result = detector.detectForVideo(videoEl!, perfNow);
        const primary = pickPrimaryDetectedObject(result.detections, thresholdsRef.current);
        setObjectDetectionError(null);

        if (!primary) {
          detectionStartRef.current = null;
          setDetectedObject(null);
          setObjectStatus("Clear");
          return;
        }

        setDetectedObject(primary);
        setObjectStatus("Object detected");

        if (detectionStartRef.current === null) {
          detectionStartRef.current = now;
          return;
        }

        const durationMs = now - detectionStartRef.current;
        if (durationMs < persistenceMs) return;

        const cooldownReady =
          lastEventAtRef.current === null || now - lastEventAtRef.current >= cooldownMs;
        if (!cooldownReady) return;

        lastEventAtRef.current = now;
        const event: ObjectDetectedEvent = {
          type: "object_detected",
          object: primary,
          timestamp: now,
          durationMs,
        };
        setObjectEvents((prev) => [...prev, event]);
        onObjectDetectedRef.current?.(event);
      } catch (err) {
        resetUnavailable();
        setObjectDetectionError(
          err instanceof Error ? err.message : "Erreur de détection d’objet MediaPipe.",
        );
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
        setObjectDetectionError(null);
        runDetectionTick();
        intervalId = window.setInterval(runDetectionTick, detectionIntervalMs);
      })
      .catch((err) => {
        if (!cancelled) {
          resetUnavailable();
          setObjectDetectionError(
            err instanceof Error
              ? err.message
              : "Impossible de charger le modèle de détection d’objets.",
          );
        }
      });

    return cleanup;
  }, [enabled, videoRef, persistenceMs, cooldownMs, detectionIntervalMs]);

  return {
    objectStatus,
    detectedObject,
    objectDetectionError,
    objectEvents,
  };
}
