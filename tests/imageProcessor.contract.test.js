import { describe, it, expect, vi } from 'vitest';
import {
  STRIP_PROFILE,
  LOGO_PROFILE,
  ICON_PROFILE,
  computeCenteredCropRect,
  estimateDataUriBytes,
  encodeWithinBudget,
  processImage,
} from '../src/media/imageProcessor.js';

describe('CI-43/44/45: プロファイルが公式doc準拠', () => {
  it('STRIP: 3:1, 1080x360', () => {
    expect(STRIP_PROFILE).toEqual({ aspectRatio: 3, targetWidth: 1080, targetHeight: 360, maxBytes: 700 * 1024 });
  });

  it('LOGO: 1:1, 160x160', () => {
    expect(LOGO_PROFILE).toEqual({ aspectRatio: 1, targetWidth: 160, targetHeight: 160, maxBytes: 700 * 1024 });
  });

  it('ICON: 1:1, 120x120', () => {
    expect(ICON_PROFILE).toEqual({ aspectRatio: 1, targetWidth: 120, targetHeight: 120, maxBytes: 700 * 1024 });
  });
});

describe('computeCenteredCropRect', () => {
  it('横長すぎる画像は左右を切り、高さいっぱいを使う(3:1)', () => {
    const rect = computeCenteredCropRect(3000, 500, STRIP_PROFILE.aspectRatio); // ratio=6 > 3
    expect(rect.height).toBe(500);
    expect(rect.width).toBe(1500); // 500 * 3
    expect(rect.x).toBe((3000 - 1500) / 2);
    expect(rect.y).toBe(0);
  });

  it('縦長・正方形に近い画像は上下を切り、幅いっぱいを使う(3:1)', () => {
    const rect = computeCenteredCropRect(1000, 1000, STRIP_PROFILE.aspectRatio); // ratio=1 < 3
    expect(rect.width).toBe(1000);
    expect(rect.height).toBeCloseTo(1000 / 3);
    expect(rect.x).toBe(0);
  });

  it('ちょうど3:1の画像はクロップなし(全体を使う)', () => {
    const rect = computeCenteredCropRect(900, 300, STRIP_PROFILE.aspectRatio);
    expect(rect).toEqual({ x: 0, y: 0, width: 900, height: 300 });
  });

  it('1:1(LOGO/ICON)の場合は正方形にクロップする', () => {
    const rect = computeCenteredCropRect(800, 600, LOGO_PROFILE.aspectRatio);
    expect(rect.width).toBe(600);
    expect(rect.height).toBe(600);
    expect(rect.x).toBe(100);
    expect(rect.y).toBe(0);
  });
});

describe('estimateDataUriBytes', () => {
  it('base64部分からおおよそのバイト数を算出する', () => {
    // "hello" (5 bytes) の base64 は "aGVsbG8=" (パディング1)
    const dataUri = 'data:image/png;base64,aGVsbG8=';
    expect(estimateDataUriBytes(dataUri)).toBe(5);
  });
});

describe('encodeWithinBudget', () => {
  it('最初のstepで予算内に収まればそれを採用する', async () => {
    const encode = vi.fn(async () => 'data:image/png;base64,' + 'A'.repeat(100));
    const result = await encodeWithinBudget(encode, { maxBytes: 10000, steps: [1, 0.5] });
    expect(encode).toHaveBeenCalledTimes(1);
    expect(result.step).toBe(1);
  });

  it('予算を超える場合は解像度(step)を段階的に下げて再試行する', async () => {
    const sizesByStep = { 1: 200000, 0.7: 50000, 0.4: 5000 };
    const encode = vi.fn(async (step) => 'data:image/png;base64,' + 'A'.repeat(sizesByStep[step]));
    const result = await encodeWithinBudget(encode, { maxBytes: 10000, steps: [1, 0.7, 0.4] });
    expect(encode).toHaveBeenCalledTimes(3);
    expect(result.step).toBe(0.4);
  });

  it('最も低いstepでも予算超過する場合はそのまま結果を返す', async () => {
    const encode = vi.fn(async () => 'data:image/png;base64,' + 'A'.repeat(999999));
    const result = await encodeWithinBudget(encode, { maxBytes: 10, steps: [1, 0.5] });
    expect(encode).toHaveBeenCalledTimes(2);
    expect(result.bytes).toBeGreaterThan(10);
  });
});

