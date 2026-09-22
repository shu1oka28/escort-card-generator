import { describe, it, expect, vi } from 'vitest';
import {
  TARGET_ASPECT_RATIO,
  TARGET_WIDTH,
  TARGET_HEIGHT,
  computeCenteredCropRect,
  estimateDataUriBytes,
  encodeWithinBudget,
  processStripImage,
} from '../src/media/imageProcessor.js';

describe('CI-7(Q7): 推奨アスペクト比3:1(1080x360)', () => {
  it('定数が公式doc準拠', () => {
    expect(TARGET_ASPECT_RATIO).toBe(3);
    expect(TARGET_WIDTH).toBe(1080);
    expect(TARGET_HEIGHT).toBe(360);
  });
});

describe('computeCenteredCropRect', () => {
  it('横長すぎる画像は左右を切り、高さいっぱいを使う', () => {
    const rect = computeCenteredCropRect(3000, 500); // ratio=6 > 3
    expect(rect.height).toBe(500);
    expect(rect.width).toBe(1500); // 500 * 3
    expect(rect.x).toBe((3000 - 1500) / 2);
    expect(rect.y).toBe(0);
  });

  it('縦長・正方形に近い画像は上下を切り、幅いっぱいを使う', () => {
    const rect = computeCenteredCropRect(1000, 1000); // ratio=1 < 3
    expect(rect.width).toBe(1000);
    expect(rect.height).toBeCloseTo(1000 / 3);
    expect(rect.x).toBe(0);
  });

  it('ちょうど3:1の画像はクロップなし(全体を使う)', () => {
    const rect = computeCenteredCropRect(900, 300);
    expect(rect).toEqual({ x: 0, y: 0, width: 900, height: 300 });
  });
});

describe('estimateDataUriBytes', () => {
  it('base64部分からおおよそのバイト数を算出する', () => {
    // "hello" (5 bytes) の base64 は "aGVsbG8=" (パディング1)
    const dataUri = 'data:image/jpeg;base64,aGVsbG8=';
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

describe('processStripImage', () => {
  it('PNG data URIとして出力する(stripURLはPNG data URIのみ受け付けるため、実機確認済み)', async () => {
    const drawImage = vi.fn();
    const toDataURL = vi.fn((mimeType) => `data:${mimeType};base64,AAA=`);
    const fakeCanvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toDataURL };
    const canvasFactory = vi.fn((w, h) => {
      fakeCanvas.width = w;
      fakeCanvas.height = h;
      return fakeCanvas;
    });
    const fakeBitmap = { kind: 'bitmap' };
    const loadBitmap = vi.fn(async () => fakeBitmap);
    const cropRect = { x: 10, y: 20, width: 300, height: 100 };

    const dataUri = await processStripImage({ name: 'photo.png' }, cropRect, {
      canvasFactory,
      loadBitmap,
    });

    expect(canvasFactory).toHaveBeenCalledWith(TARGET_WIDTH, TARGET_HEIGHT);
    expect(drawImage).toHaveBeenCalledWith(
      fakeBitmap,
      10,
      20,
      300,
      100,
      0,
      0,
      TARGET_WIDTH,
      TARGET_HEIGHT
    );
    expect(toDataURL).toHaveBeenCalledWith('image/png');
    expect(dataUri).toBe('data:image/png;base64,AAA=');
  });

  it('1回目が予算超過なら、より小さい解像度のcanvasで再試行する', async () => {
    const drawImage = vi.fn();
    let call = 0;
    const toDataURL = vi.fn(() => {
      call += 1;
      // 1回目は予算超過(大きいサイズ)、2回目は予算内
      return call === 1 ? 'data:image/png;base64,' + 'A'.repeat(1_000_000) : 'data:image/png;base64,AAA=';
    });
    const fakeCanvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toDataURL };
    const canvasFactory = vi.fn((w, h) => {
      fakeCanvas.width = w;
      fakeCanvas.height = h;
      return fakeCanvas;
    });
    const loadBitmap = vi.fn(async () => ({ kind: 'bitmap' }));
    const cropRect = { x: 0, y: 0, width: 900, height: 300 };

    await processStripImage({ name: 'photo.png' }, cropRect, { canvasFactory, loadBitmap });

    expect(canvasFactory).toHaveBeenCalledTimes(2);
    expect(canvasFactory).toHaveBeenNthCalledWith(1, TARGET_WIDTH, TARGET_HEIGHT);
    // 2回目はSCALE_STEPSの2番目(0.85)相当の解像度に縮小される
    expect(canvasFactory).toHaveBeenNthCalledWith(2, Math.round(TARGET_WIDTH * 0.85), Math.round(TARGET_HEIGHT * 0.85));
  });
});
