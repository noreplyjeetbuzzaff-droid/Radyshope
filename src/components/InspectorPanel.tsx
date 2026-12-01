import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eraser,
  FileText,
  Move,
  Paintbrush,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  BG_SWATCHES,
  COPY_TEXT,
  PAPER_PRESETS,
  PASSPORT_PRESETS,
} from '../data/presets';
import {
  BrushMode,
  CropTransform,
  DetectedPortrait,
  Language,
  PassportPreset,
  PhotoExifData,
  SheetSettings,
  StudioAdjustments,
} from '../types/passport';

interface InspectorPanelProps {
  lang: Language;
  activeTab: 'single' | 'sheet';
  selectedPreset: PassportPreset;
  onSelectPreset: (presetId: string) => void;
  useCustomSize: boolean;
  onToggleCustomSize: (enabled: boolean) => void;
  customMm: { w: number; h: number };
  onCustomMmChange: (next: { w: number; h: number }) => void;
  adjustments: StudioAdjustments;
  onAdjustmentsChange: (next: StudioAdjustments) => void;
  transform: CropTransform;
  onTransformChange: (next: CropTransform) => void;
  brushMode: BrushMode;
  onBrushModeChange: (mode: BrushMode) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  onClearBrushStrokes: () => void;
  onAutoBalanceLighting: () => void;
  detected: DetectedPortrait | null;
  exifData: PhotoExifData | null;
  outputDims: { width: number; height: number; widthMm: number; heightMm: number };
  sheetSettings: SheetSettings;
  onSheetSettingsChange: (next: SheetSettings) => void;
  maxSheetCopies: number;
  maxFileKb: number | null;
  onMaxFileKbChange: (kb: number | null) => void;
  onDownloadSingle: (format: 'image/png' | 'image/jpeg') => void;
  onDownloadSinglePdf: () => void;
  onDownloadSheet: () => void;
  onDownloadSheetPdf: () => void;
  onPrintSheet: () => void;
  onRerunCutout: () => void;
  isProcessingCutout: boolean;
  isExporting: boolean;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  lang,
  activeTab,
  selectedPreset,
  onSelectPreset,
  useCustomSize,
  onToggleCustomSize,
  customMm,
  onCustomMmChange,
  adjustments,
  onAdjustmentsChange,
  transform,
  onTransformChange,
  brushMode,
  onBrushModeChange,
  brushSize,
  onBrushSizeChange,
  onClearBrushStrokes,
  onAutoBalanceLighting,
  detected,
  exifData,
  outputDims,
  sheetSettings,
  onSheetSettingsChange,
  maxSheetCopies,
  maxFileKb,
  onMaxFileKbChange,
  onDownloadSingle,
  onDownloadSinglePdf,
  onDownloadSheet,
  onDownloadSheetPdf,
  onPrintSheet,
  onRerunCutout,
  isProcessingCutout,
  isExporting,
}) => {
  const t = COPY_TEXT[lang];

  // Compute real biometric readiness metrics from actual source & detection
  const resolutionOk = detected
    ? detected.sourceWidth >= outputDims.width * 0.8 &&
      detected.sourceHeight >= outputDims.height * 0.8
    : true;
  const faceFound = detected ? detected.confidence >= 0.7 : true;
  const tiltOk = Math.abs(transform.rotation) <= 5;
  const bgReady = adjustments.bgEnabled || (detected ? detected.avgLuminance > 90 : true);

  return (
    <aside className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
      {/* 1. Passport & ID Size Preset */}
      <div className="p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {t.presetSection}
          </h2>
          <button
            type="button"
            onClick={() => onToggleCustomSize(!useCustomSize)}
            className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
          >
            {useCustomSize
              ? lang === 'bn'
                ? 'প্রিসেট দেখুন'
                : 'Use Presets'
              : lang === 'bn'
              ? 'কাস্টম মাপ'
              : 'Custom Size'}
          </button>
        </div>

        {!useCustomSize ? (
          <>
            <select
              aria-label={t.presetSection}
              value={selectedPreset.id}
              onChange={(e) => onSelectPreset(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              {PASSPORT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'bn' ? p.nameBn : p.name} ({p.widthMm}×{p.heightMm} mm)
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500">
              {lang === 'bn' ? selectedPreset.noteBn : selectedPreset.note}
            </p>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-slate-600">{t.customWidth}</span>
              <input
                type="number"
                min={15}
                max={120}
                step={0.5}
                value={customMm.w}
                onChange={(e) =>
                  onCustomMmChange({
                    ...customMm,
                    w: Math.max(15, Math.min(120, Number(e.target.value) || 35)),
                  })
                }
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">{t.customHeight}</span>
              <input
                type="number"
                min={15}
                max={150}
                step={0.5}
                value={customMm.h}
                onChange={(e) =>
                  onCustomMmChange({
                    ...customMm,
                    h: Math.max(15, Math.min(150, Number(e.target.value) || 45)),
                  })
                }
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </label>
          </div>
        )}
      </div>

      {/* 2. Studio Background Replacement */}
      <div className="p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {t.bgSection}
          </h2>
          <div className="flex items-center gap-3">
            {adjustments.bgEnabled && (
              <button
                type="button"
                disabled={isProcessingCutout}
                onClick={onRerunCutout}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isProcessingCutout ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{t.rerunCutout}</span>
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={adjustments.bgEnabled}
                onChange={(e) =>
                  onAdjustmentsChange({ ...adjustments, bgEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <span className="text-xs font-medium text-slate-700">
                {adjustments.bgEnabled
                  ? lang === 'bn'
                    ? 'চালু'
                    : 'On'
                  : t.originalBg}
              </span>
            </label>
          </div>
        </div>

        {/* Background Swatches */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAdjustmentsChange({ ...adjustments, bgEnabled: false })}
            title={t.originalBg}
            className={`px-2.5 h-8 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
              !adjustments.bgEnabled
                ? 'border-blue-700 bg-blue-50 text-blue-700'
                : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'
            }`}
          >
            {t.originalBg}
          </button>

          {BG_SWATCHES.map((swatch) => {
            const active =
              adjustments.bgEnabled &&
              adjustments.bgColor.toUpperCase() === swatch.color.toUpperCase();
            return (
              <button
                key={swatch.id}
                type="button"
                title={lang === 'bn' ? swatch.labelBn : swatch.label}
                aria-label={lang === 'bn' ? swatch.labelBn : swatch.label}
                onClick={() =>
                  onAdjustmentsChange({
                    ...adjustments,
                    bgEnabled: true,
                    bgColor: swatch.color,
                  })
                }
                className={`w-8 h-8 rounded-lg border transition-transform cursor-pointer ${
                  active
                    ? 'ring-2 ring-blue-700 ring-offset-1 border-slate-400 scale-105'
                    : 'border-slate-300 hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.color }}
              />
            );
          })}

          <label
            title="Custom background color"
            className="w-8 h-8 rounded-lg border border-slate-300 overflow-hidden cursor-pointer relative flex items-center justify-center bg-slate-50"
          >
            <input
              type="color"
              value={adjustments.bgColor}
              onChange={(e) =>
                onAdjustmentsChange({
                  ...adjustments,
                  bgEnabled: true,
                  bgColor: e.target.value,
                })
              }
              className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
            />
            <span className="text-[11px] font-bold text-slate-600">+</span>
          </label>
        </div>

        {/* Cutout Edge Controls + Manual Brush */}
        {adjustments.bgEnabled && (
          <div className="mt-4 space-y-3 pt-3 border-t border-slate-100">
            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{t.bgSensitivity}</span>
                <span className="font-mono tabular-nums">{adjustments.bgSensitivity}</span>
              </div>
              <input
                type="range"
                min={10}
                max={85}
                value={adjustments.bgSensitivity}
                onChange={(e) =>
                  onAdjustmentsChange({
                    ...adjustments,
                    bgSensitivity: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>{t.bgFeather}</span>
                <span className="font-mono tabular-nums">{adjustments.bgFeather}</span>
              </div>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={adjustments.bgFeather}
                onChange={(e) =>
                  onAdjustmentsChange({
                    ...adjustments,
                    bgFeather: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            {/* Fine-tune cutout brush */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700">{t.brushTitle}</span>
                <button
                  type="button"
                  onClick={onClearBrushStrokes}
                  className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {t.brushReset}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onBrushModeChange('none')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    brushMode === 'none'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Move className="w-3 h-3" aria-hidden="true" />
                  <span className="truncate">{t.brushOff}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBrushModeChange('erase')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    brushMode === 'erase'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Eraser className="w-3 h-3" aria-hidden="true" />
                  <span className="truncate">{t.brushErase}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBrushModeChange('restore')}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    brushMode === 'restore'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Paintbrush className="w-3 h-3" aria-hidden="true" />
                  <span className="truncate">{t.brushRestore}</span>
                </button>
              </div>
              {brushMode !== 'none' && (
                <div className="mt-2">
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>{lang === 'bn' ? 'ব্রাশের সাইজ' : 'Brush Size'}</span>
                    <span className="font-mono tabular-nums">{brushSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={48}
                    value={brushSize}
                    onChange={(e) => onBrushSizeChange(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Framing & Studio Lighting */}
      <div className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {t.framingSection}
          </h2>
          <button
            type="button"
            onClick={onAutoBalanceLighting}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.autoLight}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.zoom}</span>
              <span className="font-mono tabular-nums">{transform.zoom.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.65}
              max={3.8}
              step={0.02}
              value={transform.zoom}
              onChange={(e) =>
                onTransformChange({ ...transform, zoom: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.tilt}</span>
              <span className="font-mono tabular-nums">{transform.rotation.toFixed(1)}°</span>
            </div>
            <input
              type="range"
              min={-15}
              max={15}
              step={0.2}
              value={transform.rotation}
              onChange={(e) =>
                onTransformChange({ ...transform, rotation: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.brightness}</span>
              <span className="font-mono tabular-nums">{adjustments.brightness}</span>
            </div>
            <input
              type="range"
              min={-40}
              max={40}
              value={adjustments.brightness}
              onChange={(e) =>
                onAdjustmentsChange({
                  ...adjustments,
                  brightness: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.contrast}</span>
              <span className="font-mono tabular-nums">{adjustments.contrast}</span>
            </div>
            <input
              type="range"
              min={-30}
              max={40}
              value={adjustments.contrast}
              onChange={(e) =>
                onAdjustmentsChange({
                  ...adjustments,
                  contrast: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.warmth}</span>
              <span className="font-mono tabular-nums">{adjustments.warmth}</span>
            </div>
            <input
              type="range"
              min={-25}
              max={25}
              value={adjustments.warmth}
              onChange={(e) =>
                onAdjustmentsChange({ ...adjustments, warmth: Number(e.target.value) })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.sharpness}</span>
              <span className="font-mono tabular-nums">{adjustments.sharpness}</span>
            </div>
            <input
              type="range"
              min={0}
              max={80}
              value={adjustments.sharpness}
              onChange={(e) =>
                onAdjustmentsChange({
                  ...adjustments,
                  sharpness: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>{t.skinSmooth}</span>
              <span className="font-mono tabular-nums">{adjustments.skinSmooth}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              step={2}
              value={adjustments.skinSmooth}
              onChange={(e) =>
                onAdjustmentsChange({
                  ...adjustments,
                  skinSmooth: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={adjustments.autoWhiteBalance}
                onChange={(e) =>
                  onAdjustmentsChange({
                    ...adjustments,
                    autoWhiteBalance: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
              <span>{t.autoWhiteBalance}</span>
            </label>
          </div>
        </div>
      </div>

      {/* 4. Biometric Readiness Checks */}
      <div className="p-5 bg-slate-50/60">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-2.5">
          {t.checksTitle}
        </h2>
        <ul className="space-y-2 text-xs">
          <li className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              {faceFound ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              )}
              <span>
                {lang === 'bn' ? 'মুখ ও চোখ শনাক্তকরণ' : 'Face & eye centering'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {faceFound
                ? lang === 'bn'
                  ? 'সঠিক'
                  : 'Aligned'
                : lang === 'bn'
                ? 'ম্যানুয়াল দেখুন'
                : 'Adjust'}
            </span>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              {resolutionOk ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              )}
              <span>
                {lang === 'bn' ? 'প্রিন্ট রেজোলিউশন' : 'Print resolution'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {outputDims.width}×{outputDims.height} px
            </span>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              {tiltOk && bgReady ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
              )}
              <span>
                {lang === 'bn' ? 'ব্যাকগ্রাউন্ড ও সোজা মাথা' : 'Studio backdrop & level'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {adjustments.bgEnabled
                ? lang === 'bn'
                  ? 'ক্লিন স্টুডিও'
                  : 'Studio BG'
                : lang === 'bn'
                ? 'আসল'
                : 'Original'}
            </span>
          </li>
        </ul>

        {/* Embedded EXIF Compliance Metadata */}
        {exifData && (
          <div className="mt-4 pt-3.5 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-800 mb-2">
              {t.exifTitle}
            </h3>

            {exifData.hasExif ? (
              <dl className="space-y-1.5 text-xs">
                {exifData.dateTakenFormatted && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600">{t.exifDateTaken}</dt>
                    <dd className="font-mono tabular-nums text-slate-900">
                      {exifData.dateTakenFormatted}
                    </dd>
                  </div>
                )}

                {exifData.withinSixMonths !== null &&
                  exifData.withinSixMonths !== undefined && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="inline-flex items-center gap-1.5 text-slate-700">
                        {exifData.withinSixMonths ? (
                          <CheckCircle2
                            className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="w-3.5 h-3.5 text-amber-600 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{t.exifRecency}</span>
                      </dt>
                      <dd
                        className={`font-mono tabular-nums ${
                          exifData.withinSixMonths
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }`}
                      >
                        {exifData.withinSixMonths ? t.exifWithin6M : t.exifOver6M}
                        {typeof exifData.ageDays === 'number'
                          ? ` (${exifData.ageDays}d)`
                          : ''}
                      </dd>
                    </div>
                  )}

                {exifData.cameraModel && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 shrink-0">{t.exifCamera}</dt>
                    <dd className="font-mono text-slate-900 truncate text-right">
                      {exifData.cameraModel}
                    </dd>
                  </div>
                )}

                {exifData.exposureSummary && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 shrink-0">{t.exifExposure}</dt>
                    <dd className="font-mono tabular-nums text-slate-700 truncate text-right">
                      {exifData.exposureSummary}
                    </dd>
                  </div>
                )}

                {exifData.software && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 shrink-0">{t.exifSoftware}</dt>
                    <dd className="font-mono text-slate-700 truncate text-right">
                      {exifData.software}
                    </dd>
                  </div>
                )}

                {exifData.orientation && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 shrink-0">{t.exifOrientation}</dt>
                    <dd className="font-mono text-slate-700 truncate text-right">
                      {exifData.orientation}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {t.exifNotFound}
              </p>
            )}

            {(exifData.fileName || exifData.fileSizeKb) && (
              <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                <span className="truncate">{exifData.fileName || t.exifFileInfo}</span>
                {exifData.fileSizeKb && <span>{exifData.fileSizeKb} KB</span>}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Export & Print Actions */}
      <div className="p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
          {t.exportTitle}
        </h2>

        {activeTab === 'single' ? (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-slate-600">{t.maxFileSize}</span>
              <select
                value={maxFileKb === null ? 'none' : String(maxFileKb)}
                onChange={(e) =>
                  onMaxFileKbChange(e.target.value === 'none' ? null : Number(e.target.value))
                }
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
              >
                <option value="none">{t.noLimit}</option>
                <option value="100">≤ 100 KB (BD Job / Teletalk JPG)</option>
                <option value="200">≤ 200 KB (Online Visa Portal)</option>
                <option value="300">≤ 300 KB (Passport / NID Portal)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => onDownloadSingle('image/jpeg')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.downloadJpg}</span>
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => onDownloadSingle('image/png')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.downloadPng}</span>
              </button>
            </div>
            <button
              type="button"
              disabled={isExporting}
              onClick={onDownloadSinglePdf}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.downloadPdf}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-slate-600">{t.paperSize}</span>
              <select
                value={sheetSettings.paperId}
                onChange={(e) =>
                  onSheetSettingsChange({ ...sheetSettings, paperId: e.target.value })
                }
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
              >
                {PAPER_PRESETS.map((paper) => (
                  <option key={paper.id} value={paper.id}>
                    {lang === 'bn' ? paper.nameBn : paper.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-600">{t.copiesLabel}</span>
                <select
                  value={sheetSettings.copies}
                  onChange={(e) =>
                    onSheetSettingsChange({
                      ...sheetSettings,
                      copies: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-800"
                >
                  <option value={0}>
                    {t.autoFill} ({maxSheetCopies})
                  </option>
                  {Array.from({ length: maxSheetCopies }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {lang === 'bn' ? 'কপি' : n === 1 ? 'copy' : 'copies'}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetSettings.showCutMarks}
                    onChange={(e) =>
                      onSheetSettingsChange({
                        ...sheetSettings,
                        showCutMarks: e.target.checked,
                      })
                    }
                    className="accent-blue-700 rounded cursor-pointer"
                  />
                  <span>{t.cutMarks}</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sheetSettings.showBorder}
                    onChange={(e) =>
                      onSheetSettingsChange({
                        ...sheetSettings,
                        showBorder: e.target.checked,
                      })
                    }
                    className="accent-blue-700 rounded cursor-pointer"
                  />
                  <span>{t.photoBorder}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={isExporting}
                onClick={onDownloadSheetPdf}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>{t.downloadSheetPdf}</span>
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={onDownloadSheet}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>{t.downloadSheet}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onPrintSheet}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.printSheet}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
