import { jsPDF } from 'jspdf';
import { preload, removeBackground } from '@imgly/background-removal';
import {
  CropTransform,
  CutoutEngine,
  DetectedPortrait,
  PaperPreset,
  PassportPreset,
  SheetSettings,
  StudioAdjustments,
} from '../types/passport';
import {
  getMediaPipeFaceDetector,
  runNeuralSelfieSegmentation,
} from './mediapipeVision';

interface RgbCluster {
  r: number;
  g: number;
  b: number;
  count: number;
}

export interface ForegroundMaskResult {
  canvas: HTMLCanvasElement;
  baseAlpha: Uint8ClampedArray;
  width: number;
  height: number;
  engine: CutoutEngine;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

// Precomputed exp LUT for fast bilateral skin smoothing (colorDistSq / 1152)
const BILATERAL_SIGMA_SQ = 2 * 24 * 24;
const BILATERAL_LUT_SCALE = 1 / 64;
const BILATERAL_EXP_LUT = (() => {
  const lut = new Float32Array(3072);
  for (let i = 0; i < lut.length; i++) {
    lut[i] = Math.exp(-(i * 64) / BILATERAL_SIGMA_SQ);
  }
  return lut;
})();

let warmStarted = false;
export function warmPortraitEngine(): void {
  if (warmStarted) return;
  warmStarted = true;
  void getMediaPipeFaceDetector();
  void preload({ model: 'isnet_quint8', proxyToWorker: false }).catch(() => {
    // Ignore background warmup failures cleanly
  });
}

function rgbToYCbCr(r: number, g: number, b: number) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return { y, cb, cr };
}

function computeSkinLikelihood(r: number, g: number, b: number): number {
  const { y, cb, cr } = rgbToYCbCr(r, g, b);
  if (y < 25) return 0;

  // Soft Gaussian-like skin locus covering light, olive, brown, and deep skin tones
  const cbDist = (cb - 105) / 22;
  const crDist = (cr - 151) / 20;
  const chromaScore = Math.exp(-0.5 * (cbDist * cbDist + crDist * crDist));

  // Ensure reddish dominance over blue channel typical of human skin
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const rgDiff = r - g;
  const satOk = maxC - minC > 10 && r > b && rgDiff > -8;

  return satOk ? chromaScore : chromaScore * 0.15;
}

