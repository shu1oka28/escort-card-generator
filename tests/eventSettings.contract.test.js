import { describe, it, expect } from 'vitest';
import {
  createEventSettings,
  isEventSettingsComplete,
  deriveLogoText,
  deriveOrganizationName,
  COLOR_PRESETS,
  COLOR_PRESET_HEX,
  computeExpirationDays,
  toJstIsoString,
  withEventSettingsDefaults,
  isColorIncompatibleWithFreePlan,
} from '../src/domain/eventSettings.js';

describe('CI-34: EventSettingsの必須項目チェック', () => {
  it('挙式開始/披露宴開始/日付のいずれかが空なら不完全', () => {
    expect(isEventSettingsComplete(createEventSettings())).toBe(false);
    expect(
      isEventSettingsComplete({ ceremonyStart: '13:30', receptionStart: '', weddingDate: '12/19' })
    ).toBe(false);
  });

  it('全て揃っていれば完全', () => {
    expect(
      isEventSettingsComplete({ ceremonyStart: '13:30', receptionStart: '14:30', weddingDate: '12/19' })
    ).toBe(true);
  });
});

// CI-35(Q5-C): イニシャルは使わず、日付のみからlogoText/organizationNameを自動生成する
describe('CI-35: logoText/organizationNameの自動生成', () => {
  it('日付から"{date} Escort Card"形式を生成する', () => {
    expect(deriveLogoText({ weddingDate: '12/19' })).toBe('12/19 Escort Card');
  });

  it('日付から"{date} Wedding Party"形式を生成する', () => {
    expect(deriveOrganizationName({ weddingDate: '12/19' })).toBe('12/19 Wedding Party');
  });
});

describe('COLOR_PRESETS', () => {
  it('dev-memo記載の6色と一致する', () => {
    expect(COLOR_PRESETS).toEqual(['dark', 'blue', 'green', 'red', 'purple', 'orange']);
  });
});

describe('toJstIsoString(CI-54/55)', () => {
  it('datetime-local入力を+09:00固定のISO8601文字列に変換する', () => {
    expect(toJstIsoString('2026-12-20T10:00')).toBe('2026-12-20T10:00:00+09:00');
  });

  it('空文字はそのまま空文字を返す(未設定=無期限)', () => {
    expect(toJstIsoString('')).toBe('');
  });
});

describe('computeExpirationDays(CI-51/52/53)', () => {
  it('残り時間を24時間単位で切り上げる', () => {
    const now = new Date('2026-12-19T15:00:00+09:00');
    // 目標は翌日10:00 → 残り19時間 → 切り上げで1日
    const target = '2026-12-20T10:00:00+09:00';
    expect(computeExpirationDays(target, now)).toBe(1);
  });

  it('ちょうど24時間後なら1日(切り上げで増えない)', () => {
    const now = new Date('2026-12-19T15:00:00+09:00');
    const target = '2026-12-20T15:00:00+09:00';
    expect(computeExpirationDays(target, now)).toBe(1);
  });

  it('24時間+1秒後なら2日に切り上がる', () => {
    const now = new Date('2026-12-19T15:00:00+09:00');
    const target = '2026-12-20T15:00:01+09:00';
    expect(computeExpirationDays(target, now)).toBe(2);
  });

  it('既に過去の日時ならnullを返す(呼び出し元がエラーとして扱う)', () => {
    const now = new Date('2026-12-19T15:00:00+09:00');
    expect(computeExpirationDays('2026-12-19T14:59:59+09:00', now)).toBeNull();
  });

  it('現在時刻と全く同じならnullを返す(過去扱い)', () => {
    const now = new Date('2026-12-19T15:00:00+09:00');
    expect(computeExpirationDays('2026-12-19T15:00:00+09:00', now)).toBeNull();
  });

  it('3650日を超える場合は3650にクランプする', () => {
    const now = new Date('2026-01-01T00:00:00+09:00');
    const farFuture = '2100-01-01T00:00:00+09:00';
    expect(computeExpirationDays(farFuture, now)).toBe(3650);
  });
});

describe('expectsProPlan(Q1-B)', () => {
  it('デフォルトでONになっている', () => {
    expect(createEventSettings().expectsProPlan).toBe(true);
  });
});

describe('withEventSettingsDefaults: 共有用テキストの互換性維持', () => {
  it('古いバージョン(expectsProPlan等が無い)のオブジェクトにデフォルト値を補う', () => {
    const old = { ceremonyStart: '13:30', receptionStart: '14:30', weddingDate: '12/19' };
    const merged = withEventSettingsDefaults(old);
    expect(merged.expectsProPlan).toBe(true);
    expect(merged.ceremonyStart).toBe('13:30');
  });

  it('undefinedを渡してもデフォルト値を返す', () => {
    expect(withEventSettingsDefaults(undefined)).toEqual(createEventSettings());
  });

  it('新しいバージョンの値は上書きされずそのまま使われる', () => {
    const merged = withEventSettingsDefaults({ expectsProPlan: false });
    expect(merged.expectsProPlan).toBe(false);
  });
});

describe('isColorIncompatibleWithFreePlan', () => {
  it('colorが空ならfalse(そもそも自由入力していない)', () => {
    expect(isColorIncompatibleWithFreePlan({ color: '' })).toBe(false);
  });

  it('colorがプリセットのいずれかと一致すればfalse', () => {
    expect(isColorIncompatibleWithFreePlan({ color: COLOR_PRESET_HEX.red })).toBe(false);
    expect(isColorIncompatibleWithFreePlan({ color: COLOR_PRESET_HEX.blue.toUpperCase() })).toBe(false);
  });

  it('colorがプリセットのいずれにも一致しなければtrue', () => {
    expect(isColorIncompatibleWithFreePlan({ color: '#123456' })).toBe(true);
  });
});
