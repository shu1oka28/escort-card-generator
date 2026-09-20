import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createGuest } from '../src/domain/guest.js';
import {
  buildPassPayload,
  isProPlan,
  issueTicket,
  updateTicket,
  revokeTicket,
  checkUsage,
  WalletWalletTimeoutError,
  WalletWalletApiError,
} from '../src/adapters/walletWalletAdapter.js';

function sampleGuest(overrides = {}) {
  return {
    ...createGuest(),
    name: '田中太郎',
    seat: 'A-1',
    meetingTime: '10:00',
    meetingPlace: '式場ロビー',
    message: 'おめでとう!',
    reservation: { requested: true },
    stripImageDataUri: 'data:image/jpeg;base64,AAAA',
    ...overrides,
  };
}

// TO-C: WalletWalletへのリクエストに氏名が含まれないこと(CI-6/CI-27)
describe('CI-27: 氏名除外フィルタ', () => {
  it('氏名フィールドの値がリクエストボディのどこにも出現しない', () => {
    const payload = buildPassPayload(sampleGuest(), { isPro: true });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('田中太郎');
  });

  it('席・集合時刻・集合場所は含まれる', () => {
    const payload = buildPassPayload(sampleGuest(), { isPro: true });
    const serialized = JSON.stringify(payload);
    expect(serialized).toContain('A-1');
    expect(serialized).toContain('10:00');
    expect(serialized).toContain('式場ロビー');
  });
});

// CI-4/CI-28: Free相当では写真フィールドを含めない
describe('CI-28: プランに応じた写真フィールドの出し分け', () => {
  it('Pro相当ではstripURLを含む', () => {
    const payload = buildPassPayload(sampleGuest(), { isPro: true });
    expect(payload.stripURL).toBe('data:image/jpeg;base64,AAAA');
  });

  it('Free相当ではstripURLを含まない', () => {
    const payload = buildPassPayload(sampleGuest(), { isPro: false });
    expect(payload.stripURL).toBeUndefined();
  });
});

describe('プラン判定(Q4)', () => {
  it('pro/business/byok/trialはPro相当', () => {
    expect(isProPlan('pro')).toBe(true);
    expect(isProPlan('business')).toBe(true);
    expect(isProPlan('byok')).toBe(true);
    expect(isProPlan('trial')).toBe(true);
  });

  it('freeはFree相当', () => {
    expect(isProPlan('free')).toBe(false);
  });
});

describe('API呼び出し', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('issueTicketはPOST /api/passesを呼びserialNumber/ticketUrlを返す(CI-5)', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ serialNumber: 'SN-1', shareUrl: 'https://example.test/t/1' }),
    });

    const result = await issueTicket(sampleGuest(), { apiKey: 'key', isPro: true });

    expect(result).toEqual({ serialNumber: 'SN-1', ticketUrl: 'https://example.test/t/1' });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/passes');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer key');
  });

  it('updateTicketはPUT /api/passes/<serial>を呼ぶ(CI-15)', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const guest = { ...sampleGuest(), serialNumber: 'SN-1' };

    await updateTicket(guest, { apiKey: 'key', isPro: true });

    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/passes/SN-1');
    expect(options.method).toBe('PUT');
  });

  it('revokeTicketはDELETE /api/passes/<serial>を呼ぶ(CI-19)', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const guest = { ...sampleGuest(), serialNumber: 'SN-1' };

    await revokeTicket(guest, { apiKey: 'key' });

    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/passes/SN-1');
    expect(options.method).toBe('DELETE');
  });

  it('checkUsageは/api/auth/usageを呼ぶ', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ count: 1, limit: 100, remaining: 99, resetDate: '2026-10-01', plan: 'free' }),
    });

    const usage = await checkUsage('key');

    expect(usage.plan).toBe('free');
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/auth/usage');
  });

  // CI-11a/CI-11b: タイムアウトはWalletWalletTimeoutErrorとして識別可能であること
  it('タイムアウト(AbortError)はWalletWalletTimeoutErrorに変換される', async () => {
    const abortError = new Error('aborted');
    abortError.name = 'AbortError';
    global.fetch.mockRejectedValue(abortError);

    await expect(issueTicket(sampleGuest(), { apiKey: 'key', isPro: true })).rejects.toBeInstanceOf(
      WalletWalletTimeoutError
    );
  });

  it('非OKレスポンスはWalletWalletApiErrorになる', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 429, text: async () => 'rate limited' });

    await expect(issueTicket(sampleGuest(), { apiKey: 'key', isPro: true })).rejects.toBeInstanceOf(
      WalletWalletApiError
    );
  });
});