export async function detectPortraitGeometry(
  img: HTMLImageElement
): Promise<DetectedPortrait> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const analysisW = 220;
  const analysisH = Math.max(120, Math.round((srcH / srcW) * analysisW));

  const canvas = document.createElement('canvas');
  canvas.width = analysisW;
  canvas.height = analysisH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, analysisW, analysisH);
  const imageData = ctx.getImageData(0, 0, analysisW, analysisH);
  const data = imageData.data;

  // Try MediaPipe BlazeFace neural detector first (bundled locally in public/mediapipe)
  let nativeBox: { x: number; y: number; width: number; height: number } | null = null;
  let nativeEyeY: number | null = null;
  let nativeTilt: number | null = null;

  try {
    const mpDetector = await getMediaPipeFaceDetector();
    if (mpDetector) {
      const mpResult = mpDetector.detect(canvas);
      const dets = mpResult.detections;
      if (dets && dets.length > 0) {
        const sorted = [...dets].sort((a, b) => {
          const areaA = (a.boundingBox?.width ?? 0) * (a.boundingBox?.height ?? 0);
          const areaB = (b.boundingBox?.width ?? 0) * (b.boundingBox?.height ?? 0);
          return areaB - areaA;
        });
        const best = sorted[0];
        if (best.boundingBox) {
          nativeBox = {
            x: clamp(best.boundingBox.originX / analysisW, 0, 1),
            y: clamp(best.boundingBox.originY / analysisH, 0, 1),
            width: clamp(best.boundingBox.width / analysisW, 0.08, 0.95),
            height: clamp(best.boundingBox.height / analysisH, 0.08, 0.95),
          };
        }
        if (best.keypoints && best.keypoints.length >= 2) {
          const k0 = best.keypoints[0];
          const k1 = best.keypoints[1];
          const left = k0.x < k1.x ? k0 : k1;
          const right = k0.x < k1.x ? k1 : k0;
          nativeEyeY = clamp((left.y + right.y) / 2, 0.05, 0.85);
          const dxPx = (right.x - left.x) * analysisW;
          const dyPx = (right.y - left.y) * analysisH;
          if (dxPx > 2) {
            nativeTilt = clamp((Math.atan2(dyPx, dxPx) * 180) / Math.PI, -8, 8);
          }
        }
      }
    }
  } catch {
    // Fallback to browser FaceDetector or built-in detector
  }

  // Fallback to Chromium native FaceDetector if MediaPipe didn't detect
  if (!nativeBox) {
    try {
      const win = window as unknown as {
        FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
          detect: (source: HTMLCanvasElement) => Promise<
            Array<{
              boundingBox: { x: number; y: number; width: number; height: number };
              landmarks?: Array<{ type: string; locations: Array<{ x: number; y: number }> }>;
            }>
          >;
        };
      };
      if (typeof win.FaceDetector === 'function') {
        const detector = new win.FaceDetector({ fastMode: false, maxDetectedFaces: 3 });
        const faces = await detector.detect(canvas);
        if (faces && faces.length > 0) {
          faces.sort((a, b) => {
            const areaA = a.boundingBox.width * a.boundingBox.height;
            const areaB = b.boundingBox.width * b.boundingBox.height;
            return areaB - areaA;
          });
          const best = faces[0];
          nativeBox = {
            x: best.boundingBox.x / analysisW,
            y: best.boundingBox.y / analysisH,
            width: best.boundingBox.width / analysisW,
            height: best.boundingBox.height / analysisH,
          };
          const eyes = best.landmarks?.filter((l) => l.type === 'eye') ?? [];
          if (eyes.length >= 2 && eyes[0].locations[0] && eyes[1].locations[0]) {
            const e1 = eyes[0].locations[0];
            const e2 = eyes[1].locations[0];
            const left = e1.x < e2.x ? e1 : e2;
            const right = e1.x < e2.x ? e2 : e1;
            nativeEyeY = (left.y + right.y) / 2 / analysisH;
            nativeTilt = clamp(
              (Math.atan2(right.y - left.y, right.x - left.x) * 180) / Math.PI,
              -8,
              8
            );
          }
        }
      }
    } catch {
      // Fallback cleanly to built-in pure-TS portrait detector
    }
  }

  // Build skin likelihood & luminance buffers
  const skin = new Float32Array(analysisW * analysisH);
  const lum = new Float32Array(analysisW * analysisH);

  for (let i = 0; i < analysisW * analysisH; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    skin[i] = computeSkinLikelihood(r, g, b);
  }

  let faceBox = nativeBox;

  if (!faceBox) {
    // Build 2D summed-area table for skin likelihood
    const stride = analysisW + 1;
    const sat = new Float32Array(stride * (analysisH + 1));
    for (let y = 1; y <= analysisH; y++) {
      let rowSum = 0;
      for (let x = 1; x <= analysisW; x++) {
        rowSum += skin[(y - 1) * analysisW + (x - 1)];
        sat[y * stride + x] = sat[(y - 1) * stride + x] + rowSum;
      }
    }

    const boxSum = (x0: number, y0: number, x1: number, y1: number) =>
      sat[y1 * stride + x1] -
      sat[y0 * stride + x1] -
      sat[y1 * stride + x0] +
      sat[y0 * stride + x0];

    let bestScore = -1;
    let bestRect = {
      x: Math.round(analysisW * 0.3),
      y: Math.round(analysisH * 0.16),
      w: Math.round(analysisW * 0.4),
      h: Math.round(analysisH * 0.38),
    };

    const minW = Math.round(analysisW * 0.18);
    const maxW = Math.round(analysisW * 0.62);

    for (let w = minW; w <= maxW; w += Math.max(4, Math.round(analysisW * 0.035))) {
      const h = Math.round(w * 1.18);
      if (h >= analysisH * 0.85) continue;

      const step = Math.max(3, Math.round(w * 0.08));
      for (let y = Math.round(analysisH * 0.04); y <= analysisH * 0.66 - h; y += step) {
        for (let x = Math.round(analysisW * 0.08); x <= analysisW * 0.92 - w; x += step) {
          const area = w * h;
          const innerSkin = boxSum(x, y, x + w, y + h);
          const density = innerSkin / area;
          if (density < 0.22) continue;

          // Contrast against outer border around box (skin should be concentrated inside face, not uniform tan wall)
          const pad = Math.max(4, Math.round(w * 0.18));
          const ox0 = Math.max(0, x - pad);
          const oy0 = Math.max(0, y - pad);
          const ox1 = Math.min(analysisW, x + w + pad);
          const oy1 = Math.min(analysisH, y + h + pad);
          const outerArea = (ox1 - ox0) * (oy1 - oy0) - area;
          const outerSkin =
            outerArea > 0 ? (boxSum(ox0, oy0, ox1, oy1) - innerSkin) / outerArea : 0;

          // Center-upper portrait prior
          const cx = (x + w * 0.5) / analysisW;
          const cy = (y + h * 0.5) / analysisH;
          const centerPrior = 1 - Math.abs(cx - 0.5) * 0.55 - Math.max(0, cy - 0.42) * 0.65;

          const score =
            (density - outerSkin * 0.65) * Math.pow(area, 0.36) * Math.max(0.35, centerPrior);

          if (score > bestScore) {
            bestScore = score;
            bestRect = { x, y, w, h };
          }
        }
      }
    }

    faceBox = {
      x: bestRect.x / analysisW,
      y: bestRect.y / analysisH,
      width: bestRect.w / analysisW,
      height: bestRect.h / analysisH,
    };
  }

  // Refine face center X, eye line, tilt, chin, and hair crown
  const fx = Math.round(faceBox.x * analysisW);
  const fy = Math.round(faceBox.y * analysisH);
  const fw = Math.max(12, Math.round(faceBox.width * analysisW));
  const fh = Math.max(12, Math.round(faceBox.height * analysisH));

  // Weighted skin centroid inside faceBox for horizontal centering
  let sumX = 0;
  let sumWeight = 0;
  for (let y = fy; y < Math.min(analysisH, fy + fh); y++) {
    for (let x = fx; x < Math.min(analysisW, fx + fw); x++) {
      const wVal = skin[y * analysisW + x];
      if (wVal > 0.2) {
        sumX += x * wVal;
        sumWeight += wVal;
      }
    }
  }
  const faceCenterX =
    sumWeight > 10 ? clamp(sumX / sumWeight / analysisW, 0.2, 0.8) : faceBox.x + faceBox.width / 2;

  // Eye line & subtle tilt detection via horizontal dark-valley scan in upper-mid face
  let eyeY = nativeEyeY ?? faceBox.y + faceBox.height * 0.41;
  let tiltDeg = nativeTilt ?? 0;

  if (nativeEyeY === null) {
    const eyeScanTop = clamp(Math.round(fy + fh * 0.22), 0, analysisH - 1);
    const eyeScanBottom = clamp(Math.round(fy + fh * 0.55), eyeScanTop + 2, analysisH - 1);
    const leftX0 = clamp(Math.round(fx + fw * 0.16), 0, analysisW - 1);
    const midX = clamp(Math.round(faceCenterX * analysisW), 1, analysisW - 2);
    const rightX1 = clamp(Math.round(fx + fw * 0.84), midX + 1, analysisW - 1);

    let bestLeftY = Math.round(fy + fh * 0.38);
    let bestLeftDark = Infinity;
    let bestRightY = Math.round(fy + fh * 0.38);
    let bestRightDark = Infinity;

    for (let y = eyeScanTop; y <= eyeScanBottom; y++) {
      let lSum = 0;
      let lCnt = 0;
      for (let x = leftX0; x < midX - Math.max(2, Math.round(fw * 0.06)); x++) {
        lSum += lum[y * analysisW + x];
        lCnt++;
      }
      if (lCnt > 0) {
        const avgL = lSum / lCnt;
        if (avgL < bestLeftDark) {
          bestLeftDark = avgL;
          bestLeftY = y;
        }
      }

      let rSum = 0;
      let rCnt = 0;
      for (let x = midX + Math.max(2, Math.round(fw * 0.06)); x <= rightX1; x++) {
        rSum += lum[y * analysisW + x];
        rCnt++;
      }
      if (rCnt > 0) {
        const avgR = rSum / rCnt;
        if (avgR < bestRightDark) {
          bestRightDark = avgR;
          bestRightY = y;
        }
      }
    }

    const eyeSpan = Math.max(8, fw * 0.45);
    eyeY = clamp((bestLeftY + bestRightY) / 2 / analysisH, faceBox.y + 0.04, faceBox.y + faceBox.height * 0.65);
    const rawTilt = (Math.atan2(bestRightY - bestLeftY, eyeSpan) * 180) / Math.PI;
    // Only apply automatic tilt correction if subtle and consistent
    tiltDeg = Math.abs(rawTilt) > 0.8 && Math.abs(rawTilt) < 7 ? clamp(rawTilt, -6, 6) : 0;
  }

  // Estimate background reference color from top left & top right corners
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;
  const cornerW = Math.max(6, Math.round(analysisW * 0.1));
  const cornerH = Math.max(6, Math.round(analysisH * 0.08));
  for (let y = 0; y < cornerH; y++) {
    for (let x = 0; x < cornerW; x++) {
      const i1 = (y * analysisW + x) * 4;
      const i2 = (y * analysisW + (analysisW - 1 - x)) * 4;
      bgR += data[i1] + data[i2];
      bgG += data[i1 + 1] + data[i2 + 1];
      bgB += data[i1 + 2] + data[i2 + 2];
      bgCount += 2;
    }
  }
  bgR /= bgCount;
  bgG /= bgCount;
  bgB /= bgCount;

  // Scan upward from forehead to detect hair crown top
  const foreheadY = clamp(Math.round(fy + fh * 0.16), 2, analysisH - 1);
  const cxPx = clamp(Math.round(faceCenterX * analysisW), 4, analysisW - 5);
  const halfBand = Math.max(3, Math.round(fw * 0.16));
  let headTopPx = clamp(Math.round(fy - fh * 0.18), 0, foreheadY);

  for (let y = foreheadY; y >= 1; y--) {
    let fgDiff = 0;
    let cnt = 0;
    for (let x = Math.max(0, cxPx - halfBand); x <= Math.min(analysisW - 1, cxPx + halfBand); x++) {
      const idx = (y * analysisW + x) * 4;
      const dr = data[idx] - bgR;
      const dg = data[idx + 1] - bgG;
      const db = data[idx + 2] - bgB;
      fgDiff += Math.sqrt(dr * dr + dg * dg + db * db);
      cnt++;
    }
    const meanDiff = fgDiff / Math.max(1, cnt);
    if (meanDiff < 24 && y < fy + fh * 0.08) {
      headTopPx = Math.max(0, y - 2);
      break;
    }
    if (y === 1) {
      headTopPx = Math.max(0, fy - Math.round(fh * 0.2));
    }
  }

  // Clamp reasonable hair height above faceBox
  const minHeadTop = Math.max(0, faceBox.y - faceBox.height * 0.28);
  const maxHeadTop = Math.max(0.01, faceBox.y + faceBox.height * 0.05);
  const headTopY = clamp(headTopPx / analysisH, minHeadTop, maxHeadTop);

  // Chin estimate from faceBox bottom (tighten slightly if neck skin bleeds down)
  let chinPx = clamp(Math.round(fy + fh * 0.96), fy + 8, analysisH - 1);
  for (let y = Math.round(fy + fh * 0.72); y <= Math.min(analysisH - 1, Math.round(fy + fh * 1.06)); y++) {
    let rowSkin = 0;
    let cnt = 0;
    for (let x = Math.max(0, cxPx - halfBand); x <= Math.min(analysisW - 1, cxPx + halfBand); x++) {
      rowSkin += skin[y * analysisW + x];
      cnt++;
    }
    if (rowSkin / Math.max(1, cnt) < 0.25) {
      chinPx = y;
      break;
    }
  }
  const chinY = clamp(chinPx / analysisH, eyeY + 0.08, 0.94);

  // Measure average face luminance to recommend exposure/contrast balance
  let faceLumSum = 0;
  let faceLumCount = 0;
  for (let y = fy; y < Math.min(analysisH, fy + fh); y++) {
    for (let x = fx; x < Math.min(analysisW, fx + fw); x++) {
      if (skin[y * analysisW + x] > 0.3) {
        faceLumSum += lum[y * analysisW + x];
        faceLumCount++;
      }
    }
  }
  const avgLuminance = faceLumCount > 0 ? faceLumSum / faceLumCount : 138;
  const suggestedBrightness = clamp(Math.round((148 - avgLuminance) * 0.38), -18, 24);
  const suggestedContrast = avgLuminance < 115 ? 8 : 4;

  const confidence = nativeBox ? 0.96 : sumWeight > 18 ? 0.86 : 0.62;

  return {
    faceBox,
    headTopY,
    chinY,
    eyeY,
    faceCenterX,
    tiltDeg: Number(tiltDeg.toFixed(1)),
    confidence,
    avgLuminance: Math.round(avgLuminance),
    suggestedBrightness,
    suggestedContrast,
    sourceWidth: srcW,
    sourceHeight: srcH,
  };
}

