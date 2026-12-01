import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraModal } from './components/CameraModal';
import { Header } from './components/Header';
import { InspectorPanel } from './components/InspectorPanel';
import { SizeGuideAndRules } from './components/SizeGuideAndRules';
import { StudioCanvas } from './components/StudioCanvas';
import { UploadIntake } from './components/UploadIntake';
import { PAPER_PRESETS, PASSPORT_PRESETS } from './data/presets';
import {
  BrushMode,
  CropTransform,
  CutoutEngine,
  DetectedPortrait,
  Language,
  PhotoExifData,
  SheetSettings,
  StudioAdjustments,
} from './types/passport';
import { AppTool, CvData, InvoiceData } from './types/tools';
import {
  applyAlphaAdjustment,
  buildForegroundAlphaMask,
  calculateMaxCopies,
  composeMaskedSubject,
  computeAutoCropTransform,
  detectPortraitGeometry,
  exportCanvasBlob,
  exportPrintSheetPdf,
  exportSinglePhotoPdf,
  getPresetPixelSize,
  renderPassportCanvas,
  renderPrintSheetCanvas,
  warmPortraitEngine,
} from './utils/autoPortraitEngine';
import { extractExifFromFile, extractExifFromUrl } from './utils/exifParser';

const CvMaker = lazy(() =>
  import('./components/CvMaker').then((m) => ({ default: m.CvMaker }))
);
const NidPdfMaker = lazy(() =>
  import('./components/NidPdfMaker').then((m) => ({ default: m.NidPdfMaker }))
);
const InvoiceMaker = lazy(() =>
  import('./components/InvoiceMaker').then((m) => ({ default: m.InvoiceMaker }))
);

const DEFAULT_ADJUSTMENTS: StudioAdjustments = {
  brightness: 0,
  contrast: 4,
  warmth: 0,
  sharpness: 18,
  skinSmooth: 14,
  autoWhiteBalance: true,
  bgEnabled: true,
  bgColor: '#FFFFFF',
  bgSensitivity: 42,
  bgFeather: 2,
};

const DEFAULT_TRANSFORM: CropTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
};

const INITIAL_CV_DATA: CvData = {
  template: 'classic',
  accentColor: '#1E3A8A',
  photoDataUrl: null,
  fullName: '',
  jobTitle: '',
  email: '',
  phone: '',
  address: '',
  dob: '',
  nationality: 'Bangladeshi',
  website: '',
  objective: '',
  experiences: [
    {
      id: 'exp-init',
      role: '',
      company: '',
      period: '',
      details: '',
    },
  ],
  education: [
    {
      id: 'edu-init',
      degree: '',
      institution: '',
      year: '',
      result: '',
    },
  ],
  skills: '',
  languages: 'Bengali, English',
  references: 'Available upon request.',
};

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const INITIAL_INVOICE_DATA: InvoiceData = {
  accentColor: '#1D4ED8',
  logoDataUrl: null,
  invoiceNumber: 'INV-2026-001',
  issueDate: TODAY_ISO,
  dueDate: TODAY_ISO,
  currency: 'BDT',
  status: 'unpaid',
  businessName: '',
  businessPhone: '',
  businessEmail: '',
  businessAddress: '',
  clientName: '',
  clientPhone: '',
  clientEmail: '',
  clientAddress: '',
  items: [
    {
      id: 'inv-item-1',
      description: '',
      qty: 1,
      unitPrice: 0,
    },
  ],
  discountAmount: 0,
  taxRate: 0,
  paidAmount: 0,
  paymentTerms: '',
  notes: 'Thank you for your business.',
  authorizedSignatory: 'Authorized Signatory',
};

