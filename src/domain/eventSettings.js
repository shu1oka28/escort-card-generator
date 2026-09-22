// dev-memoの仕様記載: フリープランで使える背景色はプリセットのみ。
export const COLOR_PRESETS = ['dark', 'blue', 'green', 'red', 'purple', 'orange'];
const DEFAULT_COLOR_PRESET = 'red';

// 各プリセットの実際の色(dev-memo記載)。Pro相当の16進カラー入力で
// スウォッチをクリックして候補を選べるようにするために使う。
export const COLOR_PRESET_HEX = {
  dark: '#18181b',
  blue: '#1e40af',
  green: '#15803d',
  red: '#b91c1c',
  purple: '#7e22ce',
  orange: '#ea580c',
};

// CI-32: EventSettingsは常に単一のレコード。ライフサイクル(状態遷移)は持たない値オブジェクト。
export function createEventSettings() {
  return {
    ceremonyStart: '',
    receptionStart: '',
    weddingDate: '',
    colorPreset: DEFAULT_COLOR_PRESET,
    color: '',
    logoImageDataUri: null,
    iconImageDataUri: null,
  };
}

// CI-34: issueBatch前の事前検証で使う必須項目の充足チェック。
export function isEventSettingsComplete(eventSettings) {
  return Boolean(eventSettings.ceremonyStart && eventSettings.receptionStart && eventSettings.weddingDate);
}

// CI-35: logoText/organizationNameは日付のみから自動生成する(イニシャルは使わない、Q5-C)。
export function deriveLogoText(eventSettings) {
  return `${eventSettings.weddingDate} Escort Card`;
}

export function deriveOrganizationName(eventSettings) {
  return `${eventSettings.weddingDate} Wedding Party`;
}
