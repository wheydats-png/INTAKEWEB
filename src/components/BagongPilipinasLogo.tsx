import React from 'react';
import { isSafeRasterDataUrl } from '../utils/security';

let cachedBagongPilipinasJpeg: string | null = null;

/**
 * Re-encodes any raster image data URL onto a crisp white background as a print-safe RGB JPEG
 * so jsPDF embeds it natively (/DCTDecode) with zero alpha/SMask viewer compatibility issues.
 */
export function normalizeImageForPdf(
  dataUrl: string,
  maxDimension = 480
): Promise<{ dataUrl: string; aspectRatio: number; format: 'JPEG' | 'PNG' } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight) {
          resolve(null);
          return;
        }
        const ratio = img.naturalWidth / img.naturalHeight;
        const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
        const outW = Math.max(1, Math.round(img.naturalWidth * scale));
        const outH = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl,
            aspectRatio: ratio,
            format: dataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG',
          });
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, outW, outH);

        const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
        resolve({ dataUrl: jpegUrl, aspectRatio: ratio, format: 'JPEG' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Generates a crisp, print-grade RGB JPEG of the built-in Bagong Pilipinas
 * government emblem for offline PDF letterheads, or resolves a user-uploaded official override.
 */
export async function resolveBagongPilipinasForPdf(
  customOverrideDataUrl?: string | null
): Promise<{ dataUrl: string; aspectRatio: number; format: 'JPEG' | 'PNG' }> {
  if (customOverrideDataUrl && isSafeRasterDataUrl(customOverrideDataUrl)) {
    const normalized = await normalizeImageForPdf(customOverrideDataUrl, 480);
    if (normalized) return normalized;
  }

  if (cachedBagongPilipinasJpeg) {
    return { dataUrl: cachedBagongPilipinasJpeg, aspectRatio: 1.05, format: 'JPEG' };
  }

  const svgMarkup = buildBagongPilipinasSvgMarkup();
  const dataUrl = await rasterizeSvgToJpeg(svgMarkup, 420, 400);
  if (dataUrl) {
    cachedBagongPilipinasJpeg = dataUrl;
  }
  return { dataUrl, aspectRatio: 1.05, format: 'JPEG' };
}

/**
 * Resolves an optional uploaded LGU Official Seal / Logo for the PDF header.
 */
export async function resolveLguLogoForPdf(
  lguLogoDataUrl?: string | null
): Promise<{ dataUrl: string; aspectRatio: number; format: 'JPEG' | 'PNG' } | null> {
  if (!lguLogoDataUrl || !isSafeRasterDataUrl(lguLogoDataUrl)) {
    return null;
  }
  return normalizeImageForPdf(lguLogoDataUrl, 480);
}

function rasterizeSvgToJpeg(svgString: string, width: number, height: number): Promise<string> {
  return new Promise((resolve) => {
    try {
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve('');
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.94));
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve('');
      };
      img.src = url;
    } catch {
      resolve('');
    }
  });
}

