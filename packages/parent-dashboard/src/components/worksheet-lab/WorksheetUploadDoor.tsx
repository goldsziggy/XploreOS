import React from 'react';
import { Camera, Upload } from 'lucide-react';

export interface WorksheetUploadDoorProps {
  connected: boolean;
  uploading: boolean;
  uploadProgress: number;
  onTriggerCamera: () => void;
  onTriggerUpload: () => void;
}

export const WorksheetUploadDoor: React.FC<WorksheetUploadDoorProps> = ({
  connected,
  uploading,
  uploadProgress,
  onTriggerCamera,
  onTriggerUpload,
}) => (
  <div className="ts09-card ts09-upload-card" data-testid="wl-upload-dropzone">
    <div className="ts09-upload-intro">
      <Camera size={28} className="ts09-upload-icon" />
      <h3 className="ts09-upload-title">Turn Printed Paper into Fillable PDF</h3>
      <p className="ts09-upload-sub">
        Snap a photo (.jpg, .png, .heic) or upload any PDF. Compass detects blanks, builds an
        answer key, and opens Step 2 Preview &amp; Tweak.
      </p>
    </div>

    {uploading && (
      <div
        className="ts09-upload-progress-box"
        data-testid="wl-upload-progress"
        role="status"
        aria-live="polite"
      >
        <span className="ts09-upload-progress-label">
          Auto-deskewing &amp; detecting fillable boxes…
        </span>
        <div className="ts09-progress-track">
          <div
            className="ts09-progress-fill"
            style={{ width: `${Math.max(12, Math.min(100, uploadProgress))}%` }}
          />
        </div>
      </div>
    )}

    <div className="ts09-upload-actions">
      <button
        type="button"
        className="ts09-tactile-btn ts09-btn-emerald ts09-cta-lg"
        data-testid="wl-snap-photo-btn"
        disabled={!connected || uploading}
        onClick={onTriggerCamera}
      >
        <Camera size={18} />
        <span>Snap Worksheet Photo</span>
      </button>

      <button
        type="button"
        className="ts09-tactile-btn ts09-btn-surface ts09-cta-lg"
        data-testid="wl-upload-file-btn"
        disabled={!connected || uploading}
        onClick={onTriggerUpload}
      >
        <Upload size={18} />
        <span>Upload PDF or Image</span>
      </button>
    </div>
  </div>
);
