import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Grid2x2,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Sparkles,
  Upload,
} from 'lucide-react';
import { COPY_TEXT } from '../data/presets';
import {
  BrushMode,
  CropTransform,
  CutoutEngine,
  DetectedPortrait,
  Language,
  PassportPreset,
} from '../types/passport';

interface StudioCanvasProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  activeTab: 'single' | 'sheet';
  onTabChange: (tab: 'single' | 'sheet') => void;
  showGuides: boolean;
  onToggleGuides: () => void;
  isComparingOriginal: boolean;
  onCompareOriginalChange: (comparing: boolean) => void;
  onAutoAlign: () => void;
  onResetAll: () => void;
  onChangePhoto: () => void;
  singleCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  sheetCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  preset: PassportPreset;
  outputDims: { width: number; height: number; widthMm: number; heightMm: number };
  detected: DetectedPortrait | null;
  transform: CropTransform;
  onTransformChange: (next: CropTransform) => void;
  brushMode: BrushMode;
  brushSize: number;
  onBrushStroke: (
    normX: number,
    normY: number,
    prevNormX: number,
    prevNormY: number,
    mode: 'restore' | 'erase'
  ) => void;
  sheetMeta: { paperName: string; copies: number; maxCopies: number };
  renderVersion: number;
  cutoutEngine: CutoutEngine | null;
  isReadyPhotoMode?: boolean;
  onConvertReadyToAi?: () => void;
  onQuickDownloadJpg: () => void;
  onUseInCv: () => void;
}

