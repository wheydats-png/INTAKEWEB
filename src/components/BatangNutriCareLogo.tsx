import React, { useEffect, useState } from 'react';

export const OFFICIAL_BATANG_NUTRICARE_SRC = './assets/aistudio/images__1__e7891880.jpg';

// Exact crop bounds of the horizontal "SUPPLEMENTARY FEEDING PROGRAM / 4-Tile / Batang Nutri-Care" logo
// inside the official attached poster image.
const CROP_X = 0.22;
const CROP_Y = 0.095;
const CROP_W = 0.56;
const CROP_H = 0.24;

let cachedHorizontalLogoPromise: Promise<string> | null = null;
let cachedHorizontalLogoUrl: string | null = null;

/**
 * Loads the official attached Batang Nutri-Care image, crops cleanly to the horizontal
 * logo lockup (SUPPLEMENTARY FEEDING PROGRAM + 4 icons + Batang Nutri-Care), and
 * normalizes near-white background pixels to pure white for crisp UI and PDF print.
 */
export function loadOfficialHorizontalLogoDataUrl(): Promise<string> {
  if (cachedHorizontalLogoUrl) {
    return Promise.resolve(cachedHorizontalLogoUrl);
  }
  if (cachedHorizontalLogoPromise) {
    return cachedHorizontalLogoPromise;
  }

  cachedHorizontalLogoPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const sx = Math.round(img.naturalWidth * CROP_X);
        const sy = Math.round(img.naturalHeight * CROP_Y);
        const sw = Math.round(img.naturalWidth * CROP_W);
        const sh = Math.round(img.naturalHeight * CROP_H);

        // Upscale 2x for sharp print resolution
        const outW = Math.max(sw * 2, 700);
        const outH = Math.round((outW * sh) / sw);

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

        // Clean faint off-white poster backdrop to crisp pure white
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] > 236 && d[i + 1] > 236 && d[i + 2] > 236) {
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        cachedHorizontalLogoUrl = dataUrl;
        resolve(dataUrl);
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = OFFICIAL_BATANG_NUTRICARE_SRC;
  });

  return cachedHorizontalLogoPromise;
}

export async function resolveLogoForPdf(customLogoDataUrl: string | null): Promise<{
  dataUrl: string;
  aspectRatio: number;
  format: 'JPEG' | 'PNG';
}> {
  if (customLogoDataUrl) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 2.33;
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const outW = Math.max(1, Math.round((img.naturalWidth || 300) * scale));
          const outH = Math.max(1, Math.round((img.naturalHeight || 130) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, outW, outH);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, outW, outH);
            resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.94), aspectRatio: ratio, format: 'JPEG' });
            return;
          }
          resolve({
            dataUrl: customLogoDataUrl,
            aspectRatio: ratio,
            format: customLogoDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG',
          });
        } catch {
          resolve({ dataUrl: '', aspectRatio: 2.33, format: 'JPEG' });
        }
      };
      img.onerror = () => resolve({ dataUrl: '', aspectRatio: 2.33, format: 'JPEG' });
      img.src = customLogoDataUrl;
    });
  }

  const official = await loadOfficialHorizontalLogoDataUrl();
  return { dataUrl: official, aspectRatio: CROP_W / CROP_H, format: 'JPEG' };
}

interface LogoBannerProps {
  customLogoDataUrl: string | null;
  compact?: boolean;
  className?: string;
}

/**
 * Displays the official horizontal Batang Nutri-Care (Supplementary Feeding Program) logo
 * cleanly on Dashboard, PIN Lock, and Settings, with optional custom logo override.
 */
export const BatangNutriCareLogo: React.FC<LogoBannerProps> = ({
  customLogoDataUrl,
  compact = false,
  className = '',
}) => {
  const [croppedOfficialUrl, setCroppedOfficialUrl] = useState<string | null>(cachedHorizontalLogoUrl);

  useEffect(() => {
    if (customLogoDataUrl) return;
    if (cachedHorizontalLogoUrl) {
      setCroppedOfficialUrl(cachedHorizontalLogoUrl);
      return;
    }
    let mounted = true;
    void loadOfficialHorizontalLogoDataUrl().then((url) => {
      if (mounted && url) setCroppedOfficialUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [customLogoDataUrl]);

  const activeSrc = customLogoDataUrl || croppedOfficialUrl;

  return (
    <div className={`flex items-center gap-4 select-none ${className}`}>
      <div className="rounded-lg bg-white px-2.5 py-1.5 border border-[#CBD5E4]/70 dark:border-[#2D394D] shrink-0 flex items-center justify-center">
        {activeSrc ? (
          <img
            src={activeSrc}
            alt="Batang Nutri-Care — DSWD Supplementary Feeding Program Official Horizontal Logo"
            referrerPolicy="no-referrer"
            className={`${compact ? 'h-11' : 'h-14 sm:h-16'} w-auto max-w-[260px] object-contain`}
          />
        ) : (
          /* Instant CSS-cropped official image before canvas finishes (zero broken/blank flash) */
          <div
            className={`${compact ? 'h-11 w-[104px]' : 'h-14 sm:h-16 w-[148px]'} overflow-hidden relative`}
          >
            <img
              src={OFFICIAL_BATANG_NUTRICARE_SRC}
              alt="Batang Nutri-Care — DSWD Supplementary Feeding Program Official Horizontal Logo"
              referrerPolicy="no-referrer"
              className="absolute max-w-none"
              style={{
                width: '178.5%',
                left: '-39.3%',
                top: '-39.5%',
              }}
            />
          </div>
        )}
      </div>

      {!compact && (
        <div className="hidden sm:block pl-3.5 border-l border-[#CBD5E4] dark:border-[#2D394D] min-w-0">
          <p className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] leading-snug">
            DSWD Field Office XII · CY 2026
          </p>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5 leading-snug">
            BNIS Intake · Offline Masterlist, WHO Nutritional Status &amp; Document Studio
          </p>
        </div>
      )}
    </div>
  );
};
