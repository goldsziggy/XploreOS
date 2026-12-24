import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export interface GatewayToastStackProps {
  toasts: ToastMessage[];
}

export const GatewayToastStack: React.FC<GatewayToastStackProps> = ({ toasts }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-item ${t.kind}`}>
          {t.kind === 'success' && <CheckCircle2 size={16} />}
          {t.kind === 'error' && <AlertCircle size={16} />}
          {t.kind === 'info' && <Info size={16} />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
};
