import { useEffect, useRef, useState, type RefObject } from "react";

import {
  analyzeAttentionFromLandmarks,
  type AttentionStatus,
  type AttentionThresholds,
  type GazeDirection,
  type HeadOrientation,
  type NormalizedLandmark,
} from "@/lib/smartguard-attention";

export type FaceDetectionStatus = "Face detected" | "No face detected" | "Detection unavailable";

export interface FaceAbsentEvent {
  type: "face_absent";
  timestamp: number;
  absenceDurationMs: number;
}

export interface AttentionAlertEvent {
  type: "head_turned" | "gaze_away";
  headOrientation: HeadOrientation;
  gazeDirection: GazeDirection;
  timestamp: number;
  durationMs: number;
}

export interface FaceLandmarkerInstance {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number,
  ) => { faceLandmarks?: NormalizedLandmark[][] };
  close: () => void;
}

export interface UseFaceDetectionOptions extends AttentionThresholds {
  enabled: boolean;
  framesAvailable?: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  gracePeriodMs?: number;
  cooldownMs?: number;
  attentionPersistenceMs?: number;
  attentionCooldownMs?: number;
  detectionIntervalMs?: number;
  onFaceAbsent?: (event: FaceAbsentEvent) => void;
  onAttentionAlert?: (event: AttentionAlertEvent) => void;
  createDetector?: () => Promise<FaceLandmarkerInstance>;
}

export interface UseFaceDetectionResult {
  faceStatus: FaceDetectionStatus;
  headOrientation: HeadOrientation;
  gazeDirection: GazeDirection;
  attentionStatus: AttentionStatus;
  detectionError: string | null;
  faceAbsentEvents: FaceAbsentEvent[];
  attentionEvents: AttentionAlertEvent[];
}

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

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
  framesAvailable = true,
  videoRef,
  gracePeriodMs = 3000,
  cooldownMs = 15000,
  attentionPersistenceMs = 2500,
  attentionCooldownMs = 15000,
  detectionIntervalMs = 500,
  headYawThreshold,
  headPitchThreshold,
  gazeThreshold,
  onFaceAbsent,
  onAttentionAlert,
  createDetector = defaultCreateDetector,
}: UseFaceDetectionOptions): UseFaceDetectionResult {
  const [faceStatus, setFaceStatus] = useState<FaceDetectionStatus>("Detection unavailable");
  const [headOrientation, setHeadOrientation] = useState<HeadOrientation>("unavailable");
  const [gazeDirection, setGazeDirection] = useState<GazeDirection>("unavailable");
  const [attentionStatus, setAttentionStatus] = useState<AttentionStatus>("Unavailable");
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const [faceAbsentEvents, setFaceAbsentEvents] = useState<FaceAbsentEvent[]>([]);
  const [attentionEvents, setAttentionEvents] = useState<AttentionAlertEvent[]>([]);

  const onFaceAbsentRef = useRef(onFaceAbsent);
  onFaceAbsentRef.current = onFaceAbsent;

  const onAttentionAlertRef = useRef(onAttentionAlert);
  onAttentionAlertRef.current = onAttentionAlert;

  const createDetectorRef = useRef(createDetector);
  createDetectorRef.current = createDetector;

  const framesAvailableRef = useRef(framesAvailable);
  framesAvailableRef.current = framesAvailable;

  const thresholdsRef = useRef<AttentionThresholds>({});
  thresholdsRef.current = {
    ...(headYawThreshold !== undefined ? { headYawThreshold } : {}),
    ...(headPitchThreshold !== undefined ? { headPitchThreshold } : {}),
    ...(gazeThreshold !== undefined ? { gazeThreshold } : {}),
  };

  const absenceStartRef = useRef<number | null>(null);
  const lastEventAtRef = useRef<number | null>(null);
  const awayStartRef = useRef<number | null>(null);
  const lastAttentionEventAtRef = useRef<number | null>(null);
  const lastVideoTimestampRef = useRef<number>(0);

  useEffect(() => {
    const resetUnavailableState = () => {
      absenceStartRef.current = null;
      awayStartRef.current = null;
      setFaceStatus("Detection unavailable");
      setHeadOrientation("unavailable");
      setGazeDirection("unavailable");
      setAttentionStatus("Unavailable");
    };

    if (!enabled) {
      resetUnavailableState();
      setDetectionError(null);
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
      awayStartRef.current = null;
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

      // Never report "No face detected" or attention alerts when usable video frames are unavailable
      if (!isVideoFeedUsable(videoEl, framesAvailableRef.current)) {
        resetUnavailableState();
        return;
      }

      try {
        const now = Date.now();
        const perfNow = Math.max(lastVideoTimestampRef.current + 1, Math.round(performance.now()));
        lastVideoTimestampRef.current = perfNow;

        const result = detector.detectForVideo(videoEl!, perfNow);
        const landmarks = Array.isArray(result.faceLandmarks) ? result.faceLandmarks[0] : undefined;
        const hasFace = Boolean(landmarks && landmarks.length > 0);
        setDetectionError(null);

        if (hasFace) {
          absenceStartRef.current = null;
          setFaceStatus("Face detected");

          const attention = analyzeAttentionFromLandmarks(landmarks, thresholdsRef.current);
          setHeadOrientation(attention.headOrientation);
          setGazeDirection(attention.gazeDirection);
          setAttentionStatus(attention.attentionStatus);

          if (!attention.isLookingAway || !attention.reason) {
            awayStartRef.current = null;
            return;
          }

          if (awayStartRef.current === null) {
            awayStartRef.current = now;
            return;
          }

          const durationMs = now - awayStartRef.current;
          if (durationMs < attentionPersistenceMs) return;

          const attentionCooldownReady =
            lastAttentionEventAtRef.current === null ||
            now - lastAttentionEventAtRef.current >= attentionCooldownMs;
          if (!attentionCooldownReady) return;

          lastAttentionEventAtRef.current = now;
          const attentionEvent: AttentionAlertEvent = {
            type: attention.reason,
            headOrientation: attention.headOrientation,
            gazeDirection: attention.gazeDirection,
            timestamp: now,
            durationMs,
          };
          setAttentionEvents((prev) => [...prev, attentionEvent]);
          onAttentionAlertRef.current?.(attentionEvent);
          return;
        }

        // No face detected: reset attention tracking so missing face never triggers head/gaze alerts
        awayStartRef.current = null;
        setHeadOrientation("unavailable");
        setGazeDirection("unavailable");
        setAttentionStatus("Unavailable");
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
      } catch (err) {
        resetUnavailableState();
        setDetectionError(err instanceof Error ? err.message : "Erreur d’analyse vidéo MediaPipe.");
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
        setDetectionError(null);
        runDetectionTick();
        intervalId = window.setInterval(runDetectionTick, detectionIntervalMs);
      })
      .catch((err) => {
        if (!cancelled) {
          resetUnavailableState();
          setDetectionError(
            err instanceof Error
              ? err.message
              : "Impossible de charger le modèle MediaPipe Face Landmarker.",
          );
        }
      });

    return cleanup;
  }, [
    enabled,
    videoRef,
    gracePeriodMs,
    cooldownMs,
    attentionPersistenceMs,
    attentionCooldownMs,
    detectionIntervalMs,
  ]);

  return {
    faceStatus,
    headOrientation,
    gazeDirection,
    attentionStatus,
    detectionError,
    faceAbsentEvents,
    attentionEvents,
  };
}