function buildBagongPilipinasSvgMarkup(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 200" width="420" height="400">
  <rect width="210" height="200" fill="none"/>
  <!-- Outer subtle white seal backing -->
  <circle cx="105" cy="86" r="72" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
  <!-- Flowing Blue Ribbon Arc (Top Left) -->
  <path d="M 42 78 C 46 38, 86 20, 128 28 C 148 32, 162 44, 168 58 C 154 46, 134 39, 110 41 C 80 43, 58 58, 52 84 Z" fill="#0038A8"/>
  <!-- Flowing Red Ribbon Arc (Bottom Right) -->
  <path d="M 168 92 C 164 132, 124 152, 82 144 C 62 140, 48 128, 42 114 C 56 126, 76 133, 100 131 C 130 129, 152 114, 158 88 Z" fill="#CE1126"/>
  <!-- Dynamic Secondary Blue & Red Accent Sweeps -->
  <path d="M 52 58 C 68 34, 104 26, 136 36 C 110 34, 78 44, 62 68 Z" fill="#1D5BD6" opacity="0.85"/>
  <path d="M 158 114 C 142 138, 106 146, 74 136 C 100 138, 132 128, 148 104 Z" fill="#E32636" opacity="0.85"/>
  <!-- Golden 8-Ray Philippine Sun -->
  <g transform="translate(105, 86)" fill="#FCD116" stroke="#D99B00" stroke-width="1">
    <polygon points="0,-38 5,-22 -5,-22"/>
    <polygon points="0,38 5,22 -5,22"/>
    <polygon points="-38,0 -22,5 -22,-5"/>
    <polygon points="38,0 22,5 22,-5"/>
    <polygon points="-27,-27 -13,-18 -18,-13"/>
    <polygon points="27,-27 18,-13 13,-18"/>
    <polygon points="-27,27 -18,13 -13,18"/>
    <polygon points="27,27 13,18 18,13"/>
    <circle cx="0" cy="0" r="18" fill="#FCD116" stroke="#D99B00" stroke-width="1.5"/>
  </g>
  <!-- 3 Golden Stars -->
  <g fill="#FCD116" stroke="#B88000" stroke-width="0.6">
    <polygon points="105,36 107,41 112,41 108,44 109.5,49 105,46 100.5,49 102,44 98,41 103,41"/>
    <polygon points="58,98 59.8,102.5 64.5,102.5 60.8,105.2 62,109.8 58,107 54,109.8 55.2,105.2 51.5,102.5 56.2,102.5"/>
    <polygon points="152,72 153.8,76.5 158.5,76.5 154.8,79.2 156,83.8 152,81 148,83.8 149.2,79.2 145.5,76.5 150.2,76.5"/>
  </g>
  <!-- Official Typography Lockup -->
  <text x="105" y="176" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="18.5" letter-spacing="1.2" fill="#0038A8">BAGONG</text>
  <text x="105" y="194" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="18.5" letter-spacing="1.5" fill="#CE1126">PILIPINAS</text>
</svg>`;
}

interface BagongPilipinasBadgeProps {
  customOverrideDataUrl?: string | null;
  className?: string;
}

export const BagongPilipinasLogo: React.FC<BagongPilipinasBadgeProps> = ({
  customOverrideDataUrl,
  className = 'h-14 w-auto',
}) => {
  if (customOverrideDataUrl && isSafeRasterDataUrl(customOverrideDataUrl)) {
    return (
      <img
        src={customOverrideDataUrl}
        alt="Bagong Pilipinas Official Emblem"
        className={`${className} object-contain select-none`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 210 200"
      className={`${className} select-none`}
      role="img"
      aria-label="Bagong Pilipinas Official Emblem"
    >
      <circle cx="105" cy="86" r="72" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="2" />
      <path
        d="M 42 78 C 46 38, 86 20, 128 28 C 148 32, 162 44, 168 58 C 154 46, 134 39, 110 41 C 80 43, 58 58, 52 84 Z"
        fill="#0038A8"
      />
      <path
        d="M 168 92 C 164 132, 124 152, 82 144 C 62 140, 48 128, 42 114 C 56 126, 76 133, 100 131 C 130 129, 152 114, 158 88 Z"
        fill="#CE1126"
      />
      <path
        d="M 52 58 C 68 34, 104 26, 136 36 C 110 34, 78 44, 62 68 Z"
        fill="#1D5BD6"
        opacity="0.85"
      />
      <path
        d="M 158 114 C 142 138, 106 146, 74 136 C 100 138, 132 128, 148 104 Z"
        fill="#E32636"
        opacity="0.85"
      />
      <g transform="translate(105, 86)" fill="#FCD116" stroke="#D99B00" strokeWidth="1">
        <polygon points="0,-38 5,-22 -5,-22" />
        <polygon points="0,38 5,22 -5,22" />
        <polygon points="-38,0 -22,5 -22,-5" />
        <polygon points="38,0 22,5 22,-5" />
        <polygon points="-27,-27 -13,-18 -18,-13" />
        <polygon points="27,-27 18,-13 13,-18" />
        <polygon points="-27,27 -18,13 -13,18" />
        <polygon points="27,27 13,18 18,13" />
        <circle cx="0" cy="0" r="18" fill="#FCD116" stroke="#D99B00" strokeWidth="1.5" />
      </g>
      <g fill="#FCD116" stroke="#B88000" strokeWidth="0.6">
        <polygon points="105,36 107,41 112,41 108,44 109.5,49 105,46 100.5,49 102,44 98,41 103,41" />
        <polygon points="58,98 59.8,102.5 64.5,102.5 60.8,105.2 62,109.8 58,107 54,109.8 55.2,105.2 51.5,102.5 56.2,102.5" />
        <polygon points="152,72 153.8,76.5 158.5,76.5 154.8,79.2 156,83.8 152,81 148,83.8 149.2,79.2 145.5,76.5 150.2,76.5" />
      </g>
      <text
        x="105"
        y="176"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="800"
        fontSize="18.5"
        letterSpacing="1.2"
        fill="#0038A8"
      >
        BAGONG
      </text>
      <text
        x="105"
        y="194"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="800"
        fontSize="18.5"
        letterSpacing="1.5"
        fill="#CE1126"
      >
        PILIPINAS
      </text>
    </svg>
  );
};
