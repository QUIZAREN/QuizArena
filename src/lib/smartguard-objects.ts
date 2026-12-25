export type ObjectDetectionStatus = "Clear" | "Object detected" | "Detection unavailable";

export interface RawObjectCategory {
  categoryName?: string;
  score?: number;
}

export interface RawObjectDetection {
  categories?: RawObjectCategory[];
}

export interface RelevantDetectedObject {
  categoryName: string;
  label: string;
  score: number;
  isPhone: boolean;
  priority: number;
}

export interface ObjectClassificationOptions {
  minScore?: number;
  phoneMinScore?: number;
}

const DEFAULT_MIN_SCORE = 0.5;
const DEFAULT_PHONE_MIN_SCORE = 0.45;

const RELEVANT_OBJECT_CATALOG: Record<
  string,
  { label: string; isPhone: boolean; priority: number }
> = {
  "cell phone": { label: "Téléphone portable", isPhone: true, priority: 1 },
  "mobile phone": { label: "Téléphone portable", isPhone: true, priority: 1 },
  smartphone: { label: "Téléphone portable", isPhone: true, priority: 1 },
  tablet: { label: "Tablette", isPhone: false, priority: 2 },
  laptop: { label: "Ordinateur secondaire", isPhone: false, priority: 3 },
  book: { label: "Livre / document", isPhone: false, priority: 4 },
  remote: { label: "Télécommande / appareil", isPhone: false, priority: 5 },
};

/**
 * Filters MediaPipe ObjectDetector results to exam-relevant objects,
 * prioritizing mobile phones over secondary objects and ignoring unrelated items.
 */
export function classifyRelevantObjects(
  detections: readonly RawObjectDetection[] | undefined,
  options: ObjectClassificationOptions = {},
): RelevantDetectedObject[] {
  if (!detections || detections.length === 0) return [];

  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;
  const phoneMinScore = options.phoneMinScore ?? DEFAULT_PHONE_MIN_SCORE;
  const matched: RelevantDetectedObject[] = [];

  for (const detection of detections) {
    const categories = detection.categories ?? [];
    for (const cat of categories) {
      const normalized = (cat.categoryName ?? "").trim().toLowerCase();
      const spec = RELEVANT_OBJECT_CATALOG[normalized];
      if (!spec) continue;

      const score = typeof cat.score === "number" && Number.isFinite(cat.score) ? cat.score : 0;
      const threshold = spec.isPhone ? phoneMinScore : minScore;
      if (score < threshold) continue;

      matched.push({
        categoryName: normalized,
        label: spec.label,
        score,
        isPhone: spec.isPhone,
        priority: spec.priority,
      });
    }
  }

  return matched.sort((a, b) => a.priority - b.priority || b.score - a.score);
}

export function pickPrimaryDetectedObject(
  detections: readonly RawObjectDetection[] | undefined,
  options: ObjectClassificationOptions = {},
): RelevantDetectedObject | null {
  const matched = classifyRelevantObjects(detections, options);
  return matched[0] ?? null;
}