export function computeAutoCropTransform(
  detected: DetectedPortrait,
  outputW: number,
  outputH: number,
  preset: PassportPreset
): CropTransform {
  const srcW = detected.sourceWidth;
  const srcH = detected.sourceHeight;
  const srcAspect = srcW / srcH;
  const outAspect = outputW / outputH;

  // Baseline scale fits the source image to cover the output frame at zoom = 1
  const baseScale =
    srcAspect > outAspect ? outputH / srcH : outputW / srcW;
  const drawnHAtZoom1 = srcH * baseScale;
  const drawnWAtZoom1 = srcW * baseScale;

  const headSpanNorm = Math.max(0.16, detected.chinY - detected.headTopY);
  const currentHeadPxAtZoom1 = headSpanNorm * drawnHAtZoom1;
  const targetHeadPx = preset.headHeightRatio * outputH;

  const zoom = clamp(targetHeadPx / Math.max(20, currentHeadPxAtZoom1), 0.7, 3.6);

  // Place faceCenterX at 0.5 horizontally
  const faceXFromCenter = (detected.faceCenterX - 0.5) * drawnWAtZoom1 * zoom;
  const offsetX = -faceXFromCenter / outputW;

  // Target eye position from top = (1 - eyeFromBottomRatio) * outputH
  // And ensure headTopY leaves comfortable top margin
  const targetEyeFromTop = (1 - preset.eyeFromBottomRatio) * outputH;
  const eyeFromCenter = (detected.eyeY - 0.5) * drawnHAtZoom1 * zoom;
  let desiredOffsetY = (targetEyeFromTop - outputH * 0.5 - eyeFromCenter) / outputH;

  // Ensure headTopY stays visible below top border (>= 6% margin)
  const headTopYInOut =
    outputH * 0.5 + desiredOffsetY * outputH + (detected.headTopY - 0.5) * drawnHAtZoom1 * zoom;
  const minTopMargin = outputH * 0.065;
  if (headTopYInOut < minTopMargin) {
    desiredOffsetY += (minTopMargin - headTopYInOut) / outputH;
  }

  return {
    zoom: Number(zoom.toFixed(3)),
    offsetX: Number(clamp(offsetX, -0.65, 0.65).toFixed(4)),
    offsetY: Number(clamp(desiredOffsetY, -0.65, 0.65).toFixed(4)),
    rotation: detected.tiltDeg,
  };
}

function addColorCluster(clusters: RgbCluster[], r: number, g: number, b: number) {
  for (const c of clusters) {
    const dr = c.r - r;
    const dg = c.g - g;
    const db = c.b - b;
    if (dr * dr + dg * dg + db * db < 650) {
      const total = c.count + 1;
      c.r = (c.r * c.count + r) / total;
      c.g = (c.g * c.count + g) / total;
      c.b = (c.b * c.count + b) / total;
      c.count = total;
      return;
    }
  }
  if (clusters.length < 14) {
    clusters.push({ r, g, b, count: 1 });
  }
}

/**
 * Removes background color spill from semi-transparent edge pixels (0.03 < a < 0.95)
 * by blending RGB toward nearby high-confidence foreground pixels.
 */
function decontaminateEdges(px: Uint8ClampedArray, w: number, h: number) {
  const copy = new Uint8ClampedArray(px);
  const r = 2;
  for (let y = r; y < h - r; y++) {
    for (let x = r; x < w - r; x++) {
      const idx = (y * w + x) * 4;
      const a = copy[idx + 3] / 255;
      if (a <= 0.03 || a >= 0.95) continue;

      let fgR = 0;
      let fgG = 0;
      let fgB = 0;
      let fgW = 0;

      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nIdx = ((y + dy) * w + (x + dx)) * 4;
          const na = copy[nIdx + 3] / 255;
          if (na >= 0.9) {
            const distSq = dx * dx + dy * dy + 1;
            const weight = (na * na) / distSq;
            fgR += copy[nIdx] * weight;
            fgG += copy[nIdx + 1] * weight;
            fgB += copy[nIdx + 2] * weight;
            fgW += weight;
          }
        }
      }

      if (fgW > 0) {
        const estR = fgR / fgW;
        const estG = fgG / fgW;
        const estB = fgB / fgW;
        const mix = clamp(1 - a, 0.2, 0.95);
        px[idx] = clamp(Math.round(copy[idx] * (1 - mix) + estR * mix), 0, 255);
        px[idx + 1] = clamp(Math.round(copy[idx + 1] * (1 - mix) + estG * mix), 0, 255);
        px[idx + 2] = clamp(Math.round(copy[idx + 2] * (1 - mix) + estB * mix), 0, 255);
      }
    }
  }
}

