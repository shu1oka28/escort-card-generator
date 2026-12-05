import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createGuest } from '../src/domain/guest.js';
import { createTable } from '../src/domain/table.js';
import { createEventSettings } from '../src/domain/eventSettings.js';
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
    name: 'テストデータ',
    meetingTime: '12:20',
    backFieldEntries: [
      { label: '着付け', value: '1/1 10:00 @ 衣装室' },
      { label: 'メッセージ', value: 'おめでとう!' },
    ],
    ...overrides,
  };
}

function sampleTable(overrides = {}) {
  return {
    ...createTable(),
    name: 'テーブル1',
    stripImageDataUri: 'data:image/png;base64,AAAA',
    ...overrides,
  };
}

function sampleEventSettings(overrides = {}) {
  return {
    ...createEventSettings(),
    ceremonyStart: '13:30',
    receptionStart: '14:30',
    weddingDate: '1/1',
    ...overrides,
  };
}

// TO-C: WalletWalletへのリクエストに氏名が含まれないこと(CI-27/CI-40)
describe('CI-27/CI-40: 氏名除外フィルタ', () => {
  it('氏名フィールドの値がリクエストボディのどこにも出現しない', () => {
    const guest = sampleGuest();
    const payload = buildPassPayload(guest, sampleEventSettings(), sampleTable(), { isPro: true });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain(guest.name);
  });

  it('テーブル・集合時刻・挙式開始・披露宴開始・backFieldEntryは含まれる', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    const serialized = JSON.stringify(payload);
    expect(serialized).toContain('テーブル1');
    expect(serialized).toContain('12:20');
    expect(serialized).toContain('13:30');
    expect(serialized).toContain('14:30');
    expect(serialized).toContain('衣装室');
  });
});

describe('CI-35: logoText/organizationNameの自動生成', () => {
  it('日付のみから生成し、直接指定できない', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    expect(payload.logoText).toBe('1/1 Escort Card');
    expect(payload.organizationName).toBe('1/1 Wedding Party');
  });
});

describe('CI-37: primaryFieldsは使わない', () => {
  it('payloadにprimaryFieldsキーが存在しない', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    expect(payload.primaryFields).toBeUndefined();
  });
});

describe('CI-38: secondaryFieldsは4項目・この順序', () => {
  it('集合時刻・挙式開始・披露宴開始・テーブルの順', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    expect(payload.secondaryFields).toEqual([
      { label: '集合時刻', value: '12:20' },
      { label: '挙式開始', value: '13:30' },
      { label: '披露宴開始', value: '14:30' },
      { label: 'テーブル', value: 'テーブル1' },
    ]);
  });

  it('テーブル未割当(table=null)ならテーブル名は空文字', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), null, { isPro: true });
    expect(payload.secondaryFields).toEqual([
      { label: '集合時刻', value: '12:20' },
      { label: '挙式開始', value: '13:30' },
      { label: '披露宴開始', value: '14:30' },
      { label: 'テーブル', value: '' },
    ]);
  });
});

describe('CI-39: backFieldsはbackFieldEntriesをそのまま変換', () => {
  it('changeMessageは付与しない', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    expect(payload.backFields).toEqual([
      { label: '着付け', value: '1/1 10:00 @ 衣装室' },
      { label: 'メッセージ', value: 'おめでとう!' },
    ]);
    payload.backFields.forEach((field) => expect(field.changeMessage).toBeUndefined());
  });
});

describe('CI-36: color/colorPresetの出し分け', () => {
  it('Free相当は常にcolorPreset、colorは送らない', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '#ea580c' }),
      sampleTable({ color: '' }),
      { isPro: false }
    );
    expect(payload.colorPreset).toBe('red');
    expect(payload.color).toBeUndefined();
  });

  it('Pro相当でeventSettings.colorが設定されていればcolorのみ送る', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '#ea580c' }),
      sampleTable({ color: '' }),
      { isPro: true }
    );
    expect(payload.color).toBe('#ea580c');
    expect(payload.colorPreset).toBeUndefined();
  });

  it('Pro相当でもcolor未設定ならcolorPresetを送る', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '' }),
      sampleTable({ color: '' }),
      { isPro: true }
    );
    expect(payload.colorPreset).toBe('red');
    expect(payload.color).toBeUndefined();
  });
});

describe('CI-65: table.colorはeventSettings.colorより優先される', () => {
  it('Pro相当でtable.colorがあればそれを送る(eventSettings.colorは無視)', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '#ea580c' }),
      sampleTable({ color: '#15803d' }),
      { isPro: true }
    );
    expect(payload.color).toBe('#15803d');
    expect(payload.colorPreset).toBeUndefined();
  });

  it('Pro相当でtable.color未設定ならeventSettings.colorを使う', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '#ea580c' }),
      sampleTable({ color: '' }),
      { isPro: true }
    );
    expect(payload.color).toBe('#ea580c');
  });

  it('Free相当ではtable.colorがあってもcolorPresetのみ送る', () => {
    const payload = buildPassPayload(
      sampleGuest(),
      sampleEventSettings({ color: '' }),
      sampleTable({ color: '#15803d' }),
      { isPro: false }
    );
    expect(payload.colorPreset).toBe('red');
    expect(payload.color).toBeUndefined();
  });

  it('テーブル未割当(table=null)ならeventSettings.colorを使う', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings({ color: '#ea580c' }), null, {
      isPro: true,
    });
    expect(payload.color).toBe('#ea580c');
  });
});

