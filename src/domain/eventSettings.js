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

const MIN_EXPIRATION_DAYS = 1;
const MAX_EXPIRATION_DAYS = 3650;
const DAY_MS = 24 * 60 * 60 * 1000;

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
    // 有効期限日時(ISO8601、+09:00固定)。任意項目、未設定なら無期限(Q1-A)。
    expirationAt: '',
    // 「Proプランを利用する予定」。ONの間はAPIキー・実プランに関係なく
    // Pro相当の入力欄(写真・ロゴ・アイコン・自由な色指定)を編集可能にする。
    // デフォルトON(1ヶ月だけ課金してProを使い切りたいユースケースのため)。
    expectsProPlan: true,
  };
}

// 共有用テキストの互換性維持: 古いバージョンのエクスポートに存在しないフィールドは
// createEventSettingsのデフォルト値で補う(schemaVersionを上げずに済ませる)。
export function withEventSettingsDefaults(eventSettings) {
  return { ...createEventSettings(), ...(eventSettings ?? {}) };
}

// 実プランがFreeの時、colorが6色プリセットのいずれにも一致しない場合はtrue
// (「Proのつもりで」設定した自由な色がFreeでは使えず、意図しない色になる事故を防ぐ)。
export function isColorIncompatibleWithFreePlan(eventSettings) {
  if (!eventSettings.color) return false;
  const normalized = eventSettings.color.trim().toLowerCase();
  return !Object.values(COLOR_PRESET_HEX).some((hex) => hex.toLowerCase() === normalized);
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

// datetime-local入力("2026-12-20T10:00")を、ブラウザのタイムゾーン設定に
// 依存せず常にJST(+09:00)のwall-clock時刻として解釈しISO8601文字列にする(CI-54/55)。
export function toJstIsoString(datetimeLocalValue) {
  if (!datetimeLocalValue) return '';
  return `${datetimeLocalValue}:00+09:00`;
}

// CI-51/52/53: 設定済みのexpirationAtとnowから、WalletWalletのexpirationDays
// (1〜3650の整数、切り上げ)を計算する純粋関数。「未設定(無期限)」の判定は
// 呼び出し元がexpirationAtの有無で行う(この関数は常にexpirationAtが設定されている
// 前提で呼ばれる)。既に過去の日時ならnullを返す(呼び出し元がエラーとして扱う)。
// 例外は投げない。
export function computeExpirationDays(expirationAt, now) {
  const target = new Date(expirationAt).getTime();
  const nowMs = now.getTime();
  if (target <= nowMs) return null;
  const days = Math.ceil((target - nowMs) / DAY_MS);
  return Math.min(Math.max(days, MIN_EXPIRATION_DAYS), MAX_EXPIRATION_DAYS);
}