function computeReadyFitTransform(
  img: HTMLImageElement,
  outW: number,
  outH: number
): CropTransform {
  const srcW = img.naturalWidth || img.width || outW;
  const srcH = img.naturalHeight || img.height || outH;
  const srcAspect = srcW / Math.max(1, srcH);
  const outAspect = outW / Math.max(1, outH);
  const baseScale = srcAspect > outAspect ? outH / srcH : outW / srcW;
  const coverZoom = Math.max(outW / (srcW * baseScale), outH / (srcH * baseScale));
  const aspectDiff = Math.abs(srcAspect - outAspect) / outAspect;
  // Fill edge-to-edge on matching studio ratios; keep full frame uncropped if ratio differs
  const zoom = aspectDiff <= 0.08 ? Number(coverZoom.toFixed(3)) : 1;
  return { zoom, offsetX: 0, offsetY: 0, rotation: 0 };
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [activeTool, setActiveTool] = useState<AppTool>('passport');

  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [detected, setDetected] = useState<DetectedPortrait | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [bgProgress, setBgProgress] = useState<number | null>(null);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('bd-passport');
  const [useCustomSize, setUseCustomSize] = useState(false);
  const [customMm, setCustomMm] = useState<{ w: number; h: number }>({ w: 35, h: 45 });

  const [transform, setTransform] = useState<CropTransform>(DEFAULT_TRANSFORM);
  const [adjustments, setAdjustments] = useState<StudioAdjustments>(DEFAULT_ADJUSTMENTS);

  const [activeTab, setActiveTab] = useState<'single' | 'sheet'>('single');
  const [showGuides, setShowGuides] = useState(false);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const [brushMode, setBrushMode] = useState<BrushMode>('none');
  const [brushSize, setBrushSize] = useState<number>(22);

  const [sheetSettings, setSheetSettings] = useState<SheetSettings>({
    paperId: '4x6',
    copies: 0,
    gapMm: 2.5,
    showCutMarks: true,
    showBorder: true,
  });
  const [maxFileKb, setMaxFileKb] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [renderVersion, setRenderVersion] = useState(0);
  const [cutoutEngine, setCutoutEngine] = useState<CutoutEngine | null>(null);
  const [exifData, setExifData] = useState<PhotoExifData | null>(null);
  const [uploadMode, setUploadMode] = useState<'auto' | 'ready'>('auto');
  const [isReadyPhotoMode, setIsReadyPhotoMode] = useState(false);

  // Shared processed passport photo dataURL for CV Maker auto-attachment
  const [passportPhotoDataUrl, setPassportPhotoDataUrl] = useState<string | null>(null);
  const [cvData, setCvData] = useState<CvData>(INITIAL_CV_DATA);
  const [invoiceData, setInvoiceData] = useState<InvoiceData>(INITIAL_INVOICE_DATA);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const singleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const composedSubjectRef = useRef<HTMLCanvasElement | null>(null);
  const manualRestoreCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const manualEraseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const skipNextMaskEffectRef = useRef(false);
  const pendingUploadModeRef = useRef<'auto' | 'ready' | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const intakeBgRef = useRef<string>('#FFFFFF');
  const baseAlphaRef = useRef<Uint8ClampedArray | null>(null);
  const maskDimsRef = useRef<{ w: number; h: number } | null>(null);
  const toolPdfActionRef = useRef<(() => void) | null>(null);

  const selectedPreset = useMemo(
    () => PASSPORT_PRESETS.find((p) => p.id === selectedPresetId) || PASSPORT_PRESETS[0],
    [selectedPresetId]
  );

  const outputDims = useMemo(
    () => getPresetPixelSize(selectedPreset, useCustomSize ? customMm : undefined),
    [selectedPreset, useCustomSize, customMm]
  );

  const selectedPaper = useMemo(
    () => PAPER_PRESETS.find((p) => p.id === sheetSettings.paperId) || PAPER_PRESETS[0],
    [sheetSettings.paperId]
  );

  const sheetLayout = useMemo(
    () =>
      calculateMaxCopies(
        selectedPaper,
        outputDims.widthMm,
        outputDims.heightMm,
        sheetSettings.gapMm
      ),
    [selectedPaper, outputDims.widthMm, outputDims.heightMm, sheetSettings.gapMm]
  );

  useEffect(() => {
    if (!singleCanvasRef.current) singleCanvasRef.current = document.createElement('canvas');
    if (!sheetCanvasRef.current) sheetCanvasRef.current = document.createElement('canvas');
  }, []);

  // Quietly warm up bundled face detector & AI cutout WASM when browser is idle
  useEffect(() => {
    const timer = window.setTimeout(() => {
      warmPortraitEngine();
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  const rebuildComposedSubject = useCallback((img: HTMLImageElement | null) => {
    if (!img || !maskCanvasRef.current) {
      composedSubjectRef.current = null;
      return;
    }
    composedSubjectRef.current = composeMaskedSubject(
      img,
      maskCanvasRef.current,
      manualRestoreCanvasRef.current,
      manualEraseCanvasRef.current,
      composedSubjectRef.current
    );
  }, []);

  const ensureManualCanvases = useCallback((w: number, h: number) => {
    if (!manualRestoreCanvasRef.current) {
      manualRestoreCanvasRef.current = document.createElement('canvas');
    }
    if (!manualEraseCanvasRef.current) {
      manualEraseCanvasRef.current = document.createElement('canvas');
    }
    manualRestoreCanvasRef.current.width = w;
    manualRestoreCanvasRef.current.height = h;
    manualEraseCanvasRef.current.width = w;
    manualEraseCanvasRef.current.height = h;
  }, []);

  const processLoadedImage = useCallback(
    async (
      img: HTMLImageElement,
      presetToUse = selectedPreset,
      modeOverride?: 'auto' | 'ready'
    ) => {
      const effectiveMode = modeOverride ?? uploadMode;
      setIsProcessing(true);
      setBgProgress(effectiveMode === 'ready' ? null : 12);
      try {
        const detection = await detectPortraitGeometry(img);
        const dims = getPresetPixelSize(
          presetToUse,
          useCustomSize ? customMm : undefined
        );

        if (effectiveMode === 'ready') {
          maskCanvasRef.current = null;
          composedSubjectRef.current = null;
          baseAlphaRef.current = null;
          maskDimsRef.current = null;
          if (manualRestoreCanvasRef.current) {
            manualRestoreCanvasRef.current
              .getContext('2d')
              ?.clearRect(
                0,
                0,
                manualRestoreCanvasRef.current.width,
                manualRestoreCanvasRef.current.height
              );
          }
          if (manualEraseCanvasRef.current) {
            manualEraseCanvasRef.current
              .getContext('2d')
              ?.clearRect(
                0,
                0,
                manualEraseCanvasRef.current.width,
                manualEraseCanvasRef.current.height
              );
          }
          setCutoutEngine(null);
          setIsReadyPhotoMode(true);
          skipNextMaskEffectRef.current = false;
          setSourceImg(img);
          setDetected(detection);
          setTransform(computeReadyFitTransform(img, dims.width, dims.height));
          setBrushMode('none');
          setShowGuides(false);
          setAdjustments({
            brightness: 0,
            contrast: 0,
            warmth: 0,
            sharpness: 0,
            skinSmooth: 0,
            autoWhiteBalance: false,
            bgEnabled: false,
            bgColor: intakeBgRef.current || presetToUse.recommendedBg,
            bgSensitivity: 42,
            bgFeather: 2,
          });
          setActiveTab(presetToUse.id === 'bd-job-300' ? 'single' : 'sheet');
          return;
        }

        const autoCrop = computeAutoCropTransform(
          detection,
          dims.width,
          dims.height,
          presetToUse
        );

        const initialSensitivity = 42;
        const initialFeather = 2;
        const maskResult = await buildForegroundAlphaMask(
          img,
          detection,
          initialSensitivity,
          initialFeather,
          (pct) => setBgProgress(pct)
        );
        maskCanvasRef.current = maskResult.canvas;
        baseAlphaRef.current = maskResult.baseAlpha;
        maskDimsRef.current = { w: maskResult.width, h: maskResult.height };
        setCutoutEngine(maskResult.engine);
        setIsReadyPhotoMode(false);
        ensureManualCanvases(maskResult.width, maskResult.height);
        rebuildComposedSubject(img);

        skipNextMaskEffectRef.current = true;
        setSourceImg(img);
        setDetected(detection);
        setTransform(autoCrop);
        setBrushMode('none');
        setShowGuides(false);
        setAdjustments({
          brightness: detection.suggestedBrightness,
          contrast: detection.suggestedContrast,
          warmth: 0,
          sharpness: 18,
          skinSmooth: 14,
          autoWhiteBalance: true,
          bgEnabled: true,
          bgColor: intakeBgRef.current || presetToUse.recommendedBg,
          bgSensitivity: initialSensitivity,
          bgFeather: initialFeather,
        });
      } finally {
        setIsProcessing(false);
        setBgProgress(null);
      }
    },
    [selectedPreset, useCustomSize, customMm, ensureManualCanvases, rebuildComposedSubject, uploadMode]
  );

  const loadImageFromUrl = useCallback(
    (
      url: string,
      revokeAfter = false,
      sourceType?: 'camera' | 'sample',
      modeOverride?: 'auto' | 'ready'
    ) => {
      if (sourceType) {
        extractExifFromUrl(url, sourceType).then(setExifData);
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        processLoadedImage(img, selectedPreset, modeOverride);
        if (revokeAfter) URL.revokeObjectURL(url);
      };
      img.src = url;
    },
    [processLoadedImage, selectedPreset]
  );

  const handleFileSelected = (file: File, modeOverride?: 'auto' | 'ready') => {
    extractExifFromFile(file).then(setExifData);
    const url = URL.createObjectURL(file);
    loadImageFromUrl(url, true, undefined, modeOverride);
  };

  // Instant alpha curve update (<10ms) from cached neural matte when sensitivity/feather changes
  useEffect(() => {
    if (!sourceImg || !detected || !adjustments.bgEnabled) return;
    if (skipNextMaskEffectRef.current) {
      skipNextMaskEffectRef.current = false;
      return;
    }
    if (maskCanvasRef.current && baseAlphaRef.current && maskDimsRef.current) {
      applyAlphaAdjustment(
        maskCanvasRef.current,
        baseAlphaRef.current,
        maskDimsRef.current.w,
        maskDimsRef.current.h,
        adjustments.bgSensitivity,
        adjustments.bgFeather
      );
      rebuildComposedSubject(sourceImg);
      setRenderVersion((v) => v + 1);
      return;
    }
    let cancelled = false;
    buildForegroundAlphaMask(
      sourceImg,
      detected,
      adjustments.bgSensitivity,
      adjustments.bgFeather
    ).then((maskResult) => {
      if (cancelled) return;
      maskCanvasRef.current = maskResult.canvas;
      baseAlphaRef.current = maskResult.baseAlpha;
      maskDimsRef.current = { w: maskResult.width, h: maskResult.height };
      setCutoutEngine(maskResult.engine);
      rebuildComposedSubject(sourceImg);
      setRenderVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [
    sourceImg,
    detected,
    adjustments.bgEnabled,
    adjustments.bgSensitivity,
    adjustments.bgFeather,
    rebuildComposedSubject,
  ]);

  const flushFullQualitySingle = useCallback(() => {
    if (!sourceImg || !singleCanvasRef.current) return;
    renderPassportCanvas(
      singleCanvasRef.current,
      sourceImg,
      maskCanvasRef.current,
      manualRestoreCanvasRef.current,
      manualEraseCanvasRef.current,
      transform,
      adjustments,
      outputDims.width,
      outputDims.height,
      isComparingOriginal,
      composedSubjectRef.current,
      false
    );
  }, [
    sourceImg,
    transform,
    adjustments,
    outputDims.width,
    outputDims.height,
    isComparingOriginal,
  ]);

  const flushFullQualitySheet = useCallback(() => {
    if (!sourceImg || !singleCanvasRef.current || !sheetCanvasRef.current) return;
    flushFullQualitySingle();
    renderPrintSheetCanvas(
      sheetCanvasRef.current,
      singleCanvasRef.current,
      selectedPaper,
      outputDims.widthMm,
      outputDims.heightMm,
      sheetSettings
    );
  }, [
    sourceImg,
    flushFullQualitySingle,
    selectedPaper,
    outputDims.widthMm,
    outputDims.heightMm,
    sheetSettings,
  ]);

  // 60fps interactive render + debounced crisp full-quality pass (only draws sheet when sheet tab active)
  useEffect(() => {
    if (!sourceImg || !singleCanvasRef.current || !sheetCanvasRef.current) return;

    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }

    const hasPixelFx =
      !isComparingOriginal &&
      (adjustments.warmth !== 0 ||
        adjustments.sharpness !== 0 ||
        adjustments.skinSmooth !== 0 ||
        adjustments.autoWhiteBalance);

    // Immediate hardware-composited pass for 60fps dragging/zooming/sliding
    renderPassportCanvas(
      singleCanvasRef.current,
      sourceImg,
      maskCanvasRef.current,
      manualRestoreCanvasRef.current,
      manualEraseCanvasRef.current,
      transform,
      adjustments,
      outputDims.width,
      outputDims.height,
      isComparingOriginal,
      composedSubjectRef.current,
      hasPixelFx && activeTab === 'single'
    );

    if (activeTab === 'sheet') {
      renderPrintSheetCanvas(
        sheetCanvasRef.current,
        singleCanvasRef.current,
        selectedPaper,
        outputDims.widthMm,
        outputDims.heightMm,
        sheetSettings
      );
    }

    setRenderVersion((v) => v + 1);

    if (hasPixelFx && activeTab === 'single') {
      settleTimerRef.current = window.setTimeout(() => {
        if (!singleCanvasRef.current) return;
        renderPassportCanvas(
          singleCanvasRef.current,
          sourceImg,
          maskCanvasRef.current,
          manualRestoreCanvasRef.current,
          manualEraseCanvasRef.current,
          transform,
          adjustments,
          outputDims.width,
          outputDims.height,
          isComparingOriginal,
          composedSubjectRef.current,
          false
        );
        setRenderVersion((v) => v + 1);
      }, 65);
    }

    return () => {
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, [
    sourceImg,
    transform,
    adjustments,
    outputDims.width,
    outputDims.height,
    outputDims.widthMm,
    outputDims.heightMm,
    isComparingOriginal,
    selectedPaper,
    sheetSettings,
    activeTab,
  ]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    setUseCustomSize(false);
    const nextPreset = PASSPORT_PRESETS.find((p) => p.id === presetId) || PASSPORT_PRESETS[0];
    if (isReadyPhotoMode && sourceImg) {
      const dims = getPresetPixelSize(nextPreset);
      setTransform(computeReadyFitTransform(sourceImg, dims.width, dims.height));
      return;
    }
    if (detected) {
      const dims = getPresetPixelSize(nextPreset);
      const autoCrop = computeAutoCropTransform(
        detected,
        dims.width,
        dims.height,
        nextPreset
      );
      setTransform(autoCrop);
      setAdjustments((prev) => ({
        ...prev,
        bgColor: nextPreset.recommendedBg,
      }));
    }
  };

  const handleBrushStroke = (
    normX: number,
    normY: number,
    prevNormX: number,
    prevNormY: number,
    mode: 'restore' | 'erase'
  ) => {
    const maskCanvas = maskCanvasRef.current;
    const targetCanvas =
      mode === 'restore' ? manualRestoreCanvasRef.current : manualEraseCanvasRef.current;
    if (!maskCanvas || !targetCanvas || !sourceImg) return;

    const mapPoint = (nx: number, ny: number) => {
      const outW = outputDims.width;
      const outH = outputDims.height;
      const px = nx * outW;
      const py = ny * outH;

      const cx = outW * 0.5 + transform.offsetX * outW;
      const cy = outH * 0.5 + transform.offsetY * outH;
      const dx = px - cx;
      const dy = py - cy;

      const rad = (-transform.rotation * Math.PI) / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

      const srcW = sourceImg.naturalWidth || sourceImg.width;
      const srcH = sourceImg.naturalHeight || sourceImg.height;
      const baseScale =
        srcW / srcH > outW / outH ? outH / srcH : outW / srcW;
      const drawW = srcW * baseScale * transform.zoom;
      const drawH = srcH * baseScale * transform.zoom;

      const u = (rx + drawW / 2) / drawW;
      const v = (ry + drawH / 2) / drawH;

      return {
        x: u * maskCanvas.width,
        y: v * maskCanvas.height,
      };
    };

    const p0 = mapPoint(prevNormX, prevNormY);
    const p1 = mapPoint(normX, normY);

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, brushSize * (maskCanvas.width / outputDims.width));
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();

    rebuildComposedSubject(sourceImg);
    if (singleCanvasRef.current) {
      renderPassportCanvas(
        singleCanvasRef.current,
        sourceImg,
        maskCanvasRef.current,
        manualRestoreCanvasRef.current,
        manualEraseCanvasRef.current,
        transform,
        adjustments,
        outputDims.width,
        outputDims.height,
        isComparingOriginal,
        composedSubjectRef.current,
        true
      );
      if (activeTab === 'sheet' && sheetCanvasRef.current) {
        renderPrintSheetCanvas(
          sheetCanvasRef.current,
          singleCanvasRef.current,
          selectedPaper,
          outputDims.widthMm,
          outputDims.heightMm,
          sheetSettings
        );
      }
      setRenderVersion((v) => v + 1);
    }
  };

  const handleClearBrushStrokes = () => {
    if (manualRestoreCanvasRef.current) {
      const ctx = manualRestoreCanvasRef.current.getContext('2d');
      ctx?.clearRect(
        0,
        0,
        manualRestoreCanvasRef.current.width,
        manualRestoreCanvasRef.current.height
      );
    }
    if (manualEraseCanvasRef.current) {
      const ctx = manualEraseCanvasRef.current.getContext('2d');
      ctx?.clearRect(
        0,
        0,
        manualEraseCanvasRef.current.width,
        manualEraseCanvasRef.current.height
      );
    }
    if (sourceImg && singleCanvasRef.current) {
      rebuildComposedSubject(sourceImg);
      renderPassportCanvas(
        singleCanvasRef.current,
        sourceImg,
        maskCanvasRef.current,
        manualRestoreCanvasRef.current,
        manualEraseCanvasRef.current,
        transform,
        adjustments,
        outputDims.width,
        outputDims.height,
        isComparingOriginal,
        composedSubjectRef.current,
        false
      );
      if (activeTab === 'sheet' && sheetCanvasRef.current) {
        renderPrintSheetCanvas(
          sheetCanvasRef.current,
          singleCanvasRef.current,
          selectedPaper,
          outputDims.widthMm,
          outputDims.heightMm,
          sheetSettings
        );
      }
      setRenderVersion((v) => v + 1);
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSingle = async (format: 'image/png' | 'image/jpeg') => {
    if (!singleCanvasRef.current) return;
    setIsExporting(true);
    try {
      flushFullQualitySingle();
      const ext = format === 'image/png' ? 'png' : 'jpg';
      const blob = await exportCanvasBlob(
        singleCanvasRef.current,
        format,
        format === 'image/jpeg' ? maxFileKb : null
      );
      triggerDownloadBlob(
        blob,
        `passport_${outputDims.width}x${outputDims.height}px.${ext}`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSheet = async () => {
    if (!sheetCanvasRef.current) return;
    setIsExporting(true);
    try {
      flushFullQualitySheet();
      const blob = await exportCanvasBlob(sheetCanvasRef.current, 'image/jpeg', null);
      triggerDownloadBlob(
        blob,
        `passport_sheet_${selectedPaper.id}_300dpi.jpg`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSinglePdf = () => {
    if (!singleCanvasRef.current) return;
    setIsExporting(true);
    try {
      flushFullQualitySingle();
      exportSinglePhotoPdf(
        singleCanvasRef.current,
        outputDims.widthMm,
        outputDims.heightMm,
        `passport_${outputDims.widthMm}x${outputDims.heightMm}mm.pdf`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSheetPdf = () => {
    if (!sheetCanvasRef.current) return;
    setIsExporting(true);
    try {
      flushFullQualitySheet();
      exportPrintSheetPdf(
        sheetCanvasRef.current,
        selectedPaper,
        `passport_sheet_${selectedPaper.id}.pdf`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleRerunCutout = async () => {
    if (!sourceImg || !detected) return;
    setIsProcessing(true);
    setBgProgress(12);
    try {
      const maskResult = await buildForegroundAlphaMask(
        sourceImg,
        detected,
        adjustments.bgSensitivity,
        adjustments.bgFeather,
        (pct) => setBgProgress(pct)
      );
      maskCanvasRef.current = maskResult.canvas;
      baseAlphaRef.current = maskResult.baseAlpha;
      maskDimsRef.current = { w: maskResult.width, h: maskResult.height };
      setCutoutEngine(maskResult.engine);
      ensureManualCanvases(maskResult.width, maskResult.height);
      rebuildComposedSubject(sourceImg);
      flushFullQualitySheet();
      setRenderVersion((v) => v + 1);
    } finally {
      setIsProcessing(false);
      setBgProgress(null);
    }
  };

  const handleAutoAlign = () => {
    if (isReadyPhotoMode && sourceImg) {
      setTransform(computeReadyFitTransform(sourceImg, outputDims.width, outputDims.height));
      return;
    }
    if (!detected) return;
    const autoCrop = computeAutoCropTransform(
      detected,
      outputDims.width,
      outputDims.height,
      selectedPreset
    );
    setTransform(autoCrop);
  };

  const handleConvertReadyToAi = () => {
    if (!sourceImg) return;
    setUploadMode('auto');
    processLoadedImage(sourceImg, selectedPreset, 'auto');
  };

  const handleResetAll = () => {
    if (!detected) return;
    handleClearBrushStrokes();
    handleAutoAlign();
    if (isReadyPhotoMode) {
      setAdjustments({
        brightness: 0,
        contrast: 0,
        warmth: 0,
        sharpness: 0,
        skinSmooth: 0,
        autoWhiteBalance: false,
        bgEnabled: false,
        bgColor: selectedPreset.recommendedBg,
        bgSensitivity: 42,
        bgFeather: 2,
      });
      return;
    }
    setAdjustments({
      brightness: detected.suggestedBrightness,
      contrast: detected.suggestedContrast,
      warmth: 0,
      sharpness: 18,
      skinSmooth: 14,
      autoWhiteBalance: true,
      bgEnabled: true,
      bgColor: selectedPreset.recommendedBg,
      bgSensitivity: 42,
      bgFeather: 2,
    });
  };

  const effectiveCopies =
    sheetSettings.copies === 0
      ? sheetLayout.maxCopies
      : Math.min(sheetSettings.copies, sheetLayout.maxCopies);

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#0F172A]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            const chosenMode = pendingUploadModeRef.current ?? uploadMode;
            pendingUploadModeRef.current = null;
            setActiveTool('passport');
            handleFileSelected(file, chosenMode);
            e.target.value = '';
          }
        }}
      />

      <Header
        lang={lang}
        activeTool={activeTool}
        onSelectTool={(nextTool) => {
          if (nextTool === 'cv' && sourceImg && singleCanvasRef.current) {
            flushFullQualitySingle();
            try {
              const freshUrl = singleCanvasRef.current.toDataURL('image/jpeg', 0.92);
              setPassportPhotoDataUrl(freshUrl);
            } catch {
              // ignore
            }
          }
          setActiveTool(nextTool);
        }}
        onPrimaryAction={() => {
          if (activeTool === 'passport') {
            pendingUploadModeRef.current = isReadyPhotoMode ? 'ready' : uploadMode;
            fileInputRef.current?.click();
          } else if (toolPdfActionRef.current) {
            toolPdfActionRef.current();
          } else {
            window.print();
          }
        }}
      />

      <main className="flex-1">
        {activeTool === 'passport' && (
          <>
            {!sourceImg ? (
              <UploadIntake
                lang={lang}
                onToggleLang={setLang}
                uploadMode={uploadMode}
                onUploadModeChange={setUploadMode}
                selectedPresetId={selectedPresetId}
                onSelectPreset={(presetId) => {
                  handleSelectPreset(presetId);
                  const found = PASSPORT_PRESETS.find((p) => p.id === presetId);
                  if (found) {
                    intakeBgRef.current = found.recommendedBg;
                    setAdjustments((prev) => ({
                      ...prev,
                      bgColor: found.recommendedBg,
                    }));
                  }
                }}
                selectedBgColor={adjustments.bgColor}
                onSelectBgColor={(color) => {
                  intakeBgRef.current = color;
                  setAdjustments((prev) => ({ ...prev, bgColor: color }));
                }}
                onFileSelected={handleFileSelected}
                onSampleSelected={(src) => loadImageFromUrl(src, false, 'sample', 'auto')}
                onOpenCamera={() => setIsCameraOpen(true)}
                onTriggerUpload={(modeOverride) => {
                  const chosen = modeOverride ?? uploadMode;
                  setUploadMode(chosen);
                  pendingUploadModeRef.current = chosen;
                  fileInputRef.current?.click();
                }}
                onSelectPresetAndUpload={(presetId) => {
                  handleSelectPreset(presetId);
                  const found = PASSPORT_PRESETS.find((p) => p.id === presetId);
                  if (found) intakeBgRef.current = found.recommendedBg;
                  pendingUploadModeRef.current = uploadMode;
                  fileInputRef.current?.click();
                }}
              />
            ) : (
              <section
                id="studio-workspace"
                className="max-w-[1360px] mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
              >
                <div className="lg:col-span-8">
                  <StudioCanvas
                    lang={lang}
                    onToggleLang={setLang}
                    activeTab={activeTab}
                    onTabChange={setActiveTab}
                    showGuides={showGuides}
                    onToggleGuides={() => setShowGuides((s) => !s)}
                    isComparingOriginal={isComparingOriginal}
                    onCompareOriginalChange={setIsComparingOriginal}
                    onAutoAlign={handleAutoAlign}
                    onResetAll={handleResetAll}
                    onChangePhoto={() => {
                      pendingUploadModeRef.current = isReadyPhotoMode ? 'ready' : 'auto';
                      fileInputRef.current?.click();
                    }}
                    singleCanvasRef={singleCanvasRef}
                    sheetCanvasRef={sheetCanvasRef}
                    preset={selectedPreset}
                    outputDims={outputDims}
                    detected={detected}
                    transform={transform}
                    onTransformChange={setTransform}
                    brushMode={brushMode}
                    brushSize={brushSize}
                    onBrushStroke={handleBrushStroke}
                    sheetMeta={{
                      paperName:
                        lang === 'bn' ? selectedPaper.nameBn : selectedPaper.name,
                      copies: effectiveCopies,
                      maxCopies: sheetLayout.maxCopies,
                    }}
                    renderVersion={renderVersion}
                    cutoutEngine={cutoutEngine}
                    isReadyPhotoMode={isReadyPhotoMode}
                    onConvertReadyToAi={handleConvertReadyToAi}
                    onQuickDownloadJpg={() => handleDownloadSingle('image/jpeg')}
                    onUseInCv={() => {
                      if (sourceImg && singleCanvasRef.current) {
                        flushFullQualitySingle();
                        try {
                          const freshUrl = singleCanvasRef.current.toDataURL('image/jpeg', 0.92);
                          setPassportPhotoDataUrl(freshUrl);
                          setCvData((prev) => ({
                            ...prev,
                            photoDataUrl: freshUrl,
                          }));
                        } catch {
                          // ignore
                        }
                      }
                      setActiveTool('cv');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  />
                </div>

                <div className="lg:col-span-4 print:hidden">
                  <InspectorPanel
                    lang={lang}
                    activeTab={activeTab}
                    selectedPreset={selectedPreset}
                    onSelectPreset={handleSelectPreset}
                    useCustomSize={useCustomSize}
                    onToggleCustomSize={setUseCustomSize}
                    customMm={customMm}
                    onCustomMmChange={setCustomMm}
                    adjustments={adjustments}
                    onAdjustmentsChange={setAdjustments}
                    transform={transform}
                    onTransformChange={setTransform}
                    brushMode={brushMode}
                    onBrushModeChange={setBrushMode}
                    brushSize={brushSize}
                    onBrushSizeChange={setBrushSize}
                    onClearBrushStrokes={handleClearBrushStrokes}
                    onAutoBalanceLighting={() => {
                      if (!detected) return;
                      handleAutoAlign();
                      setAdjustments((prev) => ({
                        ...prev,
                        brightness: detected.suggestedBrightness,
                        contrast: detected.suggestedContrast,
                        warmth: 0,
                        sharpness: 20,
                        skinSmooth: 18,
                        autoWhiteBalance: true,
                        bgEnabled: true,
                      }));
                    }}
                    detected={detected}
                    exifData={exifData}
                    outputDims={outputDims}
                    sheetSettings={sheetSettings}
                    onSheetSettingsChange={setSheetSettings}
                    maxSheetCopies={sheetLayout.maxCopies}
                    maxFileKb={maxFileKb}
                    onMaxFileKbChange={setMaxFileKb}
                    onDownloadSingle={handleDownloadSingle}
                    onDownloadSinglePdf={handleDownloadSinglePdf}
                    onDownloadSheet={handleDownloadSheet}
                    onDownloadSheetPdf={handleDownloadSheetPdf}
                    onPrintSheet={() => {
                      flushFullQualitySheet();
                      window.print();
                    }}
                    onRerunCutout={handleRerunCutout}
                    isProcessingCutout={isProcessing}
                    isExporting={isExporting}
                  />
                </div>
              </section>
            )}

            <SizeGuideAndRules
              lang={lang}
              selectedPresetId={selectedPresetId}
              onSelectPreset={handleSelectPreset}
            />
          </>
        )}

        <Suspense
          fallback={
            <div className="max-w-[1360px] mx-auto px-6 py-16 text-center text-sm text-slate-500">
              {lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading workspace...'}
            </div>
          }
        >
          {activeTool === 'cv' && (
            <CvMaker
              lang={lang}
              onToggleLang={setLang}
              passportPhotoDataUrl={passportPhotoDataUrl}
              cvData={cvData}
              onCvDataChange={setCvData}
              registerDownloadPdf={(fn) => {
                toolPdfActionRef.current = fn;
              }}
            />
          )}

          {activeTool === 'nid' && (
            <NidPdfMaker
              lang={lang}
              onToggleLang={setLang}
              registerDownloadPdf={(fn) => {
                toolPdfActionRef.current = fn;
              }}
            />
          )}

          {activeTool === 'invoice' && (
            <InvoiceMaker
              lang={lang}
              onToggleLang={setLang}
              invoiceData={invoiceData}
              onInvoiceDataChange={setInvoiceData}
              registerDownloadPdf={(fn) => {
                toolPdfActionRef.current = fn;
              }}
            />
          )}
        </Suspense>

        {isProcessing && (
          <div className="fixed bottom-6 right-6 z-40 w-72 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span>
                {lang === 'bn'
                  ? 'স্মুথ ব্যাকগ্রাউন্ড রিমুভ হচ্ছে...'
                  : 'Removing background smoothly...'}
              </span>
              {bgProgress !== null && (
                <span className="font-mono tabular-nums text-slate-300">
                  {bgProgress}%
                </span>
              )}
            </div>
            <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-200"
                style={{ width: `${bgProgress ?? 30}%` }}
              />
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 print:hidden">
        <div className="max-w-[1360px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            PassportStudio ·{' '}
            {lang === 'bn'
              ? 'পাসপোর্ট ছবি · সিভি মেকার · এনআইডি পিডিএফ · ইনভয়েস মেকার'
              : 'Passport Photo · CV Maker · NID PDF · Invoice Maker'}
          </span>
          <span>
            {lang === 'bn'
              ? 'সব ডকুমেন্ট ও ছবি আপনার ব্রাউজারেই প্রসেস হয়'
              : 'All photos and documents are processed locally in your browser'}
          </span>
        </div>
      </footer>

      <CameraModal
        isOpen={isCameraOpen}
        lang={lang}
        onClose={() => setIsCameraOpen(false)}
        onCapture={(dataUrl) => loadImageFromUrl(dataUrl, false, 'camera')}
      />
    </div>
  );
}