describe('CI-62: Lock-Screen Dates(relevantDates)の出し分け', () => {
  it('Pro相当でStarts/Endsが両方入力されていれば{startDate, endDate}の期間として設定する', () => {
    const payload = buildPassPayload(
      sampleGuest({ lockScreenStart: '2026-12-19T11:00:00+09:00', lockScreenEnd: '2026-12-19T17:00:00+09:00' }),
      sampleEventSettings(),
      sampleTable(),
      { isPro: true }
    );
    expect(payload.relevantDates).toEqual([
      { startDate: '2026-12-19T11:00:00+09:00', endDate: '2026-12-19T17:00:00+09:00' },
    ]);
  });

  it('Pro相当でStartsのみ入力されていれば単一の{date}として設定する', () => {
    const payload = buildPassPayload(
      sampleGuest({ lockScreenStart: '2026-12-19T11:00:00+09:00', lockScreenEnd: '' }),
      sampleEventSettings(),
      sampleTable(),
      { isPro: true }
    );
    expect(payload.relevantDates).toEqual([{ date: '2026-12-19T11:00:00+09:00' }]);
  });

  it('Pro相当でEndsのみ入力されていれば単一の{date}として設定する', () => {
    const payload = buildPassPayload(
      sampleGuest({ lockScreenStart: '', lockScreenEnd: '2026-12-19T17:00:00+09:00' }),
      sampleEventSettings(),
      sampleTable(),
      { isPro: true }
    );
    expect(payload.relevantDates).toEqual([{ date: '2026-12-19T17:00:00+09:00' }]);
  });

  it('両方空欄ならrelevantDatesキー自体を含めない', () => {
    const payload = buildPassPayload(
      sampleGuest({ lockScreenStart: '', lockScreenEnd: '' }),
      sampleEventSettings(),
      sampleTable(),
      { isPro: true }
    );
    expect(payload.relevantDates).toBeUndefined();
  });

  it('Free相当ではStarts/Endsが入力されていてもrelevantDatesを含めない', () => {
    const payload = buildPassPayload(
      sampleGuest({ lockScreenStart: '2026-12-19T11:00:00+09:00', lockScreenEnd: '2026-12-19T17:00:00+09:00' }),
      sampleEventSettings(),
      sampleTable(),
      { isPro: false }
    );
    expect(payload.relevantDates).toBeUndefined();
  });
});

// CI-41/CI-42: Free相当では画像系フィールド(strip/logo/icon)を一切含めない
describe('CI-41/CI-42: プランに応じた画像フィールドの出し分け', () => {
  const eventSettingsWithImages = sampleEventSettings({
    logoImageDataUri: 'data:image/png;base64,LOGO',
    iconImageDataUri: 'data:image/png;base64,ICON',
  });

  it('Pro相当ではstrip/logo/iconすべて含む', () => {
    const payload = buildPassPayload(sampleGuest(), eventSettingsWithImages, sampleTable(), {
      isPro: true,
    });
    expect(payload.stripURL).toBe('data:image/png;base64,AAAA');
    expect(payload.logoURL).toBe('data:image/png;base64,LOGO');
    expect(payload.iconURL).toBe('data:image/png;base64,ICON');
  });

  it('Free相当ではstrip/logo/iconすべて含まない', () => {
    const payload = buildPassPayload(sampleGuest(), eventSettingsWithImages, sampleTable(), {
      isPro: false,
    });
    expect(payload.stripURL).toBeUndefined();
    expect(payload.logoURL).toBeUndefined();
    expect(payload.iconURL).toBeUndefined();
  });

  it('テーブル未割当(table=null)ならstripURLを含まない', () => {
    const payload = buildPassPayload(sampleGuest(), eventSettingsWithImages, null, { isPro: true });
    expect(payload.stripURL).toBeUndefined();
  });
});

describe('CI-59/60: expirationDaysの出し分け', () => {
  it('expirationDaysが渡されればpayloadに含める', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
      expirationDays: 3,
    });
    expect(payload.expirationDays).toBe(3);
  });

  it('expirationDaysが渡されなければpayloadに含めない(無期限)', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
    });
    expect(payload.expirationDays).toBeUndefined();
  });

  it('expirationDaysがnullの場合もpayloadに含めない', () => {
    const payload = buildPassPayload(sampleGuest(), sampleEventSettings(), sampleTable(), {
      isPro: true,
      expirationDays: null,
    });
    expect(payload.expirationDays).toBeUndefined();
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

    const result = await issueTicket(sampleGuest(), sampleEventSettings(), sampleTable(), {
      apiKey: 'key',
      isPro: true,
    });

    expect(result).toEqual({ serialNumber: 'SN-1', ticketUrl: 'https://example.test/t/1' });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/passes');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer key');
  });

  it('updateTicketはPUT /api/passes/<serial>を呼ぶ(CI-15)', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
    const guest = { ...sampleGuest(), serialNumber: 'SN-1' };

    await updateTicket(guest, sampleEventSettings(), sampleTable(), { apiKey: 'key', isPro: true });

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

    await expect(
      issueTicket(sampleGuest(), sampleEventSettings(), sampleTable(), { apiKey: 'key', isPro: true })
    ).rejects.toBeInstanceOf(WalletWalletTimeoutError);
  });

  it('非OKレスポンスはWalletWalletApiErrorになる', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 429, text: async () => 'rate limited' });

    await expect(
      issueTicket(sampleGuest(), sampleEventSettings(), sampleTable(), { apiKey: 'key', isPro: true })
    ).rejects.toBeInstanceOf(WalletWalletApiError);
  });
});
