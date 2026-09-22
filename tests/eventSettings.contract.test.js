import { describe, it, expect } from 'vitest';
import {
  createEventSettings,
  isEventSettingsComplete,
  deriveLogoText,
  deriveOrganizationName,
  COLOR_PRESETS,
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
