/**
 * Non-identifying live-stream person presence detection utility.
 * Normalizes global frame brightness so webcam auto-exposure/lighting shifts
 * never trigger false positives on an empty frame.
 */

const SAMPLE_WIDTH = 96;
const SAMPLE_HEIGHT = 72;
const DIFF_THRESHOLD = 22;
const FOREGROUND_RATIO_THRESHOLD = 0.14;
const WARMUP_FRAMES = 3;

export function extractLumaFromRgba(rgbaData) {
  const pixelCount = Math.floor(rgbaData.length / 4);
  const luma = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    luma[i] = Math.round(
      0.299 * rgbaData[idx] + 0.587 * rgbaData[idx + 1] + 0.114 * rgbaData[idx + 2]
    );
  }
  return luma;
}

function computeMean(luma) {
  if (!luma || luma.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < luma.length; i += 1) {
    sum += luma[i];
  }
  return sum / luma.length;
}

/**
 * Compare mean-normalized current frame luminance against empty-room baseline.
 * Global brightness changes (auto-exposure) cancel out cleanly.
 */
export function evaluateForegroundPresence(
  currentLuma,
  baselineLuma,
  width = SAMPLE_WIDTH,
  height = SAMPLE_HEIGHT
) {
  if (!currentLuma || !baselineLuma || currentLuma.length !== baselineLuma.length) {
    return {
      personDetected: false,
      personCount: 0,
      multiplePeople: false,
      foregroundRatio: 0,
    };
  }

  const currMean = computeMean(currentLuma);
  const baseMean = computeMean(baselineLuma);

  // Reject completely blank/uninitialized solid black frames.
  if (currMean < 4) {
    return {
      personDetected: false,
      personCount: 0,
      multiplePeople: false,
      foregroundRatio: 0,
    };
  }

  const xStart = Math.floor(width * 0.12);
  const xEnd = Math.floor(width * 0.88);
  const yStart = Math.floor(height * 0.08);
  const yEnd = Math.floor(height * 0.95);

  const colCount = xEnd - xStart;
  const colActivity = new Uint16Array(colCount);
  let activePixels = 0;
  let totalPixels = 0;

  for (let y = yStart; y < yEnd; y += 1) {
    const rowOffset = y * width;
    for (let x = xStart; x < xEnd; x += 1) {
      totalPixels += 1;
      const normCurr = currentLuma[rowOffset + x] - currMean;
      const normBase = baselineLuma[rowOffset + x] - baseMean;
      if (Math.abs(normCurr - normBase) >= DIFF_THRESHOLD) {
        activePixels += 1;
        colActivity[x - xStart] += 1;
      }
    }
  }

  const foregroundRatio = totalPixels > 0 ? activePixels / totalPixels : 0;
  const personDetected = foregroundRatio >= FOREGROUND_RATIO_THRESHOLD;

  let regions = 0;
  let inRegion = false;
  let gap = 0;
  const minColHits = Math.max(4, Math.floor((yEnd - yStart) * 0.18));
  for (let c = 0; c < colCount; c += 1) {
    if (colActivity[c] >= minColHits) {
      if (!inRegion) {
        regions += 1;
        inRegion = true;
      }
      gap = 0;
    } else if (inRegion) {
      gap += 1;
      if (gap >= 6) {
        inRegion = false;
      }
    }
  }

  const personCount = personDetected ? Math.max(1, regions) : 0;
  return {
    personDetected,
    personCount,
    multiplePeople: personCount > 1,
    foregroundRatio,
  };
}

/**
 * Adaptive background + optional browser FaceDetector (presence count only) monitor.
 */
export function createStreamPresenceDetector() {
  let baselineLuma = null;
  let warmupSeen = 0;
  let canvas = null;
  let faceDetector = null;

  if (typeof window !== "undefined" && typeof window.FaceDetector === "function") {
    try {
      faceDetector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
    } catch {
      faceDetector = null;
    }
  }

  return {
    resetBaseline() {
      baselineLuma = null;
      warmupSeen = 0;
    },

    async detect(videoElement) {
      if (!videoElement) {
        return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
      }

      const hasDimensions =
        typeof videoElement.videoWidth === "number" &&
        videoElement.videoWidth > 0 &&
        videoElement.videoHeight > 0;

      if (faceDetector && hasDimensions && videoElement.readyState >= 2) {
        try {
          const faces = await faceDetector.detect(videoElement);
          if (Array.isArray(faces) && faces.length > 0) {
            return {
              personDetected: true,
              personCount: faces.length,
              multiplePeople: faces.length > 1,
              foregroundRatio: 1,
            };
          }
        } catch {
          // Fall back cleanly to foreground luminance comparison.
        }
      }

      if (typeof document === "undefined" || !hasDimensions || videoElement.readyState < 2) {
        return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
      }

      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = SAMPLE_WIDTH;
        canvas.height = SAMPLE_HEIGHT;
      }
      const ctx =
        canvas.getContext?.("2d", { willReadFrequently: true }) || canvas.getContext?.("2d");
      if (!ctx || typeof ctx.getImageData !== "function") {
        return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
      }

      try {
        ctx.drawImage(videoElement, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        const imageData = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
        if (!imageData?.data) {
          return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
        }
        const currentLuma = extractLumaFromRgba(imageData.data);
        if (computeMean(currentLuma) < 4) {
          return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
        }

        // Wait for initial auto-exposure stabilization before locking empty baseline.
        if (!baselineLuma) {
          warmupSeen += 1;
          if (warmupSeen < WARMUP_FRAMES) {
            return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
          }
          baselineLuma = currentLuma;
          return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
        }

        const res = evaluateForegroundPresence(
          currentLuma,
          baselineLuma,
          SAMPLE_WIDTH,
          SAMPLE_HEIGHT
        );
        if (!res.personDetected && res.foregroundRatio < 0.08) {
          for (let i = 0; i < baselineLuma.length; i += 1) {
            baselineLuma[i] = Math.round(baselineLuma[i] * 0.85 + currentLuma[i] * 0.15);
          }
        }
        return res;
      } catch {
        return { personDetected: false, personCount: 0, multiplePeople: false, foregroundRatio: 0 };
      }
    },
  };
}