function sampleUpperWallClusters(
  px: Uint8ClampedArray,
  alpha: Float32Array | null,
  w: number,
  h: number,
  detected: DetectedPortrait
): RgbCluster[] {
  const clusters: RgbCluster[] = [];
  const topBand = Math.max(5, Math.round(h * 0.055));
  const sideBand = Math.max(4, Math.round(w * 0.035));
  const maxSideY = Math.min(Math.round(h * 0.36), Math.round(detected.chinY * h * 0.92));

  const trySample = (x: number, y: number, strictAlpha: boolean) => {
    const pos = y * w + x;
    if (strictAlpha && alpha && alpha[pos] > 0.25) return;
    const idx = pos * 4;
    addColorCluster(clusters, px[idx], px[idx + 1], px[idx + 2]);
  };

  for (let y = 0; y < topBand; y++) {
    for (let x = 0; x < w; x += 2) {
      trySample(x, y, true);
    }
  }
  for (let y = 0; y < maxSideY; y += 2) {
    for (let x = 0; x < sideBand; x++) {
      trySample(x, y, true);
      trySample(w - 1 - x, y, true);
    }
  }

  // Fallback if top corners had partial hair/foreground
  if (clusters.length === 0) {
    for (let y = 0; y < topBand; y++) {
      for (let x = 0; x < w; x += 4) {
        trySample(x, y, false);
      }
    }
  }
  return clusters;
}

function minClusterDistance(
  r: number,
  g: number,
  b: number,
  clusters: RgbCluster[]
): number {
  let minDist = Infinity;
  for (let c = 0; c < clusters.length; c++) {
    const cl = clusters[c];
    const dr = r - cl.r;
    const dg = g - cl.g;
    const db = b - cl.b;
    const d = Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

/**
 * Protects face, neck, collar, and shoulder clothing (posak) from neural segmentation
 * dropouts and fills enclosed interior holes while keeping hair/shoulder edges smooth.
 */
function protectClothingAndFillHoles(
  alpha: Float32Array,
  px: Uint8ClampedArray,
  w: number,
  h: number,
  detected: DetectedPortrait
) {
  const clusters = sampleUpperWallClusters(px, alpha, w, h, detected);

  const headCx = detected.faceCenterX * w;
  const headCy = ((detected.headTopY + detected.chinY) * 0.5) * h;
  const faceW = Math.max(w * 0.14, detected.faceBox.width * w);
  const headSpan = Math.max(h * 0.18, (detected.chinY - detected.headTopY) * h);
  const faceRx = faceW * 0.34;
  const faceRy = headSpan * 0.36;
  const chinPxY = detected.chinY * h;
  const headTopPxY = detected.headTopY * h;

  // 1. Protect inner face oval & neck/sternum column + color-verified torso clothing
  for (let y = 0; y < h; y++) {
    const tTorso = y >= chinPxY * 0.92 ? clamp((y - chinPxY) / (h - chinPxY + 1), 0, 1) : 0;
    const sternumHalfW = faceW * (0.36 + tTorso * 0.42);
    const outerShoulderHalfW = faceW * (0.72 + tTorso * 1.15);

    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const dx = (x - headCx) / faceRx;
      const dy = (y - headCy) / faceRy;

      // Safe inner face core
      if (dx * dx + dy * dy <= 0.85) {
        if (alpha[i] < 0.99) alpha[i] = 0.99;
        continue;
      }

      if (y >= chinPxY * 0.92) {
        const distFromCenter = Math.abs(x - headCx);

        // Central neck / collar / chest column is always subject
        if (distFromCenter <= sternumHalfW) {
          if (alpha[i] < 0.97) alpha[i] = Math.max(alpha[i], 0.97);
          continue;
        }

        // Shoulder & sleeve zone: restore pixels that clearly differ from upper wall backdrop
        if (distFromCenter <= outerShoulderHalfW && alpha[i] > 0.07 && alpha[i] < 0.92) {
          const pIdx = i * 4;
          const wallDist = minClusterDistance(px[pIdx], px[pIdx + 1], px[pIdx + 2], clusters);
          if (wallDist >= 28) {
            const boost = clamp((wallDist - 26) / 24, 0, 1);
            alpha[i] = Math.max(alpha[i], 0.55 + boost * 0.45);
          }
        }
      }
    }
  }

  // 2. External BFS flood-fill from top & upper-side borders to find true exterior background
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos] || alpha[pos] >= 0.34) return;
    visited[pos] = 1;
    queue[qTail++] = pos;
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
  }
  const upperSideLimit = Math.min(h - 1, Math.round(Math.max(h * 0.62, chinPxY * 1.18)));
  for (let y = 0; y <= upperSideLimit; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }
  // Seed lower side borders only if clearly wall-colored and outside shoulders
  for (let y = upperSideLimit + 1; y < h; y++) {
    for (const sx of [0, w - 1]) {
      const pos = y * w + sx;
      if (alpha[pos] < 0.14) {
        const idx = pos * 4;
        if (minClusterDistance(px[idx], px[idx + 1], px[idx + 2], clusters) < 24) {
          trySeed(sx, y);
        }
      }
    }
  }

  const dirs = [-1, 1, -w, w];
  while (qHead < qTail) {
    const curr = queue[qHead++];
    const cx = curr % w;
    const cy = (curr / w) | 0;
    for (let d = 0; d < 4; d++) {
      const next = curr + dirs[d];
      if (next < 0 || next >= w * h || visited[next]) continue;
      const nx = next % w;
      const ny = (next / w) | 0;
      if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
      if (alpha[next] < 0.34) {
        visited[next] = 1;
        queue[qTail++] = next;
      }
    }
  }

  // Fill enclosed holes inside the subject silhouette (e.g. white shirt/collar/glasses)
  const holeTopBound = Math.max(4, Math.round(headTopPxY));
  for (let y = holeTopBound; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!visited[i] && alpha[i] < 0.94) {
        alpha[i] = Math.max(alpha[i], 0.96);
      }
    }
  }
}

export function applyAlphaAdjustment(
  cutoutCanvas: HTMLCanvasElement,
  baseAlpha: Uint8ClampedArray,
  w: number,
  h: number,
  sensitivity: number,
  feather: number
) {
  const ctx = cutoutCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;

  // At default (sensitivity=42, feather=2), preserve pure neural + clothing-protected matte directly
  const isDefault = sensitivity === 42 && feather === 2;
  if (isDefault) {
    for (let i = 0; i < w * h; i++) {
      px[i * 4 + 3] = baseAlpha[i];
    }
    ctx.putImageData(imgData, 0, 0);
    return;
  }

  // Adjust ONLY transition boundary pixels (0.02 < a < 0.96) so solid clothes & face never fade
  const shift = ((sensitivity - 42) / 75) * 0.45;
  const alpha = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = baseAlpha[i] / 255;
    if (a <= 0.02) {
      alpha[i] = 0;
    } else if (a >= 0.96) {
      alpha[i] = 1;
    } else {
      alpha[i] = clamp((a - shift) / Math.max(0.25, 1 - Math.abs(shift) * 0.4), 0, 1);
    }
  }

  // Soften ONLY edge band around semi-transparent pixels when feather > 2
  const blurPasses = Math.max(0, Math.min(3, Math.round((feather - 1) * 0.6)));
  if (blurPasses > 0) {
    const temp = new Float32Array(w * h);
    for (let pass = 0; pass < blurPasses; pass++) {
      temp.set(alpha);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          // Preserve deep solid interior & deep clear background
          const c = alpha[i];
          const minN = Math.min(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
          const maxN = Math.max(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
          if ((c >= 0.99 && minN >= 0.99) || (c <= 0.01 && maxN <= 0.01)) continue;

          temp[i] =
            (alpha[i - w - 1] +
              alpha[i - w] * 2 +
              alpha[i - w + 1] +
              alpha[i - 1] * 2 +
              alpha[i] * 4 +
              alpha[i + 1] * 2 +
              alpha[i + w - 1] +
              alpha[i + w] * 2 +
              alpha[i + w + 1]) /
            16;
        }
      }
      alpha.set(temp);
    }
  }

  for (let i = 0; i < w * h; i++) {
    px[i * 4 + 3] = clamp(Math.round(alpha[i] * 255), 0, 255);
  }
  ctx.putImageData(imgData, 0, 0);
}

