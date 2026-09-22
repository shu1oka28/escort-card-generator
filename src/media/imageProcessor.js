// WalletWallet公式doc: stripURL/logoURL/iconURLはいずれもHTTPS URLか"PNG data URI"のみ受け付ける
// (JPEGのdata URIは拒否される、実機確認済み)。PNGは可逆圧縮でqualityパラメータを持たないため、
// 予算超過時は解像度を段階的に下げてサイズを制御する(strip/logo/icon共通)。
export const MAX_OUTPUT_BYTES = 700 * 1024;
const SCALE_STEPS = [1, 0.85, 0.7, 0.55, 0.4];

// CI-43/44/45: 実在3variantのプロファイル。将来variantが増えない限りこれ以上抽象化しない。
export const STRIP_PROFILE = { aspectRatio: 3, targetWidth: 1080, targetHeight: 360, maxBytes: MAX_OUTPUT_BYTES };
export const LOGO_PROFILE = { aspectRatio: 1, targetWidth: 160, targetHeight: 160, maxBytes: MAX_OUTPUT_BYTES };
export const ICON_PROFILE = { aspectRatio: 1, targetWidth: 120, targetHeight: 120, maxBytes: MAX_OUTPUT_BYTES };

// クロップUIの初期提案矩形(ユーザーがドラッグして調整する前のデフォルト)。
export function computeCenteredCropRect(sourceWidth, sourceHeight, aspectRatio) {
  const sourceRatio = sourceWidth / sourceHeight;
  let width;
  let height;
  if (sourceRatio > aspectRatio) {
    height = sourceHeight;
    width = height * aspectRatio;
  } else {
    width = sourceWidth;
    height = width / aspectRatio;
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

// stepを段階的に下げながらmaxBytes以内に収まるエンコード結果を探す。
// 最後のstepでも超過する場合は、それ以上下げずその結果をそのまま返す(呼び出し元が警告表示する)。
export async function encodeWithinBudget(encode, { maxBytes = MAX_OUTPUT_BYTES, steps = SCALE_STEPS } = {}) {
  let lastResult = null;
  for (const step of steps) {
    const dataUri = await encode(step);
    const bytes = estimateDataUriBytes(dataUri);
    lastResult = { dataUri, bytes, step };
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

// Interface D: アップロードされた画像をcropRectでクロップし、profile(STRIP/LOGO/ICON)の
// 目標解像度へリサイズしてPNG data URIにする。canvasFactory/loadBitmapはテスト用に差し替え可能。
export async function processImage(
  file,
  cropRect,
  profile,
  { canvasFactory = defaultCanvasFactory, loadBitmap = defaultLoadBitmap, maxBytes = profile.maxBytes } = {}
) {
  const bitmap = await loadBitmap(file);

  const encode = (scale) => {
    const width = Math.round(profile.targetWidth * scale);
    const height = Math.round(profile.targetHeight * scale);
    const canvas = canvasFactory(width, height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, cropRect.x, cropRect.y, cropRect.width, cropRect.height, 0, 0, width, height);
    return Promise.resolve(canvas.toDataURL('image/png'));
  };

  const result = await encodeWithinBudget(encode, { maxBytes });
  return result.dataUri;
}
