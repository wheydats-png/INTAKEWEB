import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type FeedbackVariant = 'success' | 'error' | 'warning' | 'info';

export function detectFeedbackVariant(msg: string): FeedbackVariant {
  const m = msg.trim();
  if (
    /\b(could not|failed|error|cannot|invalid|unable|denied|incorrect|wrong|not eligible|missing|rejected)\b/i.test(
      m
    )
  ) {
    return 'error';
  }
  if (/\b(offline|warning|excluded|cleared|deleted|removed|locked|not ready)\b/i.test(m)) {
    return 'warning';
  }
  if (
    /\b(saved|exported|downloaded|restored|re-enrolled|rolled forward|updated|created|loaded|enabled|rotated|switched|marked|up to date|copied|applied|merged|success)\b/i.test(
      m
    )
  ) {
    return 'success';
  }
  return 'info';
}

const VARIANT_STYLES: Record<
  FeedbackVariant,
  {
    banner: string;
    toast: string;
    iconColor: string;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  success: {
    banner:
      'border-[#6B9E2E]/45 bg-[#EFF8E4] dark:bg-[#1B2D14] text-[#1F3806] dark:text-[#C7F096]',
    toast:
      'border-[#6B9E2E] bg-[#163011] dark:bg-[#1B3A15] text-[#F1FCE6] shadow-xl',
    iconColor: 'text-[#6B9E2E] dark:text-[#A8D96B]',
    label: 'Success',
    Icon: CheckCircle2,
  },
  error: {
    banner:
      'border-[#D32F2F]/45 bg-[#FFE8E7] dark:bg-[#441618] text-[#8E1515] dark:text-[#FFB3B3]',
    toast:
      'border-[#E53935] bg-[#4C1111] dark:bg-[#5A1515] text-[#FFF1F1] shadow-xl',
    iconColor: 'text-[#D32F2F] dark:text-[#FF8A8A]',
    label: 'Error',
    Icon: AlertCircle,
  },
  warning: {
    banner:
      'border-[#D97706]/45 bg-[#FFF7E6] dark:bg-[#3A2B12] text-[#8C5A00] dark:text-[#FFD27D]',
    toast:
      'border-[#E6A23C] bg-[#3E2A0B] dark:bg-[#4A330F] text-[#FFF8E6] shadow-xl',
    iconColor: 'text-[#D97706] dark:text-[#FBBF24]',
    label: 'Notice',
    Icon: AlertTriangle,
  },
  info: {
    banner:
      'border-[#2962B2]/40 bg-[#EBF2FC] dark:bg-[#1A335C]/70 text-[#0A2454] dark:text-[#DCE9FF]',
    toast:
      'border-[#2962B2] bg-[#0F274D] dark:bg-[#173669] text-[#EDF4FF] shadow-xl',
    iconColor: 'text-[#2962B2] dark:text-[#8FB8FF]',
    label: 'Info',
    Icon: Info,
  },
};

interface InlineFeedbackBannerProps {
  variant: FeedbackVariant;
  message: string;
  title?: string;
  onDismiss?: () => void;
  className?: string;
}

export const InlineFeedbackBanner: React.FC<InlineFeedbackBannerProps> = ({
  variant,
  message,
  title,
  onDismiss,
  className = '',
}) => {
  const cfg = VARIANT_STYLES[variant];
  const Icon = cfg.Icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-lg border px-3.5 py-2.5 flex items-start justify-between gap-2.5 text-xs ${cfg.banner} ${className}`}
    >
      <div className="flex items-start gap-2 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.iconColor}`} />
        <div className="min-w-0 leading-relaxed">
          {title ? <strong className="font-bold mr-1.5">{title}:</strong> : null}
          <span className="font-medium">{message}</span>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          aria-label="Dismiss message"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

interface ToastNotificationProps {
  variant: FeedbackVariant;
  message: string;
  onDismiss: () => void;
}

export const ToastNotification: React.FC<ToastNotificationProps> = ({
  variant,
  message,
  onDismiss,
}) => {
  const cfg = VARIANT_STYLES[variant];
  const Icon = cfg.Icon;
  const toastIconColor =
    variant === 'success'
      ? 'text-[#A8D96B]'
      : variant === 'error'
      ? 'text-[#FF9494]'
      : variant === 'warning'
      ? 'text-[#FCD34D]'
      : 'text-[#8FB8FF]';

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-lg rounded-xl border px-4 py-3 flex items-center gap-3 text-xs ${cfg.toast}`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${toastIconColor}`} />
      <div className="min-w-0 leading-snug">
        <span className={`font-bold uppercase tracking-wide text-[10px] mr-2 ${toastIconColor}`}>
          {cfg.label}
        </span>
        <span className="font-medium">{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="p-1 rounded-md hover:bg-white/15 shrink-0 cursor-pointer ml-1"
        aria-label="Dismiss notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
