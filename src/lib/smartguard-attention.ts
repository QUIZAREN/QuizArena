export interface NormalizedLandmark {
  x: number;
  y: number;
  z?: number;
}

export type HeadOrientation = "center" | "left" | "right" | "up" | "down" | "unavailable";
export type GazeDirection = "center" | "left" | "right" | "unavailable";
export type AttentionStatus = "Focused" | "Looking away" | "Unavailable";

export interface AttentionThresholds {
  headYawThreshold?: number;
  headPitchThreshold?: number;
  gazeThreshold?: number;
}

export interface AttentionAnalysisResult {
  headOrientation: HeadOrientation;
  gazeDirection: GazeDirection;
  attentionStatus: AttentionStatus;
  isLookingAway: boolean;
  reason: "head_turned" | "gaze_away" | null;
}

const DEFAULT_HEAD_YAW_THRESHOLD = 0.18;
const DEFAULT_HEAD_PITCH_THRESHOLD = 0.15;
const DEFAULT_GAZE_THRESHOLD = 0.18;
const NEUTRAL_PITCH_BASELINE = 0.43;

function isValidLandmark(lm: NormalizedLandmark | undefined): lm is NormalizedLandmark {
  return Boolean(
    lm &&
    typeof lm.x === "number" &&
    typeof lm.y === "number" &&
    Number.isFinite(lm.x) &&
    Number.isFinite(lm.y),
  );
}

/**
 * Estimates head orientation (yaw: left/right, pitch: up/down) from MediaPipe FaceLandmarker
 * standard mesh landmarks: nose tip (1), eye outer corners (33, 263), forehead (10), chin (152).
 */
export function estimateHeadOrientation(
  landmarks: readonly NormalizedLandmark[] | undefined,
  thresholds: AttentionThresholds = {},
): HeadOrientation {
  if (!landmarks || landmarks.length < 264) return "unavailable";

  const nose = landmarks[1];
  const leftEyeOuter = landmarks[33];
  const rightEyeOuter = landmarks[263];
  const forehead = landmarks[10];
  const chin = landmarks[152];

  if (!isValidLandmark(nose) || !isValidLandmark(leftEyeOuter) || !isValidLandmark(rightEyeOuter)) {
    return "unavailable";
  }

  const eyeSpan = Math.abs(rightEyeOuter.x - leftEyeOuter.x);
  if (eyeSpan < 0.02) return "unavailable";

  const yawThreshold = thresholds.headYawThreshold ?? DEFAULT_HEAD_YAW_THRESHOLD;
  const eyeMidX = (leftEyeOuter.x + rightEyeOuter.x) / 2;
  const yawRatio = (nose.x - eyeMidX) / eyeSpan;

  if (yawRatio > yawThreshold) return "right";
  if (yawRatio < -yawThreshold) return "left";

  if (isValidLandmark(forehead) && isValidLandmark(chin)) {
    const faceHeight = Math.abs(chin.y - forehead.y);
    if (faceHeight >= 0.05) {
      const pitchThreshold = thresholds.headPitchThreshold ?? DEFAULT_HEAD_PITCH_THRESHOLD;
      const pitchRatio = (nose.y - forehead.y) / faceHeight;
      const pitchDelta = pitchRatio - NEUTRAL_PITCH_BASELINE;

      if (pitchDelta > pitchThreshold) return "down";
      if (pitchDelta < -pitchThreshold) return "up";
    }
  }

  return "center";
}

/**
 * Estimates horizontal gaze direction using MediaPipe FaceLandmarker iris landmarks (468, 473)
 * relative to eye corners (33/133 for left eye, 362/263 for right eye).
 * Returns "unavailable" gracefully when iris landmarks (< 478) are absent.
 */
export function estimateGazeDirection(
  landmarks: readonly NormalizedLandmark[] | undefined,
  thresholds: AttentionThresholds = {},
): GazeDirection {
  if (!landmarks || landmarks.length < 478) return "unavailable";

  const leftOuter = landmarks[33];
  const leftInner = landmarks[133];
  const leftIris = landmarks[468];
  const rightInner = landmarks[362];
  const rightOuter = landmarks[263];
  const rightIris = landmarks[473];

  const ratios: number[] = [];

  if (isValidLandmark(leftOuter) && isValidLandmark(leftInner) && isValidLandmark(leftIris)) {
    const minX = Math.min(leftOuter.x, leftInner.x);
    const width = Math.abs(leftInner.x - leftOuter.x);
    if (width >= 0.01) {
      ratios.push((leftIris.x - minX) / width);
    }
  }

  if (isValidLandmark(rightInner) && isValidLandmark(rightOuter) && isValidLandmark(rightIris)) {
    const minX = Math.min(rightInner.x, rightOuter.x);
    const width = Math.abs(rightOuter.x - rightInner.x);
    if (width >= 0.01) {
      ratios.push((rightIris.x - minX) / width);
    }
  }

  if (ratios.length === 0) return "unavailable";

  const avgRatio = ratios.reduce((sum, r) => sum + r, 0) / ratios.length;
  const gazeThreshold = thresholds.gazeThreshold ?? DEFAULT_GAZE_THRESHOLD;
  const offset = avgRatio - 0.5;

  if (offset > gazeThreshold) return "right";
  if (offset < -gazeThreshold) return "left";
  return "center";
}

export function analyzeAttentionFromLandmarks(
  landmarks: readonly NormalizedLandmark[] | undefined,
  thresholds: AttentionThresholds = {},
): AttentionAnalysisResult {
  const headOrientation = estimateHeadOrientation(landmarks, thresholds);
  const gazeDirection = estimateGazeDirection(landmarks, thresholds);

  if (headOrientation === "unavailable" && gazeDirection === "unavailable") {
    return {
      headOrientation,
      gazeDirection,
      attentionStatus: "Unavailable",
      isLookingAway: false,
      reason: null,
    };
  }

  if (headOrientation !== "center" && headOrientation !== "unavailable") {
    return {
      headOrientation,
      gazeDirection,
      attentionStatus: "Looking away",
      isLookingAway: true,
      reason: "head_turned",
    };
  }

  if (gazeDirection !== "center" && gazeDirection !== "unavailable") {
    return {
      headOrientation,
      gazeDirection,
      attentionStatus: "Looking away",
      isLookingAway: true,
      reason: "gaze_away",
    };
  }

  return {
    headOrientation,
    gazeDirection,
    attentionStatus: "Focused",
    isLookingAway: false,
    reason: null,
  };
}
