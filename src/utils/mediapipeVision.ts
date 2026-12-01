import { FaceDetector, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

let visionPromise: Promise<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>> | null = null;
let faceDetectorPromise: Promise<FaceDetector | null> | null = null;
let segmenterPromise: Promise<ImageSegmenter | null> | null = null;

async function getVisionFileset() {
  if (!visionPromise) {
    visionPromise = FilesetResolver.forVisionTasks('/mediapipe/wasm').catch(async () => {
      return FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm'
      );
    });
  }
  return visionPromise;
}

export async function getMediaPipeFaceDetector(): Promise<FaceDetector | null> {
  if (!faceDetectorPromise) {
    faceDetectorPromise = (async () => {
      try {
        const vision = await getVisionFileset();
        return await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/blaze_face_short_range.tflite',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          minDetectionConfidence: 0.45,
        });
      } catch {
        try {
          const vision = await getVisionFileset();
          return await FaceDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.45,
          });
        } catch {
          return null;
        }
      }
    })();
  }
  return faceDetectorPromise;
}

export async function getMediaPipeSegmenter(): Promise<ImageSegmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        const vision = await getVisionFileset();
        return await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/selfie_segmenter.tflite',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch {
        try {
          const vision = await getVisionFileset();
          return await ImageSegmenter.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          return null;
        }
      }
    })();
  }
  return segmenterPromise;
}

export interface NeuralSegmentationResult {
  mask: Float32Array;
  width: number;
  height: number;
}

export async function runNeuralSelfieSegmentation(
  sourceCanvas: HTMLCanvasElement
): Promise<NeuralSegmentationResult | null> {
  try {
    const segmenter = await getMediaPipeSegmenter();
    if (!segmenter) return null;

    const result = segmenter.segment(sourceCanvas);
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) {
      result.close();
      return null;
    }

    // In selfie_segmenter, confidenceMasks[0] holds foreground person probability (or if 2 masks, index 1 is foreground)
    const fgMask = masks.length > 1 ? masks[1] : masks[0];
    const floatArr = fgMask.getAsFloat32Array();
    const copy = new Float32Array(floatArr.length);
    copy.set(floatArr);
    const width = fgMask.width;
    const height = fgMask.height;
    result.close();

    return { mask: copy, width, height };
  } catch {
    return null;
  }
}
