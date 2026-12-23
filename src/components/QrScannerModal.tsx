import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, QrCode, Search, X } from 'lucide-react';
import { ChildRecord } from '../types/bnis';
import { formatChildIntakeName } from '../utils/formatters';

interface QrScannerModalProps {
  allChildren: ChildRecord[];
  onFoundChild: (child: ChildRecord) => void;
  onClose: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  allChildren,
  onFoundChild,
  onClose,
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const lookupCode = (raw: string) => {
    const cleaned = raw.trim().toUpperCase();
    if (!cleaned) return;
    // Extract CDC26-XXXXXX even if QR contains extra metadata lines
    const codeMatch = cleaned.match(/CDC26-[A-Z0-9]+/);
    const searchCode = codeMatch ? codeMatch[0] : cleaned;

    const found = allChildren.find(
      (c) =>
        c.childCode.toUpperCase() === searchCode ||
        c.childPsn.replace(/[-\s]/g, '') === cleaned.replace(/[-\s]/g, '')
    );

    if (found) {
      stopCamera();
      onFoundChild(found);
    } else {
      setStatusMessage(`No child found matching code "${searchCode}".`);
    }
  };

  const startCamera = async () => {
    setStatusMessage(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatusMessage('Webcam access is unavailable in this browser. Use a USB scanner or type the code below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
          scanLoop();
        }
      }, 100);
    } catch {
      setStatusMessage('Camera permission denied or no webcam found. You can still scan with a USB barcode scanner.');
    }
  };

  const scanLoop = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height);
        if (decoded && decoded.data) {
          lookupCode(decoded.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanLoop);
  };

  const quickMatches = codeInput.trim().length >= 2
    ? allChildren
        .filter(
          (c) =>
            c.childCode.toLowerCase().includes(codeInput.trim().toLowerCase()) ||
            formatChildIntakeName(c).toLowerCase().includes(codeInput.trim().toLowerCase())
        )
        .slice(0, 5)
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-[#2962B2] dark:text-[#8FB8FF]" />
            <div>
              <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
                QR / USB Barcode Weighing Lookup
              </h3>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                Scan a student ID card to open their weighing record immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* USB Scanner / Keyboard Wedge Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupCode(codeInput);
            }}
            className="space-y-1.5"
          >
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
              USB Barcode Scanner or Student Code (e.g., CDC26-XXXXXX)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#4B5669] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    setStatusMessage(null);
                  }}
                  placeholder="Scan barcode or type CDC26-..."
                  className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-9 pr-3 py-2 text-sm font-mono-num text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap cursor-pointer"
              >
                Open Weighing
              </button>
            </div>
          </form>

          {quickMatches.length > 0 && (
            <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D] overflow-hidden">
              {quickMatches.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onFoundChild(ch);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#DCE9FF]/40 dark:hover:bg-[#1A335C]/50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] truncate">
                    {formatChildIntakeName(ch)}
                  </span>
                  <span className="text-xs font-mono-num text-[#2962B2] dark:text-[#8FB8FF] shrink-0">
                    {ch.childCode}
                  </span>
                </button>
              ))}
            </div>
          )}

          {statusMessage && (
            <div className="rounded-lg bg-[#FFF0D1] dark:bg-[#3D2B0D] px-3.5 py-2.5 text-xs font-medium text-[#9C5900] dark:text-[#FFCA6B]">
              {statusMessage}
            </div>
          )}

          {/* Webcam QR Viewport */}
          <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-[#11161F] overflow-hidden">
            {cameraActive ? (
              <div className="relative aspect-video">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-44 h-44 border-2 border-[#8FB8FF] rounded-xl" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-black/75 px-3 py-1.5 text-xs font-semibold text-white hover:bg-black cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Stop Webcam
                </button>
              </div>
            ) : (
              <div className="py-8 px-4 text-center">
                <Camera className="w-7 h-7 text-[#8FB8FF] mx-auto" />
                <p className="mt-2 text-xs text-slate-300">
                  Use your laptop webcam to read printed Student QR ID Cards offline
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Start Webcam QR Scanner
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