function makeFakeCanvasEnv(toDataURLImpl) {
  const drawImage = vi.fn();
  const toDataURL = vi.fn(toDataURLImpl);
  const fakeCanvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toDataURL };
  const canvasFactory = vi.fn((w, h) => {
    fakeCanvas.width = w;
    fakeCanvas.height = h;
    return fakeCanvas;
  });
  return { drawImage, toDataURL, canvasFactory };
}

describe('processImage', () => {
  it('STRIP_PROFILEでPNG data URIとして出力する(実機確認済み: PNG data URIのみ受付)', async () => {
    const { drawImage, toDataURL, canvasFactory } = makeFakeCanvasEnv(
      (mimeType) => `data:${mimeType};base64,AAA=`
    );
    const fakeBitmap = { kind: 'bitmap' };
    const loadBitmap = vi.fn(async () => fakeBitmap);
    const cropRect = { x: 10, y: 20, width: 300, height: 100 };

    const dataUri = await processImage({ name: 'photo.png' }, cropRect, STRIP_PROFILE, {
      canvasFactory,
      loadBitmap,
    });

    expect(canvasFactory).toHaveBeenCalledWith(1080, 360);
    expect(drawImage).toHaveBeenCalledWith(fakeBitmap, 10, 20, 300, 100, 0, 0, 1080, 360);
    expect(toDataURL).toHaveBeenCalledWith('image/png');
    expect(dataUri).toBe('data:image/png;base64,AAA=');
  });

  it('LOGO_PROFILEでは160x160のcanvasを使う', async () => {
    const { canvasFactory } = makeFakeCanvasEnv(() => 'data:image/png;base64,AAA=');
    const loadBitmap = vi.fn(async () => ({ kind: 'bitmap' }));
    const cropRect = { x: 0, y: 0, width: 500, height: 500 };

    await processImage({ name: 'logo.png' }, cropRect, LOGO_PROFILE, { canvasFactory, loadBitmap });

    expect(canvasFactory).toHaveBeenCalledWith(160, 160);
  });

  it('ICON_PROFILEでは120x120のcanvasを使う', async () => {
    const { canvasFactory } = makeFakeCanvasEnv(() => 'data:image/png;base64,AAA=');
    const loadBitmap = vi.fn(async () => ({ kind: 'bitmap' }));
    const cropRect = { x: 0, y: 0, width: 400, height: 400 };

    await processImage({ name: 'icon.png' }, cropRect, ICON_PROFILE, { canvasFactory, loadBitmap });

    expect(canvasFactory).toHaveBeenCalledWith(120, 120);
  });

  it('1回目が予算超過なら、より小さい解像度のcanvasで再試行する(STRIP_PROFILE)', async () => {
    let call = 0;
    const { canvasFactory, drawImage } = makeFakeCanvasEnv(() => {
      call += 1;
      // 1回目は予算超過(大きいサイズ)、2回目は予算内
      return call === 1 ? 'data:image/png;base64,' + 'A'.repeat(1_000_000) : 'data:image/png;base64,AAA=';
    });
    const loadBitmap = vi.fn(async () => ({ kind: 'bitmap' }));
    const cropRect = { x: 0, y: 0, width: 900, height: 300 };

    await processImage({ name: 'photo.png' }, cropRect, STRIP_PROFILE, { canvasFactory, loadBitmap });

    expect(canvasFactory).toHaveBeenCalledTimes(2);
    expect(canvasFactory).toHaveBeenNthCalledWith(1, 1080, 360);
    // 2回目はSCALE_STEPSの2番目(0.85)相当の解像度に縮小される
    expect(canvasFactory).toHaveBeenNthCalledWith(2, Math.round(1080 * 0.85), Math.round(360 * 0.85));
    expect(drawImage).toHaveBeenCalledTimes(2);
  });
});
