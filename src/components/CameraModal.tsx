import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { Language } from '../types/passport';

interface CameraModalProps {
  isOpen: boolean;
  lang: Language;
  mode?: 'portrait' | 'document';
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  isOpen,
  lang,
  mode = 'portrait',
  onClose,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setError(null);
    setReady(false);

    navigator.mediaDevices
      ?.getUserMedia({
        video: {
          facingMode: mode === 'document' ? 'environment' : 'user',
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            lang === 'bn'
              ? 'ক্যামেরা চালু করা যায়নি। অনুগ্রহ করে ব্রাউজারে ক্যামেরা পারমিশন দিন অথবা ফাইল আপলোড করুন।'
              : 'Camera access was blocked or unavailable. Please grant permission or upload a photo file.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, lang, mode]);

  if (!isOpen) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (mode === 'portrait') {
      // Mirror horizontally to match natural selfie preview
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    onCapture(canvas.toDataURL('image/jpeg', 0.95));
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900">
            {mode === 'document'
              ? lang === 'bn'
                ? 'ক্যামেরা দিয়ে ID কার্ডের ছবি তুলুন'
                : 'Capture ID Card Photo'
              : lang === 'bn'
              ? 'ক্যামেরা দিয়ে ছবি তুলুন'
              : 'Take Passport Photo'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          {error ? (
            <div className="py-12 px-4 text-center text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl">
              {error}
            </div>
          ) : (
            <div className="relative aspect-[4/3] bg-slate-900 rounded-xl overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  mode === 'portrait' ? '-scale-x-100' : ''
                }`}
              />
              {mode === 'document' ? (
                <svg
                  viewBox="0 0 400 300"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <rect
                    x="44"
                    y="48"
                    width="312"
                    height="197"
                    rx="10"
                    fill="none"
                    stroke="rgba(255,255,255,0.9)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 400 300"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <ellipse
                    cx="200"
                    cy="132"
                    rx="62"
                    ry="84"
                    fill="none"
                    stroke="rgba(255,255,255,0.85)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  <line
                    x1="150"
                    y1="120"
                    x2="250"
                    y2="120"
                    stroke="rgba(255,255,255,0.45)"
                    strokeWidth="1"
                  />
                </svg>
              )}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {mode === 'document'
                ? lang === 'bn'
                  ? 'কার্ডটি ফ্রেমের ভেতর পরিষ্কারভাবে রাখুন'
                  : 'Align the ID card neatly inside the rectangular frame'
                : lang === 'bn'
                ? 'মুখটি মাঝের বৃত্তের ভেতর রাখুন ও সোজা তাকান'
                : 'Center your face inside the oval and look straight ahead'}
            </p>
            <button
              type="button"
              disabled={!ready || !!error}
              onClick={handleCapture}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>{lang === 'bn' ? 'ছবি তুলুন' : 'Capture'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