export async function buildForegroundAlphaMask(
  img: HTMLImageElement,
  detected: DetectedPortrait,
  sensitivity: number,
  feather: number,
  onProgress?: (pct: number) => void
): Promise<ForegroundMaskResult> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // Tier 1: Fast IS-Net Quint8 (with FP16 fallback) — high-accuracy smooth matting at 900px
  const maxIsNetDim = 900;
  const isScale = Math.min(1, maxIsNetDim / Math.max(srcW, srcH));
  const iw = Math.max(64, Math.round(srcW * isScale));
  const ih = Math.max(64, Math.round(srcH * isScale));

  const prepCanvas = document.createElement('canvas');
  prepCanvas.width = iw;
  prepCanvas.height = ih;
  const pctx = prepCanvas.getContext('2d')!;
  pctx.drawImage(img, 0, 0, iw, ih);

  const inputBlob = await new Promise<Blob>((resolve) =>
    prepCanvas.toBlob((b) => resolve(b || new Blob()), 'image/jpeg', 0.94)
  );

  if (inputBlob.size > 0) {
    const modelsToTry: Array<{ model: 'isnet_quint8' | 'isnet_fp16'; engine: CutoutEngine }> = [
      { model: 'isnet_quint8', engine: 'isnet-quint8' },
      { model: 'isnet_fp16', engine: 'isnet-fp16' },
    ];

    for (const candidate of modelsToTry) {
      try {
        const resultBlob = await removeBackground(inputBlob, {
          model: candidate.model,
          device: 'cpu',
          proxyToWorker: false,
          rescale: true,
          output: { format: 'image/png', quality: 1 },
          progress: (_key, current, total) => {
            if (onProgress && total > 0) {
              onProgress(clamp(Math.round((current / total) * 100), 8, 97));
            }
          },
        });

        const outUrl = URL.createObjectURL(resultBlob);
        const outImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = outUrl;
        });
        URL.revokeObjectURL(outUrl);

        const cutCanvas = document.createElement('canvas');
        cutCanvas.width = iw;
        cutCanvas.height = ih;
        const cctx = cutCanvas.getContext('2d', { willReadFrequently: true })!;
        // Draw original clean RGB first so foreground colors inside restored holes match perfectly
        cctx.drawImage(img, 0, 0, iw, ih);
        const origData = cctx.getImageData(0, 0, iw, ih);

        cctx.clearRect(0, 0, iw, ih);
        cctx.drawImage(outImg, 0, 0, iw, ih);
        const cutData = cctx.getImageData(0, 0, iw, ih);

        const alpha = new Float32Array(iw * ih);
        for (let i = 0; i < iw * ih; i++) {
          alpha[i] = cutData.data[i * 4 + 3] / 255;
        }

        // Protect clothing (posak), neck/collar, and fill interior holes
        protectClothingAndFillHoles(alpha, origData.data, iw, ih, detected);

        const baseAlpha = new Uint8ClampedArray(iw * ih);
        for (let i = 0; i < iw * ih; i++) {
          const prevAlpha = cutData.data[i * 4 + 3];
          const aByte = clamp(Math.round(alpha[i] * 255), 0, 255);
          baseAlpha[i] = aByte;
          cutData.data[i * 4 + 3] = aByte;
          if (aByte >= 210 || (aByte > 15 && prevAlpha < 210)) {
            cutData.data[i * 4] = origData.data[i * 4];
            cutData.data[i * 4 + 1] = origData.data[i * 4 + 1];
            cutData.data[i * 4 + 2] = origData.data[i * 4 + 2];
          }
        }

        decontaminateEdges(cutData.data, iw, ih);
        cctx.putImageData(cutData, 0, 0);

        if (sensitivity !== 42 || feather !== 2) {
          applyAlphaAdjustment(cutCanvas, baseAlpha, iw, ih, sensitivity, feather);
        }

        return {
          canvas: cutCanvas,
          baseAlpha,
          width: iw,
          height: ih,
          engine: candidate.engine,
        };
      } catch {
        // Try next candidate model or fall back to local MediaPipe
      }
    }
  }

  // Tier 2: Bundled local MediaPipe Selfie Segmenter + Clothing Protection + Edge Decontamination
  const maxDim = 680;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(64, Math.round(srcW * scale));
  const h = Math.max(64, Math.round(srcH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const srcData = ctx.getImageData(0, 0, w, h);
  const px = srcData.data;

  const neural = await runNeuralSelfieSegmentation(workCanvas);
  if (neural && neural.width === w && neural.height === h) {
    const fcx = clamp(Math.round(detected.faceCenterX * w), 4, w - 5);
    const fcy = clamp(Math.round(detected.eyeY * h), 4, h - 5);
    let faceProbSum = 0;
    let faceCnt = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        faceProbSum += neural.mask[(fcy + dy) * w + (fcx + dx)];
        faceCnt++;
      }
    }
    const faceAvg = faceProbSum / Math.max(1, faceCnt);
    const cornerAvg =
      (neural.mask[2 * w + 2] +
        neural.mask[2 * w + (w - 3)] +
        neural.mask[6 * w + 2] +
        neural.mask[6 * w + (w - 3)]) /
      4;
    const shouldInvert = faceAvg < cornerAvg;

    // Clothing-safe threshold curve: keeps shoulders/shirt intact even on lower probability scores
    const cutoff = 0.16 + ((sensitivity - 10) / 75) * 0.34;
    const low = Math.max(0.02, cutoff - 0.14);
    const high = Math.min(0.95, cutoff + 0.14);
    const alpha = new Float32Array(w * h);

    for (let i = 0; i < w * h; i++) {
      const p = shouldInvert ? 1 - neural.mask[i] : neural.mask[i];
      if (p <= low) alpha[i] = 0;
      else if (p >= high) alpha[i] = 1;
      else {
        const t = (p - low) / (high - low);
        alpha[i] = t * t * (3 - 2 * t);
      }
    }

    // Protect torso, collar, shoulders, and fill holes
    protectClothingAndFillHoles(alpha, px, w, h, detected);

    const blurPasses = Math.max(1, Math.min(3, Math.round(feather * 0.6)));
    const temp = new Float32Array(w * h);
    for (let pass = 0; pass < blurPasses; pass++) {
      temp.set(alpha);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const c = alpha[i];
          const minN = Math.min(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
          const maxN = Math.max(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
          if ((c >= 0.99 && minN >= 0.99) || (c <= 0.01 && maxN <= 0.01)) continue;
          temp[i] =
            (alpha[i - w - 1] +
              alpha[i - w] * 2 +
              alpha[i - w + 1] +
              alpha[i - 1] * 2 +
              alpha[i] * 4 +
              alpha[i + 1] * 2 +
              alpha[i + w - 1] +
              alpha[i + w] * 2 +
              alpha[i + w + 1]) /
            16;
        }
      }
      alpha.set(temp);
    }

    const baseAlpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) {
      const aVal = clamp(Math.round(alpha[i] * 255), 0, 255);
      px[i * 4 + 3] = aVal;
      baseAlpha[i] = aVal;
    }
    decontaminateEdges(px, w, h);
    ctx.putImageData(srcData, 0, 0);
    return {
      canvas: workCanvas,
      baseAlpha,
      width: w,
      height: h,
      engine: 'mediapipe',
    };
  }

  // Tier 3 Fallback: Border-seeded upper-wall color-cluster + protected torso extraction
  const clusters = sampleUpperWallClusters(px, null, w, h, detected);

  const headCx = detected.faceCenterX * w;
  const headCy = ((detected.headTopY + detected.chinY) * 0.5) * h;
  const headRx = Math.max(w * 0.1, detected.faceBox.width * w * 0.48);
  const headRy = Math.max(h * 0.1, (detected.chinY - detected.headTopY) * h * 0.45);
  const chinPxY = detected.chinY * h;

  const isInsideProtectedCore = (x: number, y: number): boolean => {
    const dx = (x - headCx) / headRx;
    const dy = (y - headCy) / headRy;
    if (dx * dx + dy * dy <= 0.8) return true;

    if (y >= chinPxY * 0.92) {
      const t = clamp((y - chinPxY) / (h - chinPxY + 1), 0, 1);
      const halfTorsoW = headRx * (0.95 + t * 2.1);
      if (Math.abs(x - headCx) <= halfTorsoW) return true;
    }
    return false;
  };

  const bgDist = new Float32Array(w * h);
  const threshold = 18 + sensitivity * 0.85;

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    bgDist[i] = minClusterDistance(px[idx], px[idx + 1], px[idx + 2], clusters);
  }

  const visited = new Uint8Array(w * h);
  const isBg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos] || isInsideProtectedCore(x, y)) return;
    if (bgDist[pos] <= threshold * 1.12) {
      visited[pos] = 1;
      isBg[pos] = 1;
      queue[qTail++] = pos;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
  }
  const sideSeedLimit = Math.min(h - 1, Math.round(Math.max(h * 0.55, chinPxY * 1.05)));
  for (let y = 0; y < sideSeedLimit; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const dirs = [-1, 1, -w, w];
  while (qHead < qTail) {
    const curr = queue[qHead++];
    const cx = curr % w;
    const cy = (curr / w) | 0;
    const cIdx = curr * 4;
    const cr = px[cIdx];
    const cg = px[cIdx + 1];
    const cb = px[cIdx + 2];

    for (let d = 0; d < 4; d++) {
      const next = curr + dirs[d];
      if (next < 0 || next >= w * h || visited[next]) continue;
      const nx = next % w;
      const ny = (next / w) | 0;
      if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
      if (isInsideProtectedCore(nx, ny)) continue;

      const nIdx = next * 4;
      const localDiff = Math.sqrt(
        0.3 * (px[nIdx] - cr) ** 2 +
          0.59 * (px[nIdx + 1] - cg) ** 2 +
          0.11 * (px[nIdx + 2] - cb) ** 2
      );

      const distOk = bgDist[next] <= threshold || (bgDist[next] <= threshold * 1.35 && localDiff <= 14);
      if (distOk) {
        visited[next] = 1;
        isBg[next] = 1;
        queue[qTail++] = next;
      }
    }
  }

  const alpha = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (isBg[i]) {
      const t = clamp((bgDist[i] - threshold * 0.65) / (threshold * 0.5), 0, 1);
      alpha[i] = t * 0.1;
    } else {
      alpha[i] = 1;
    }
  }

  protectClothingAndFillHoles(alpha, px, w, h, detected);

  const blurPasses = Math.max(1, Math.round(feather));
  const temp = new Float32Array(w * h);
  for (let pass = 0; pass < blurPasses; pass++) {
    temp.set(alpha);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const c = alpha[i];
        const minN = Math.min(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
        const maxN = Math.max(alpha[i - 1], alpha[i + 1], alpha[i - w], alpha[i + w]);
        if ((c >= 0.99 && minN >= 0.99) || (c <= 0.01 && maxN <= 0.01)) continue;
        temp[i] =
          (alpha[i - w - 1] +
            alpha[i - w] * 2 +
            alpha[i - w + 1] +
            alpha[i - 1] * 2 +
            alpha[i] * 4 +
            alpha[i + 1] * 2 +
            alpha[i + w - 1] +
            alpha[i + w] * 2 +
            alpha[i + w + 1]) /
          16;
      }
    }
    alpha.set(temp);
  }

  const baseAlpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = clamp(Math.round(alpha[i] * 255), 0, 255);
    px[i * 4 + 3] = a;
    baseAlpha[i] = a;
  }
  decontaminateEdges(px, w, h);
  ctx.putImageData(srcData, 0, 0);

  return {
    canvas: workCanvas,
    baseAlpha,
    width: w,
    height: h,
    engine: 'classic',
  };
}

