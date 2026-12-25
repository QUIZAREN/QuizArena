import type { RefObject } from "react";
import { Camera, CameraOff, Loader2, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Panel, StatusBadge } from "@/components/qa/kit";
import type { CameraMonitorStatus } from "@/hooks/use-camera-monitor";
import type { FaceDetectionStatus } from "@/hooks/use-face-detection";
import type { AttentionStatus } from "@/lib/smartguard-attention";
import type { ObjectDetectionStatus, RelevantDetectedObject } from "@/lib/smartguard-objects";

interface CameraMonitorPanelProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraMonitorStatus;
  framesAvailable?: boolean;
  error: string | null;
  isRequesting: boolean;
  onRequestCamera: () => void;
  faceStatus?: FaceDetectionStatus;
  attentionStatus?: AttentionStatus;
  objectStatus?: ObjectDetectionStatus;
  detectedObject?: RelevantDetectedObject | null;
  detectionError?: string | null;
  compact?: boolean;
}

const statusToneMap: Record<CameraMonitorStatus, "success" | "neutral" | "danger"> = {
  Active: "success",
  Disabled: "neutral",
  "Permission denied": "danger",
};

const faceStatusToneMap: Record<FaceDetectionStatus, "success" | "warning" | "neutral"> = {
  "Face detected": "success",
  "No face detected": "warning",
  "Detection unavailable": "neutral",
};

const attentionToneMap: Record<AttentionStatus, "success" | "warning" | "neutral"> = {
  Focused: "success",
  "Looking away": "warning",
  Unavailable: "neutral",
};

const objectToneMap: Record<ObjectDetectionStatus, "success" | "warning" | "neutral"> = {
  Clear: "success",
  "Object detected": "warning",
  "Detection unavailable": "neutral",
};

export function CameraMonitorPanel({
  videoRef,
  status,
  framesAvailable = true,
  error,
  isRequesting,
  onRequestCamera,
  faceStatus,
  attentionStatus,
  objectStatus,
  detectedObject,
  detectionError,
  compact = false,
}: CameraMonitorPanelProps) {
  const showFramesWarning = status === "Active" && !framesAvailable;

  return (
    <Panel
      {...(compact ? { className: "p-4" } : {})}
      title="SmartGuard — Caméra"
      action={<StatusBadge tone={statusToneMap[status]}>{status}</StatusBadge>}
    >
      <div className="space-y-3">
        {status === "Active" ? (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-[10px] border bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                aria-label="Flux vidéo SmartGuard"
                className={
                  compact
                    ? "block min-h-[140px] aspect-video w-full object-cover"
                    : "block min-h-[180px] aspect-video w-full max-h-56 object-cover"
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Flux vidéo</span>
              <StatusBadge tone={framesAvailable ? "success" : "warning"}>
                {framesAvailable ? "Images vidéo disponibles" : "Aucune image vidéo utilisable"}
              </StatusBadge>
            </div>
            {showFramesWarning ? (
              <p className="text-xs text-warning-text">
                {error ??
                  "Caméra active, mais aucune image vidéo utilisable n’est reçue (vérifiez le cache ou la lecture)."}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed bg-muted/40 px-4 py-5 text-center">
            {status === "Permission denied" ? (
              <ShieldAlert className="size-6 text-danger-text" aria-hidden="true" />
            ) : (
              <CameraOff className="size-6 text-muted-foreground" aria-hidden="true" />
            )}
            <p className="text-sm text-muted-foreground">
              {error ?? "La caméra est actuellement désactivée."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRequesting}
              onClick={onRequestCamera}
            >
              {isRequesting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Camera className="size-4" />
              )}
              {status === "Permission denied" ? "Réessayer l’accès caméra" : "Activer la caméra"}
            </Button>
          </div>
        )}

        {faceStatus ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Détection visage</span>
              <StatusBadge tone={faceStatusToneMap[faceStatus]}>{faceStatus}</StatusBadge>
            </div>
            {attentionStatus ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">Attention / Regard</span>
                <StatusBadge tone={attentionToneMap[attentionStatus]}>
                  {attentionStatus}
                </StatusBadge>
              </div>
            ) : null}
            {objectStatus ? (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">Objets détectés</span>
                <StatusBadge tone={objectToneMap[objectStatus]}>
                  {objectStatus === "Object detected" && detectedObject
                    ? `${objectStatus} (${detectedObject.label})`
                    : objectStatus}
                </StatusBadge>
              </div>
            ) : null}
            {detectionError ? (
              <p className="text-xs text-muted-foreground">{detectionError}</p>
            ) : null}
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Flux vidéo local uniquement : aucune image ni vidéo n’est enregistrée ou envoyée.
        </p>
      </div>
    </Panel>
  );
}
