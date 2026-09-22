// Q7/WalletWallet公式doc: stripURL推奨1080x360px(3:1)、最大1MB。
// base64化で元データの約1.37倍になるため、余裕を持って700KB程度を目標にする。
export const TARGET_ASPECT_RATIO = 3;
export const TARGET_WIDTH = 1080;
export const TARGET_HEIGHT = 360;
export const MAX_OUTPUT_BYTES = 700 * 1024;
const QUALITY_STEPS = [0.92, 0.8, 0.65, 0.5, 0.35];

// クロップUIの初期提案矩形(ユーザーがドラッグして調整する前のデフォルト)。
export function computeCenteredCropRect(sourceWidth, sourceHeight) {
  const sourceRatio = sourceWidth / sourceHeight;
  let width;
  let height;
  if (sourceRatio > TARGET_ASPECT_RATIO) {
    height = sourceHeight;
    width = height * TARGET_ASPECT_RATIO;
  } else {
    width = sourceWidth;
    height = width / TARGET_ASPECT_RATIO;
  }
  return {
    x: (sourceWidth - width) / 2,
    y: (sourceHeight - height) / 2,
    width,
    height,
  };
}

export function estimateDataUriBytes(dataUri) {
  const commaIndex = dataUri.indexOf(',');
  const base64 = commaIndex >= 0 ? dataUri.slice(commaIndex + 1) : dataUri;
  const padding = (base64.match(/=+$/) || [''])[0].length;
  return Math.floor((base64.length * 3) / 4) - padding;
}

// qualityを段階的に下げながらMAX_OUTPUT_BYTES以内に収まるエンコード結果を探す。
// 最後のqualityでも超過する場合は、それ以上下げずその結果をそのまま返す(呼び出し元が警告表示する)。
export async function encodeWithinBudget(encode, { maxBytes = MAX_OUTPUT_BYTES, qualities = QUALITY_STEPS } = {}) {
  let lastResult = null;
  for (const quality of qualities) {
    const dataUri = await encode(quality);
    const bytes = estimateDataUriBytes(dataUri);
    lastResult = { dataUri, bytes, quality };
    if (bytes <= maxBytes) {
      return lastResult;
    }
  }
  return lastResult;
}

function defaultCanvasFactory(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function defaultLoadBitmap(file) {
  return createImageBitmap(file);
}

// Interface D: アップロードされた画像をcropRectでクロップし、3:1(1080x360)へ
// リサイズ・圧縮してdata URIにする。canvasFactory/loadBitmapはテスト用に差し替え可能。
export async function processStripImage(
  file,
  cropRect,
  { canvasFactory = defaultCanvasFactory, loadBitmap = defaultLoadBitmap, maxBytes = MAX_OUTPUT_BYTES } = {}
) {
  const bitmap = await loadBitmap(file);
  const canvas = canvasFactory(TARGET_WIDTH, TARGET_HEIGHT);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(
    bitmap,
    cropRect.x,
    cropRect.y,
    cropRect.width,
    cropRect.height,
    0,
    0,
    TARGET_WIDTH,
    TARGET_HEIGHT
  );

  const encode = (quality) => Promise.resolve(canvas.toDataURL('image/jpeg', quality));
  const result = await encodeWithinBudget(encode, { maxBytes });
  return result.dataUri;
}