function applyStudioSubjectEffects(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  adjustments: StudioAdjustments
) {
  const { warmth, sharpness, skinSmooth, autoWhiteBalance } = adjustments;
  if (warmth === 0 && sharpness === 0 && skinSmooth === 0 && !autoWhiteBalance) return;

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // 1. Free AI Shadow Lift & Color-Cast Balance on subject skin/midtones
  if (autoWhiteBalance) {
    let leftLumSum = 0;
    let leftCnt = 0;
    let rightLumSum = 0;
    let rightCnt = 0;
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    let fgCnt = 0;
    const midX = w * 0.5;

    for (let y = Math.round(h * 0.14); y < Math.round(h * 0.72); y += 2) {
      for (let x = Math.round(w * 0.22); x < Math.round(w * 0.78); x += 2) {
        const i = (y * w + x) * 4;
        if (d[i + 3] < 200) continue;
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        avgR += r;
        avgG += g;
        avgB += b;
        fgCnt++;
        if (computeSkinLikelihood(r, g, b) > 0.35) {
          if (x < midX) {
            leftLumSum += lum;
            leftCnt++;
          } else {
            rightLumSum += lum;
            rightCnt++;
          }
        }
      }
    }

    const leftAvg = leftCnt > 20 ? leftLumSum / leftCnt : 0;
    const rightAvg = rightCnt > 20 ? rightLumSum / rightCnt : 0;
    const lumDiff = leftAvg > 0 && rightAvg > 0 ? leftAvg - rightAvg : 0;
    const brightenSide = Math.abs(lumDiff) > 8 ? clamp(Math.abs(lumDiff) * 0.38, 0, 18) : 0;
    const liftLeft = lumDiff < -8;
    const liftRight = lumDiff > 8;

    // Gentle indoor yellow/blue cast neutralization
    let castR = 0;
    let castB = 0;
    if (fgCnt > 50) {
      const mR = avgR / fgCnt;
      const mG = avgG / fgCnt;
      const mB = avgB / fgCnt;
      const neutral = (mR + mG + mB) / 3;
      castR = clamp((neutral - mR) * 0.16, -8, 8);
      castB = clamp((neutral - mB) * 0.16, -8, 8);
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] < 10) continue;
        let boost = 0;
        if (brightenSide > 0) {
          const factor = liftLeft
            ? clamp((midX - x) / (w * 0.35), 0, 1)
            : liftRight
            ? clamp((x - midX) / (w * 0.35), 0, 1)
            : 0;
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          // Lift shadows gently without blowing out highlights
          const shadowWeight = clamp((195 - lum) / 140, 0, 1);
          boost = brightenSide * factor * shadowWeight;
        }
        d[i] = clamp(d[i] + castR + boost, 0, 255);
        d[i + 1] = clamp(d[i + 1] + boost, 0, 255);
        d[i + 2] = clamp(d[i + 2] + castB + boost, 0, 255);
      }
    }
  }

  // 2. Warmth shift (only on subject pixels)
  if (warmth !== 0) {
    const rShift = warmth * 0.8;
    const bShift = -warmth * 0.8;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      d[i] = clamp(d[i] + rShift, 0, 255);
      d[i + 2] = clamp(d[i + 2] + bShift, 0, 255);
    }
  }

  // 3. Free AI Edge-Preserving Skin Polish (LUT bilateral filter strictly on skin pixels)
  if (skinSmooth > 0) {
    const copy = new Uint8ClampedArray(d);
    const blendStrength = clamp((skinSmooth / 60) * 0.68, 0, 0.72);
    const rad = 2;

    for (let y = rad; y < h - rad; y++) {
      for (let x = rad; x < w - rad; x++) {
        const i = (y * w + x) * 4;
        if (copy[i + 3] < 200) continue;
        const r0 = copy[i];
        const g0 = copy[i + 1];
        const b0 = copy[i + 2];
        const lum0 = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
        if (lum0 < 62) continue;
        const skinScore = computeSkinLikelihood(r0, g0, b0);
        if (skinScore < 0.34) continue;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;

        for (let dy = -rad; dy <= rad; dy++) {
          const rowOffset = (y + dy) * w;
          for (let dx = -rad; dx <= rad; dx++) {
            const ni = (rowOffset + x + dx) * 4;
            if (copy[ni + 3] < 200) continue;
            const dr = copy[ni] - r0;
            const dg = copy[ni + 1] - g0;
            const db = copy[ni + 2] - b0;
            const lutIdx = Math.min(
              BILATERAL_EXP_LUT.length - 1,
              ((dr * dr + dg * dg + db * db) * BILATERAL_LUT_SCALE) | 0
            );
            const wgt = BILATERAL_EXP_LUT[lutIdx];
            sumR += copy[ni] * wgt;
            sumG += copy[ni + 1] * wgt;
            sumB += copy[ni + 2] * wgt;
            sumW += wgt;
          }
        }

        if (sumW > 0) {
          const mix = blendStrength * clamp((skinScore - 0.3) / 0.45, 0, 1);
          d[i] = clamp(Math.round(r0 * (1 - mix) + (sumR / sumW) * mix), 0, 255);
          d[i + 1] = clamp(Math.round(g0 * (1 - mix) + (sumG / sumW) * mix), 0, 255);
          d[i + 2] = clamp(Math.round(b0 * (1 - mix) + (sumB / sumW) * mix), 0, 255);
        }
      }
    }
  }

  // 4. Crisp Clarity / Unsharp Mask on subject
  if (sharpness > 0) {
    const amount = (sharpness / 100) * 0.55;
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        if (copy[i + 3] < 200) continue;
        for (let c = 0; c < 3; c++) {
          const blur =
            (copy[i - w * 4 + c] +
              copy[i + w * 4 + c] +
              copy[i - 4 + c] +
              copy[i + 4 + c] +
              copy[i + c] * 4) /
            8;
          d[i + c] = clamp(copy[i + c] + (copy[i + c] - blur) * amount, 0, 255);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export function composeMaskedSubject(
  img: HTMLImageElement,
  maskCanvas: HTMLCanvasElement,
  manualRestoreCanvas: HTMLCanvasElement | null,
  manualEraseCanvas: HTMLCanvasElement | null,
  targetCanvas?: HTMLCanvasElement | null
): HTMLCanvasElement {
  const comp = targetCanvas || document.createElement('canvas');
  if (comp.width !== maskCanvas.width) comp.width = maskCanvas.width;
  if (comp.height !== maskCanvas.height) comp.height = maskCanvas.height;
  const cctx = comp.getContext('2d')!;
  cctx.clearRect(0, 0, comp.width, comp.height);

  if (manualRestoreCanvas) {
    const restoreLayer = document.createElement('canvas');
    restoreLayer.width = comp.width;
    restoreLayer.height = comp.height;
    const rctx = restoreLayer.getContext('2d')!;
    rctx.drawImage(img, 0, 0, comp.width, comp.height);
    rctx.globalCompositeOperation = 'destination-in';
    rctx.drawImage(manualRestoreCanvas, 0, 0, comp.width, comp.height);
    cctx.drawImage(restoreLayer, 0, 0);
  }

  cctx.drawImage(maskCanvas, 0, 0);

  if (manualEraseCanvas) {
    cctx.globalCompositeOperation = 'destination-out';
    cctx.drawImage(manualEraseCanvas, 0, 0, comp.width, comp.height);
    cctx.globalCompositeOperation = 'source-over';
  }

  return comp;
}

export function renderPassportCanvas(
  targetCanvas: HTMLCanvasElement,
  img: HTMLImageElement,
  maskCanvas: HTMLCanvasElement | null,
  manualRestoreCanvas: HTMLCanvasElement | null,
  manualEraseCanvas: HTMLCanvasElement | null,
  transform: CropTransform,
  adjustments: StudioAdjustments,
  outputW: number,
  outputH: number,
  showOriginalOnly = false,
  precomposedSubject?: HTMLCanvasElement | null,
  fastPreview = false
) {
  if (targetCanvas.width !== outputW) targetCanvas.width = outputW;
  if (targetCanvas.height !== outputH) targetCanvas.height = outputH;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true })!;

  ctx.clearRect(0, 0, outputW, outputH);

  // Fill background color (unless comparing original or bg replacement disabled)
  if (!showOriginalOnly && adjustments.bgEnabled) {
    ctx.fillStyle = adjustments.bgColor;
    ctx.fillRect(0, 0, outputW, outputH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outputW, outputH);
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  let drawSource: HTMLImageElement | HTMLCanvasElement = img;
  if (!showOriginalOnly && adjustments.bgEnabled && maskCanvas) {
    drawSource =
      precomposedSubject &&
      precomposedSubject.width === maskCanvas.width &&
      precomposedSubject.height === maskCanvas.height
        ? precomposedSubject
        : composeMaskedSubject(img, maskCanvas, manualRestoreCanvas, manualEraseCanvas);
  }

  const srcAspect = srcW / srcH;
  const outAspect = outputW / outputH;
  const baseScale = srcAspect > outAspect ? outputH / srcH : outputW / srcW;
  const drawW = srcW * baseScale * transform.zoom;
  const drawH = srcH * baseScale * transform.zoom;

  const needsPixelEffects =
    !showOriginalOnly &&
    !fastPreview &&
    (adjustments.warmth !== 0 ||
      adjustments.sharpness !== 0 ||
      adjustments.skinSmooth !== 0 ||
      adjustments.autoWhiteBalance);

  const drawSubjectOnto = (destCtx: CanvasRenderingContext2D) => {
    destCtx.save();
    destCtx.translate(
      outputW * 0.5 + transform.offsetX * outputW,
      outputH * 0.5 + transform.offsetY * outputH
    );
    destCtx.rotate((transform.rotation * Math.PI) / 180);

    if (!showOriginalOnly) {
      const bPct = 100 + adjustments.brightness;
      const cPct = 100 + adjustments.contrast;
      destCtx.filter = `brightness(${bPct}%) contrast(${cPct}%)`;
    }

    destCtx.drawImage(drawSource, -drawW / 2, -drawH / 2, drawW, drawH);
    destCtx.restore();
  };

  if (!needsPixelEffects) {
    // Hardware-composited fast path (no offscreen allocation or CPU pixel loops)
    drawSubjectOnto(ctx);
    return;
  }

  // Render subject onto isolated layer so studio background stays 100% pure hex
  const subjectLayer = document.createElement('canvas');
  subjectLayer.width = outputW;
  subjectLayer.height = outputH;
  const sctx = subjectLayer.getContext('2d', { willReadFrequently: true })!;
  drawSubjectOnto(sctx);
  applyStudioSubjectEffects(sctx, outputW, outputH, adjustments);
  ctx.drawImage(subjectLayer, 0, 0);
}

export function getPresetPixelSize(preset: PassportPreset, customMm?: { w: number; h: number }) {
  const wMm = customMm ? customMm.w : preset.widthMm;
  const hMm = customMm ? customMm.h : preset.heightMm;
  // Special exact pixel preset for BD job portal 300x300
  if (preset.id === 'bd-job-300' && !customMm) {
    return { width: 300, height: 300, widthMm: wMm, heightMm: hMm };
  }
  const pxPerMm = preset.dpi / 25.4;
  return {
    width: Math.max(100, Math.round(wMm * pxPerMm)),
    height: Math.max(100, Math.round(hMm * pxPerMm)),
    widthMm: wMm,
    heightMm: hMm,
  };
}

export function calculateMaxCopies(
  paper: PaperPreset,
  photoWidthMm: number,
  photoHeightMm: number,
  gapMm: number
): { cols: number; rows: number; maxCopies: number; rotated: boolean } {
  const marginMm = 5;
  const availW = paper.widthMm - marginMm * 2;
  const availH = paper.heightMm - marginMm * 2;

  const colsNormal = Math.max(1, Math.floor((availW + gapMm) / (photoWidthMm + gapMm)));
  const rowsNormal = Math.max(1, Math.floor((availH + gapMm) / (photoHeightMm + gapMm)));
  const totalNormal = colsNormal * rowsNormal;

  const colsRot = Math.max(1, Math.floor((availW + gapMm) / (photoHeightMm + gapMm)));
  const rowsRot = Math.max(1, Math.floor((availH + gapMm) / (photoWidthMm + gapMm)));
  const totalRot = colsRot * rowsRot;

  if (totalRot > totalNormal) {
    return { cols: colsRot, rows: rowsRot, maxCopies: totalRot, rotated: true };
  }
  return { cols: colsNormal, rows: rowsNormal, maxCopies: totalNormal, rotated: false };
}

export function renderPrintSheetCanvas(
  targetCanvas: HTMLCanvasElement,
  singlePhotoCanvas: HTMLCanvasElement,
  paper: PaperPreset,
  photoWidthMm: number,
  photoHeightMm: number,
  sheetSettings: SheetSettings
) {
  const pxPerMm = paper.dpi / 25.4;
  const sheetW = Math.round(paper.widthMm * pxPerMm);
  const sheetH = Math.round(paper.heightMm * pxPerMm);

  targetCanvas.width = sheetW;
  targetCanvas.height = sheetH;
  const ctx = targetCanvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, sheetW, sheetH);

  const layout = calculateMaxCopies(paper, photoWidthMm, photoHeightMm, sheetSettings.gapMm);
  const targetCopies =
    sheetSettings.copies === 0
      ? layout.maxCopies
      : Math.min(sheetSettings.copies, layout.maxCopies);

  const cellW = Math.round((layout.rotated ? photoHeightMm : photoWidthMm) * pxPerMm);
  const cellH = Math.round((layout.rotated ? photoWidthMm : photoHeightMm) * pxPerMm);
  const gapPx = Math.round(sheetSettings.gapMm * pxPerMm);

  const gridW = layout.cols * cellW + (layout.cols - 1) * gapPx;
  const actualRows = Math.ceil(targetCopies / layout.cols);
  const gridH = actualRows * cellH + Math.max(0, actualRows - 1) * gapPx;

  const startX = Math.round((sheetW - gridW) / 2);
  const startY = Math.round((sheetH - gridH) / 2);

  for (let i = 0; i < targetCopies; i++) {
    const col = i % layout.cols;
    const row = Math.floor(i / layout.cols);
    const x = startX + col * (cellW + gapPx);
    const y = startY + row * (cellH + gapPx);

    if (layout.rotated) {
      ctx.save();
      ctx.translate(x + cellW / 2, y + cellH / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(singlePhotoCanvas, -cellH / 2, -cellW / 2, cellH, cellW);
      ctx.restore();
    } else {
      ctx.drawImage(singlePhotoCanvas, x, y, cellW, cellH);
    }

    if (sheetSettings.showBorder) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
    }

    if (sheetSettings.showCutMarks) {
      const mark = Math.round(3 * pxPerMm);
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(x - mark, y);
      ctx.lineTo(x - 4, y);
      ctx.moveTo(x, y - mark);
      ctx.lineTo(x, y - 4);
      // Top-right
      ctx.moveTo(x + cellW + 4, y);
      ctx.lineTo(x + cellW + mark, y);
      ctx.moveTo(x + cellW, y - mark);
      ctx.lineTo(x + cellW, y - 4);
      // Bottom-left
      ctx.moveTo(x - mark, y + cellH);
      ctx.lineTo(x - 4, y + cellH);
      ctx.moveTo(x, y + cellH + 4);
      ctx.lineTo(x, y + cellH + mark);
      // Bottom-right
      ctx.moveTo(x + cellW + 4, y + cellH);
      ctx.lineTo(x + cellW + mark, y + cellH);
      ctx.moveTo(x + cellW, y + cellH + 4);
      ctx.lineTo(x + cellW, y + cellH + mark);
      ctx.stroke();
    }
  }
}

