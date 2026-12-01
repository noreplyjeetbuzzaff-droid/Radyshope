export type Language = 'en' | 'bn';

export interface PassportPreset {
  id: string;
  name: string;
  nameBn: string;
  country: string;
  widthMm: number;
  heightMm: number;
  dpi: number;
  headHeightRatio: number; // Target head height ratio (chin to crown / photo height)
  eyeFromBottomRatio: number; // Target eye line from bottom edge
  recommendedBg: string;
  note: string;
  noteBn: string;
}

export interface PaperPreset {
  id: string;
  name: string;
  nameBn: string;
  widthMm: number;
  heightMm: number;
  dpi: number;
}

export interface DetectedPortrait {
  faceBox: {
    x: number; // normalized 0..1
    y: number;
    width: number;
    height: number;
  };
  headTopY: number; // normalized 0..1
  chinY: number; // normalized 0..1
  eyeY: number; // normalized 0..1
  faceCenterX: number; // normalized 0..1
  tiltDeg: number; // suggested straightening degrees (-8..8)
  confidence: number; // 0..1
  avgLuminance: number; // 0..255
  suggestedBrightness: number; // -30..30
  suggestedContrast: number; // -20..30
  sourceWidth: number;
  sourceHeight: number;
}

export interface CropTransform {
  zoom: number; // 1 = fit width/height baseline, >1 zoomed in
  offsetX: number; // normalized pan offset in output frame units
  offsetY: number; // normalized pan offset in output frame units
  rotation: number; // degrees (-20..20)
}

export interface StudioAdjustments {
  brightness: number; // -50..50
  contrast: number; // -50..50
  warmth: number; // -30..30
  sharpness: number; // 0..100
  skinSmooth: number; // 0..60 (Free AI face skin polish)
  autoWhiteBalance: boolean; // Free AI shadow & color-cast balance
  bgEnabled: boolean;
  bgColor: string;
  bgSensitivity: number; // 10..85
  bgFeather: number; // 0..10
}

export interface SheetSettings {
  paperId: string;
  copies: number; // 0 = auto fill max
  gapMm: number;
  showCutMarks: boolean;
  showBorder: boolean;
}

export type BrushMode = 'none' | 'restore' | 'erase';

export type CutoutEngine = 'isnet-fp16' | 'isnet-quint8' | 'mediapipe' | 'classic';

export interface PhotoExifData {
  hasExif: boolean;
  sourceType: 'upload' | 'camera' | 'sample';
  fileName?: string;
  fileSizeKb?: number;
  mimeType?: string;
  cameraMake?: string;
  cameraModel?: string;
  dateTakenRaw?: string;
  dateTakenFormatted?: string;
  ageDays?: number | null;
  withinSixMonths?: boolean | null;
  software?: string;
  orientation?: string;
  exposureSummary?: string;
}
