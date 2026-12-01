import React, { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Camera,
  Download,
  Printer,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Language } from '../types/passport';
import { NidLayoutSettings, NidSideState } from '../types/tools';
import { CameraModal } from './CameraModal';

interface NidPdfMakerProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  registerDownloadPdf?: (fn: (() => void) | null) => void;
}

const DEFAULT_SIDE: NidSideState = {
  img: null,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  enhanceScan: true,
  brightness: 10,
  contrast: 22,
};

// Standard ISO/IEC 7810 ID-1 card dimensions in mm (85.6 x 54 mm)
const CARD_W_MM = 85.6;
const CARD_H_MM = 54.0;
const CARD_DPI = 300;
const PX_PER_MM = CARD_DPI / 25.4;

function applyAiDocumentScanClean(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Estimate highlight white point (88th percentile luminance) to lift dim room paper evenly
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < d.length; i += 16) {
    const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
    hist[lum]++;
    total++;
  }
  let acc = 0;
  let whitePoint = 225;
  const targetCount = Math.round(total * 0.88);
  for (let l = 0; l < 256; l++) {
    acc += hist[l];
    if (acc >= targetCount) {
      whitePoint = Math.max(150, Math.min(248, l));
      break;
    }
  }

  const gain = 246 / whitePoint;
  for (let i = 0; i < d.length; i += 4) {
    // Stretch brightness & deepen dark ink/text gently
    for (let c = 0; c < 3; c++) {
      let v = d[i + c] * gain;
      if (v < 95) {
        v = v * 0.88;
      } else if (v > 205) {
        v = 205 + (v - 205) * 1.18;
      }
      d[i + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }

  // Gentle unsharp pass for crisp NID text & QR readability
  const copy = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const blur =
          (copy[i - w * 4 + c] +
            copy[i + w * 4 + c] +
            copy[i - 4 + c] +
            copy[i + 4 + c] +
            copy[i + c] * 4) /
          8;
        d[i + c] = Math.max(0, Math.min(255, Math.round(copy[i + c] + (copy[i + c] - blur) * 0.45)));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function renderCardToCanvas(side: NidSideState, outW: number, outH: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);

  if (!side.img) return canvas;

  const srcW = side.img.naturalWidth || side.img.width;
  const srcH = side.img.naturalHeight || side.img.height;
  const rad = (side.rotation * Math.PI) / 180;
  const isOddRot = Math.abs(Math.round(side.rotation / 90)) % 2 === 1;
  const effW = isOddRot ? srcH : srcW;
  const effH = isOddRot ? srcW : srcH;

  const baseScale =
    effW / effH > outW / outH ? outH / effH : outW / effW;
  const drawW = srcW * baseScale * side.zoom;
  const drawH = srcH * baseScale * side.zoom;

  ctx.save();
  ctx.translate(
    outW * 0.5 + side.offsetX * outW,
    outH * 0.5 + side.offsetY * outH
  );
  ctx.rotate(rad);

  if (side.enhanceScan) {
    ctx.filter = `brightness(${100 + side.brightness}%) contrast(${100 + side.contrast}%) saturate(106%)`;
  }
  ctx.drawImage(side.img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (side.enhanceScan) {
    applyAiDocumentScanClean(ctx, outW, outH);
  }

  return canvas;
}

export const NidPdfMaker: React.FC<NidPdfMakerProps> = ({
  lang,
  onToggleLang,
  registerDownloadPdf,
}) => {
  const [front, setFront] = useState<NidSideState>(DEFAULT_SIDE);
  const [back, setBack] = useState<NidSideState>(DEFAULT_SIDE);
  const [cameraTarget, setCameraTarget] = useState<'front' | 'back' | null>(null);
  const [layout, setLayout] = useState<NidLayoutSettings>({
    arrangement: 'stacked',
    scale: 1.25,
    showBorder: true,
    showLabel: true,
    labelText: 'National Identity Card (NID) Copy',
  });
  const [isExporting, setIsExporting] = useState(false);
  const a4CanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadSideUrl = (url: string, target: 'front' | 'back', revoke = false) => {
    const img = new Image();
    img.onload = () => {
      const setter = target === 'front' ? setFront : setBack;
      setter((prev) => ({
        ...prev,
        img,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
      }));
      if (revoke) URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const loadSideFile = (file: File, target: 'front' | 'back') => {
    const url = URL.createObjectURL(file);
    loadSideUrl(url, target, true);
  };

  // Render crisp A4 sheet preview whenever front, back, or layout changes
  useEffect(() => {
    const canvas = a4CanvasRef.current;
    if (!canvas) return;
    const a4W = Math.round(210 * PX_PER_MM); // 2480 px
    const a4H = Math.round(297 * PX_PER_MM); // 3508 px
    canvas.width = a4W;
    canvas.height = a4H;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, a4W, a4H);

    let topY = Math.round(22 * PX_PER_MM);

    if (layout.showLabel && layout.labelText.trim()) {
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 ${Math.round(5.2 * PX_PER_MM)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(layout.labelText.trim(), a4W / 2, topY);
      topY += Math.round(14 * PX_PER_MM);
    }

    const cardW = Math.round(CARD_W_MM * layout.scale * PX_PER_MM);
    const cardH = Math.round(CARD_H_MM * layout.scale * PX_PER_MM);

    const drawCardSlot = (
      side: NidSideState,
      x: number,
      y: number,
      placeholderLabel: string
    ) => {
      if (side.img) {
        const rendered = renderCardToCanvas(side, cardW, cardH);
        ctx.drawImage(rendered, x, y, cardW, cardH);
      } else {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(x, y, cardW, cardH);
        ctx.fillStyle = '#94A3B8';
        ctx.font = `500 ${Math.round(4 * PX_PER_MM)}px "DM Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(placeholderLabel, x + cardW / 2, y + cardH / 2);
      }

      if (layout.showBorder || !side.img) {
        ctx.strokeStyle = side.img ? '#94A3B8' : '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cardW, cardH);
      }
    };

    if (layout.arrangement === 'stacked') {
      const cx = Math.round((a4W - cardW) / 2);
      const gap = Math.round(16 * PX_PER_MM);
      drawCardSlot(front, cx, topY, 'NID Front Side');
      drawCardSlot(back, cx, topY + cardH + gap, 'NID Back Side');
    } else {
      const gap = Math.round(10 * PX_PER_MM);
      const totalW = cardW * 2 + gap;
      const startX = Math.round((a4W - totalW) / 2);
      // Fit side-by-side cleanly within 210mm A4 width
      const maxSingleW = Math.round((a4W - 24 * PX_PER_MM - gap) / 2);
      const fitRatio = cardW > maxSingleW ? maxSingleW / cardW : 1;
      const fw = Math.round(cardW * fitRatio);
      const fh = Math.round(cardH * fitRatio);
      const sx = Math.round((a4W - (fw * 2 + gap)) / 2);

      const drawScaledSlot = (side: NidSideState, x: number, y: number, label: string) => {
        if (side.img) {
          const rendered = renderCardToCanvas(side, fw, fh);
          ctx.drawImage(rendered, x, y, fw, fh);
        } else {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(x, y, fw, fh);
          ctx.fillStyle = '#94A3B8';
          ctx.font = `500 ${Math.round(3.6 * PX_PER_MM)}px "DM Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(label, x + fw / 2, y + fh / 2);
        }
        if (layout.showBorder || !side.img) {
          ctx.strokeStyle = side.img ? '#94A3B8' : '#CBD5E1';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, fw, fh);
        }
      };

      drawScaledSlot(front, sx, topY, 'NID Front');
      drawScaledSlot(back, sx + fw + gap, topY, 'NID Back');
      void startX;
    }
  }, [front, back, layout]);

  const handleDownloadPdf = async () => {
    const canvas = a4CanvasRef.current;
    if (!canvas) return;
    setIsExporting(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
      doc.addImage(dataUrl, 'JPEG', 0, 0, 210, 297);
      doc.save('nid_card_a4.pdf');
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    if (!registerDownloadPdf) return;
    registerDownloadPdf(() => {
      if (front.img || back.img) {
        handleDownloadPdf();
      } else {
        window.print();
      }
    });
    return () => registerDownloadPdf(null);
  });

  const handleDownloadPng = () => {
    const canvas = a4CanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nid_card_a4_300dpi.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }, 'image/png');
  };

  const renderCardEditor = (
    side: NidSideState,
    setSide: React.Dispatch<React.SetStateAction<NidSideState>>,
    target: 'front' | 'back',
    title: string
  ) => (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-slate-900">{title}</h2>
        <div className="flex items-center gap-2">
          {side.img && (
            <button
              type="button"
              onClick={() => setSide(DEFAULT_SIDE)}
              className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'মুছুন' : 'Clear'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCameraTarget(target)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'ক্যামেরা' : 'Camera'}</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{side.img ? (lang === 'bn' ? 'বদলান' : 'Replace') : (lang === 'bn' ? 'ছবি দিন' : 'Upload')}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  loadSideFile(file, target);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
      </div>

      {!side.img ? (
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) loadSideFile(f, target);
          }}
          className="block border-2 border-dashed border-slate-300 hover:border-blue-600 bg-slate-50/70 rounded-xl p-6 text-center cursor-pointer transition-colors"
        >
          <p className="text-xs font-medium text-slate-700">
            {lang === 'bn'
              ? 'ছবি এখানে ড্রপ করুন অথবা ক্লিক করে আপলোড করুন'
              : 'Drop card photo here or click to browse'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            85.6 × 54 mm (ID-1 Standard)
          </p>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                loadSideFile(file, target);
                e.target.value = '';
              }
            }}
          />
        </label>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{lang === 'bn' ? 'জুম' : 'Zoom'}</span>
                <span className="font-mono tabular-nums">{side.zoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.7}
                max={2.8}
                step={0.02}
                value={side.zoom}
                onChange={(e) => setSide({ ...side, zoom: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{lang === 'bn' ? 'সোজা করুন' : 'Straighten'}</span>
                <span className="font-mono tabular-nums">{side.rotation}°</span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={side.rotation}
                onChange={(e) => setSide({ ...side, rotation: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{lang === 'bn' ? 'ডান-বাম' : 'Pan X'}</span>
                <span className="font-mono tabular-nums">{Math.round(side.offsetX * 100)}%</span>
              </div>
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.01}
                value={side.offsetX}
                onChange={(e) => setSide({ ...side, offsetX: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{lang === 'bn' ? 'উপর-নিচ' : 'Pan Y'}</span>
                <span className="font-mono tabular-nums">{Math.round(side.offsetY * 100)}%</span>
              </div>
              <input
                type="range"
                min={-0.5}
                max={0.5}
                step={0.01}
                value={side.offsetY}
                onChange={(e) => setSide({ ...side, offsetY: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={side.enhanceScan}
                onChange={(e) => setSide({ ...side, enhanceScan: e.target.checked })}
                className="accent-blue-700 rounded cursor-pointer"
              />
              <Sparkles className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>{lang === 'bn' ? 'ফ্রি AI স্ক্যান ক্লিয়ার' : 'Free AI Scan Clean'}</span>
            </label>

            <button
              type="button"
              onClick={() =>
                setSide({ ...side, rotation: ((side.rotation + 90 + 180) % 360) - 180 })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>90°</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section className="max-w-[1360px] mx-auto px-6 py-8">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {lang === 'bn' ? 'NID কার্ড PDF মেকার' : 'NID & ID Card PDF Maker'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'এনআইডি কার্ডের সামনের ও পিছনের ছবি আপলোড করে সঠিক মাপের A4 PDF বানান।'
              : 'Combine front and back ID card photos onto an A4 sheet with scan enhancement and instant PDF export.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isExporting || (!front.img && !back.img)}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'NID PDF ডাউনলোড' : 'Download NID PDF'}</span>
          </button>

          <button
            type="button"
            disabled={!front.img && !back.img}
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>PNG</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print A4'}</span>
          </button>

          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5 print:hidden">
          {renderCardEditor(
            front,
            setFront,
            'front',
            lang === 'bn' ? '০১. সামনের অংশ (Front Side)' : '01. Front Side'
          )}
          {renderCardEditor(
            back,
            setBack,
            'back',
            lang === 'bn' ? '০২. পিছনের অংশ (Back Side)' : '02. Back Side'
          )}

          {/* A4 Layout Options */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'A4 পেজ সেটিংস' : 'A4 Page Layout'}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-600">
                  {lang === 'bn' ? 'সাজানো' : 'Arrangement'}
                </span>
                <select
                  value={layout.arrangement}
                  onChange={(e) =>
                    setLayout({
                      ...layout,
                      arrangement: e.target.value as 'stacked' | 'side-by-side',
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="stacked">
                    {lang === 'bn' ? 'উপর-নিচ (Stacked)' : 'Top & Bottom (Stacked)'}
                  </option>
                  <option value="side-by-side">
                    {lang === 'bn' ? 'পাশাপাশি (Side by Side)' : 'Side by Side'}
                  </option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-slate-600">
                  {lang === 'bn' ? 'কার্ডের স্কেল' : 'Card Scale'}
                </span>
                <select
                  value={String(layout.scale)}
                  onChange={(e) =>
                    setLayout({
                      ...layout,
                      scale: Number(e.target.value) as 1 | 1.25,
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="1">1.0× (85.6 × 54 mm Actual)</option>
                  <option value="1.25">1.25× (Clear Photocopy Size)</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layout.showBorder}
                  onChange={(e) => setLayout({ ...layout, showBorder: e.target.checked })}
                  className="accent-blue-700 rounded cursor-pointer"
                />
                <span>{lang === 'bn' ? 'বর্ডার লাইন' : 'Thin Card Border'}</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={layout.showLabel}
                  onChange={(e) => setLayout({ ...layout, showLabel: e.target.checked })}
                  className="accent-blue-700 rounded cursor-pointer"
                />
                <span>{lang === 'bn' ? 'শিরোনাম' : 'Header Title'}</span>
              </label>
            </div>

            {layout.showLabel && (
              <input
                type="text"
                value={layout.labelText}
                onChange={(e) => setLayout({ ...layout, labelText: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                placeholder="Document title"
              />
            )}
          </div>
        </div>

        {/* Right Live A4 Preview */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center bg-[#E2E8F0]/70 border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div
            id="print-sheet-target"
            className="bg-white border border-slate-300 shadow-lg max-w-[520px] w-full aspect-[210/297] overflow-hidden"
          >
            <canvas ref={a4CanvasRef} className="w-full h-full block" />
          </div>
          <p className="mt-3 text-xs font-mono tabular-nums text-slate-600 print:hidden">
            A4 (210 × 297 mm) · 300 DPI · ID-1 Card ({CARD_W_MM} × {CARD_H_MM} mm)
          </p>
        </div>
      </div>
      <CameraModal
        isOpen={cameraTarget !== null}
        lang={lang}
        mode="document"
        onClose={() => setCameraTarget(null)}
        onCapture={(dataUrl) => {
          if (cameraTarget) {
            loadSideUrl(dataUrl, cameraTarget, false);
          }
        }}
      />
    </section>
  );
};