export async function exportCanvasBlob(
  canvas: HTMLCanvasElement,
  format: 'image/png' | 'image/jpeg',
  maxKb: number | null
): Promise<Blob> {
  if (format === 'image/png' || !maxKb) {
    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob || new Blob()),
        format,
        format === 'image/jpeg' ? 0.96 : undefined
      );
    });
  }

  // Binary search JPEG quality to meet online portal max-KB limits
  let low = 0.25;
  let high = 0.98;
  let bestBlob: Blob | null = null;
  const targetBytes = maxKb * 1024;

  for (let iter = 0; iter < 8; iter++) {
    const mid = (low + high) / 2;
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b || new Blob()), 'image/jpeg', mid)
    );
    if (blob.size <= targetBytes) {
      bestBlob = blob;
      low = mid;
    } else {
      high = mid;
    }
  }

  if (bestBlob) return bestBlob;
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b || new Blob()), 'image/jpeg', 0.3)
  );
}

export function exportSinglePhotoPdf(
  canvas: HTMLCanvasElement,
  widthMm: number,
  heightMm: number,
  filename: string
) {
  const orientation = widthMm > heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [widthMm, heightMm],
  });
  const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
  doc.addImage(dataUrl, 'JPEG', 0, 0, widthMm, heightMm);
  doc.save(filename);
}

export function exportPrintSheetPdf(
  sheetCanvas: HTMLCanvasElement,
  paper: PaperPreset,
  filename: string
) {
  const orientation = paper.widthMm > paper.heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [paper.widthMm, paper.heightMm],
  });
  const dataUrl = sheetCanvas.toDataURL('image/jpeg', 0.95);
  doc.addImage(dataUrl, 'JPEG', 0, 0, paper.widthMm, paper.heightMm);
  doc.save(filename);
}