export const StudioCanvas: React.FC<StudioCanvasProps> = ({
  lang,
  onToggleLang,
  activeTab,
  onTabChange,
  showGuides,
  onToggleGuides,
  isComparingOriginal,
  onCompareOriginalChange,
  onAutoAlign,
  onResetAll,
  onChangePhoto,
  singleCanvasRef,
  sheetCanvasRef,
  preset,
  outputDims,
  detected,
  transform,
  onTransformChange,
  brushMode,
  brushSize,
  onBrushStroke,
  sheetMeta,
  renderVersion,
  cutoutEngine,
  isReadyPhotoMode = false,
  onConvertReadyToAi,
  onQuickDownloadJpg,
  onUseInCv,
}) => {
  const t = COPY_TEXT[lang];
  const stageRef = useRef<HTMLDivElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetDisplayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [brushHover, setBrushHover] = useState<{
    x: number;
    y: number;
    diameterPx: number;
  } | null>(null);

  const [dragState, setDragState] = useState<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    lastBrushX: number;
    lastBrushY: number;
  } | null>(null);

  // Sync offscreen high-res passport canvas to visible crisp preview canvas
  useEffect(() => {
    const src = singleCanvasRef.current;
    const dst = displayCanvasRef.current;
    if (!src || !dst || activeTab !== 'single') return;
    if (src.width === 0 || src.height === 0) return;

    dst.width = src.width;
    dst.height = src.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(src, 0, 0);
    }
  }, [renderVersion, activeTab, singleCanvasRef]);

  // Sync offscreen 300 DPI print sheet canvas to visible sheet preview canvas
  useEffect(() => {
    const src = sheetCanvasRef.current;
    const dst = sheetDisplayCanvasRef.current;
    if (!src || !dst || activeTab !== 'sheet') return;
    if (src.width === 0 || src.height === 0) return;

    dst.width = src.width;
    dst.height = src.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(src, 0, 0);
    }
  }, [renderVersion, activeTab, sheetCanvasRef]);

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const el = displayCanvasRef.current;
    if (!el) return { nx: 0.5, ny: 0.5 };
    const rect = el.getBoundingClientRect();
    return {
      nx: (clientX - rect.left) / Math.max(1, rect.width),
      ny: (clientY - rect.top) / Math.max(1, rect.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'single') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormalizedCoords(e.clientX, e.clientY);

    if (brushMode !== 'none') {
      onBrushStroke(nx, ny, nx, ny, brushMode);
      setDragState({
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origOffsetX: transform.offsetX,
        origOffsetY: transform.offsetY,
        lastBrushX: nx,
        lastBrushY: ny,
      });
    } else {
      setDragState({
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origOffsetX: transform.offsetX,
        origOffsetY: transform.offsetY,
        lastBrushX: nx,
        lastBrushY: ny,
      });
    }
  };

  const updateBrushHover = (clientX: number, clientY: number) => {
    const el = displayCanvasRef.current;
    if (!el || brushMode === 'none' || activeTab !== 'single') {
      setBrushHover(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const scale = rect.width / Math.max(1, outputDims.width);
    setBrushHover({
      x: clientX - rect.left,
      y: clientY - rect.top,
      diameterPx: Math.max(6, brushSize * scale),
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    updateBrushHover(e.clientX, e.clientY);
    if (!dragState?.active || activeTab !== 'single') return;
    if (brushMode !== 'none') {
      const { nx, ny } = getNormalizedCoords(e.clientX, e.clientY);
      onBrushStroke(nx, ny, dragState.lastBrushX, dragState.lastBrushY, brushMode);
      setDragState((prev) =>
        prev ? { ...prev, lastBrushX: nx, lastBrushY: ny } : null
      );
      return;
    }

    const rect = displayCanvasRef.current?.getBoundingClientRect();
    const w = rect?.width || 320;
    const h = rect?.height || 400;
    const dx = (e.clientX - dragState.startX) / w;
    const dy = (e.clientY - dragState.startY) / h;

    onTransformChange({
      ...transform,
      offsetX: Number(Math.max(-0.85, Math.min(0.85, dragState.origOffsetX + dx)).toFixed(4)),
      offsetY: Number(Math.max(-0.85, Math.min(0.85, dragState.origOffsetY + dy)).toFixed(4)),
    });
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (activeTab !== 'single' || brushMode !== 'none') return;
    e.preventDefault();
    const delta = -e.deltaY * 0.0012;
    const nextZoom = Math.max(0.65, Math.min(4.0, transform.zoom + delta));
    onTransformChange({
      ...transform,
      zoom: Number(nextZoom.toFixed(3)),
    });
  };

  const eyeLineTopPct = (1 - preset.eyeFromBottomRatio) * 100;
  const crownTopPct = Math.max(5, eyeLineTopPct - preset.headHeightRatio * 42);
  const chinTopPct = Math.min(92, crownTopPct + preset.headHeightRatio * 100);

  return (
    <div className="flex flex-col bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Workspace Toolbar */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        {/* Segmented Single / Print Sheet switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => onTabChange('single')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'single'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.singleTab}</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('sheet')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'sheet'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.sheetTab}</span>
          </button>
        </div>

        {/* Workspace utility controls */}
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'single' && (
            <>
              <button
                type="button"
                onClick={onToggleGuides}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showGuides
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.guidesToggle}</span>
              </button>

              <button
                type="button"
                onPointerDown={() => onCompareOriginalChange(true)}
                onPointerUp={() => onCompareOriginalChange(false)}
                onPointerLeave={() => onCompareOriginalChange(false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer select-none ${
                  isComparingOriginal
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.compareHold}</span>
              </button>

              {isReadyPhotoMode && onConvertReadyToAi ? (
                <button
                  type="button"
                  onClick={onConvertReadyToAi}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'অটো AI ক্রপ ও BG চালু' : 'Apply AI Cutout & Crop'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAutoAlign}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.autoAlign}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.resetAll}</span>
          </button>

          <button
            type="button"
            onClick={onChangePhoto}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.changePhoto}</span>
          </button>

          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>
      </div>

      {/* Main Viewport Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[480px] sm:min-h-[560px] flex flex-col items-center justify-center p-6 sm:p-10 bg-[#F1F5F9]"
      >
        {activeTab === 'single' ? (
          <div className="relative flex flex-col items-center">
            <div
              className="relative shadow-lg border border-slate-300 bg-white overflow-hidden select-none"
              style={{
                width: `min(78vw, ${Math.min(
                  390,
                  Math.round(410 * (outputDims.width / outputDims.height))
                )}px)`,
                aspectRatio: `${outputDims.width} / ${outputDims.height}`,
              }}
            >
              <canvas
                ref={displayCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={() => {
                  setDragState(null);
                  setBrushHover(null);
                }}
                onWheel={handleWheel}
                className={`w-full h-full block touch-none ${
                  brushMode !== 'none' ? 'cursor-none' : 'cursor-grab active:cursor-grabbing'
                }`}
              />

              {/* Circular Brush Cursor Ring */}
              {brushMode !== 'none' && brushHover && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-xs ${
                    brushMode === 'restore'
                      ? 'border-emerald-600 bg-emerald-500/15'
                      : 'border-red-600 bg-red-500/15'
                  }`}
                  style={{
                    left: `${brushHover.x}px`,
                    top: `${brushHover.y}px`,
                    width: `${brushHover.diameterPx}px`,
                    height: `${brushHover.diameterPx}px`,
                  }}
                />
              )}

              {/* Biometric SVG Guides */}
              {showGuides && !isComparingOriginal && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {/* Center vertical axis */}
                  <line
                    x1="50"
                    y1="0"
                    x2="50"
                    y2="100"
                    stroke="rgba(29, 78, 216, 0.35)"
                    strokeWidth="0.4"
                    strokeDasharray="2 2"
                  />
                  {/* Top Crown Line */}
                  <line
                    x1="0"
                    y1={crownTopPct}
                    x2="100"
                    y2={crownTopPct}
                    stroke="#1D4ED8"
                    strokeWidth="0.5"
                    strokeDasharray="3 2"
                  />
                  {/* Eye Band */}
                  <rect
                    x="0"
                    y={eyeLineTopPct - 4}
                    width="100"
                    height="8"
                    fill="rgba(29, 78, 216, 0.08)"
                  />
                  <line
                    x1="0"
                    y1={eyeLineTopPct}
                    x2="100"
                    y2={eyeLineTopPct}
                    stroke="#1D4ED8"
                    strokeWidth="0.6"
                  />
                  {/* Chin Line */}
                  <line
                    x1="0"
                    y1={chinTopPct}
                    x2="100"
                    y2={chinTopPct}
                    stroke="#1D4ED8"
                    strokeWidth="0.5"
                    strokeDasharray="3 2"
                  />
                  {/* Head Oval */}
                  <ellipse
                    cx="50"
                    cy={(crownTopPct + chinTopPct) / 2}
                    rx="27"
                    ry={(chinTopPct - crownTopPct) / 2}
                    fill="none"
                    stroke="rgba(29, 78, 216, 0.55)"
                    strokeWidth="0.6"
                    strokeDasharray="2.5 2"
                  />
                </svg>
              )}

              {/* Subtle Comparing Label */}
              {isComparingOriginal && (
                <div className="absolute top-2.5 left-2.5 bg-slate-900/85 text-white text-[11px] font-medium px-2 py-1 rounded">
                  {lang === 'bn' ? 'আসল ছবি' : 'Original Photo'}
                </div>
              )}
            </div>

            <p className="mt-4 text-xs text-slate-500 text-center">
              {brushMode !== 'none'
                ? lang === 'bn'
                  ? `ব্রাশ চালু আছে (${brushSize}px) — ছবির উপর ঘষে ঠিক করুন`
                  : `Touch-up brush active (${brushSize}px) — paint directly on the photo`
                : lang === 'bn'
                ? 'ছবিটি ড্র্যাগ করে পজিশন ঠিক করুন · স্ক্রল করে জুম করুন'
                : 'Drag photo to adjust position · Scroll to zoom'}
            </p>

            {/* 1-Click Quick Actions Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onQuickDownloadJpg}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'পাসপোর্ট ছবি ডাউনলোড' : 'Download Passport Photo'}</span>
              </button>
              <button
                type="button"
                onClick={() => onTabChange('sheet')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? '৪×৬ প্রিন্ট শিট দেখুন' : 'View 4×6 Print Sheet'}</span>
              </button>
              <button
                type="button"
                onClick={onUseInCv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'CV-তে ব্যবহার করুন' : 'Use in CV Maker'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center">
            <div
              id="print-sheet-target"
              className="bg-white border border-slate-300 shadow-lg max-w-full overflow-hidden"
            >
              <canvas
                ref={sheetDisplayCanvasRef}
                className="max-w-full max-h-[500px] w-auto h-auto block"
              />
            </div>
            <p className="mt-4 text-xs font-mono tabular-nums text-slate-600">
              {sheetMeta.paperName} · {sheetMeta.copies} / {sheetMeta.maxCopies}{' '}
              {lang === 'bn' ? 'কপি' : 'copies'} · 300 DPI
            </p>
          </div>
        )}
      </div>

      {/* Bottom Clean Metadata Bar (Zero Pills) */}
      <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
          <span className="font-medium text-slate-800">
            {lang === 'bn' ? preset.nameBn : preset.name}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {outputDims.widthMm} × {outputDims.heightMm} mm
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {outputDims.width} × {outputDims.height} px
          </span>
          <span aria-hidden="true">·</span>
          <span>{preset.dpi} DPI</span>
        </div>

        {detected && (
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            {cutoutEngine ? (
              <>
                <span className="text-slate-700 font-medium">
                  {cutoutEngine === 'isnet-fp16'
                    ? 'IS-Net HD AI'
                    : cutoutEngine === 'isnet-quint8'
                    ? 'IS-Net AI'
                    : cutoutEngine === 'mediapipe'
                    ? 'Neural AI'
                    : 'Edge Cutout'}
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : isReadyPhotoMode ? (
              <>
                <span className="text-slate-700 font-medium">
                  {lang === 'bn' ? 'রেডি ফটো মোড' : 'Ready Photo Mode'}
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span>
              {lang === 'bn' ? 'সোর্স:' : 'Source:'} {detected.sourceWidth} ×{' '}
              {detected.sourceHeight} px
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {lang === 'bn' ? 'ফেস লক:' : 'Face Lock:'}{' '}
              {Math.round(detected.confidence * 100)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
