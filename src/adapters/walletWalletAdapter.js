// WalletWallet APIのベースURL。docs(https://www.walletwallet.dev/docs/)には
// エンドポイントパスのみ記載されておりホスト名は未確認(Phase 2の実機確認obligation)。
const API_BASE_URL = 'https://api.walletwallet.dev';
const REQUEST_TIMEOUT_MS = 15000;

export class WalletWalletTimeoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WalletWalletTimeoutError';
  }
}

export class WalletWalletApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'WalletWalletApiError';
    this.status = status;
  }
}

// CI-11b: 自動リトライはしない。タイムアウトも1回の失敗として扱う。
async function callApi(path, { method = 'GET', apiKey, body, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new WalletWalletTimeoutError(`WalletWallet API呼び出しがタイムアウトしました: ${method} ${path}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new WalletWalletApiError(`WalletWallet APIエラー(${response.status}): ${text}`, response.status);
  }
  return response.json();
}

export function isProPlan(plan) {
  return plan === 'pro' || plan === 'business' || plan === 'byok' || plan === 'trial';
}

// CI-35: logoText/organizationNameはEventSettings.weddingDateのみから自動生成する(イニシャルなし)。
function deriveLogoText(eventSettings) {
  return `${eventSettings.weddingDate} Escort Card`;
}

function deriveOrganizationName(eventSettings) {
  return `${eventSettings.weddingDate} Wedding Party`;
}

// CI-62: Lock-Screen Dates(relevantDates、Pro限定)。両方空欄なら設定しない、片方のみ
// 入力なら単一の{date}として設定、両方入力なら{startDate, endDate}の期間として設定する。
function buildRelevantDates(guest) {
  const { lockScreenStart, lockScreenEnd } = guest;
  if (!lockScreenStart && !lockScreenEnd) return null;
  if (lockScreenStart && lockScreenEnd) {
    return [{ startDate: lockScreenStart, endDate: lockScreenEnd }];
  }
  return [{ date: lockScreenStart || lockScreenEnd }];
}

// CI-40/CI-27: 氏名相当のフィールドは一切含めない(このoperationのみがこの保証を持つ唯一の場所)。
// CI-36: Free相当はcolorPresetのみ、Pro相当はcolorのみを送る。
// CI-37: primaryFieldsは使わない。
// CI-38: secondaryFieldsは[集合時刻, 挙式開始, 披露宴開始, テーブル]の4項目・この順序。
// CI-39: backFieldsはguest.backFieldEntriesをそのまま変換したもの(changeMessageは付与しない)。
// CI-41/CI-42: logoURL/iconURL/stripURLはFree相当では一切含めない。
// CI-59/60: expirationDaysが渡されればpayloadに含め、なければ(無期限)含めない。
// CI-62: relevantDates(Lock-Screen Dates)もFree相当では一切含めない。
// CI-65: テーブル名・色・写真はguestではなくtable(呼び出し元=GuestStoreがguest.tableIdから
// 解決して渡す)から取る。tableが未割当(null)ならそれぞれ空/eventSettings既定値扱い。
// このoperationは時刻を読まない(GuestStoreが計算済みの値を渡す、Interface separation参照)。
export function buildPassPayload(guest, eventSettings, table, { isPro, expirationDays } = {}) {
  const payload = {
    logoText: deriveLogoText(eventSettings),
    organizationName: deriveOrganizationName(eventSettings),
    secondaryFields: [
      { label: '集合時刻', value: guest.meetingTime || '' },
      { label: '挙式開始', value: eventSettings.ceremonyStart || '' },
      { label: '披露宴開始', value: eventSettings.receptionStart || '' },
      { label: 'テーブル', value: table?.name || '' },
    ],
    backFields: guest.backFieldEntries.map((entry) => ({ label: entry.label, value: entry.value })),
  };

  if (isPro) {
    // table.colorが入力されていればイベント全体の色より優先する(テーブルごとの色分け用)。
    const effectiveColor = table?.color || eventSettings.color;
    if (effectiveColor) {
      payload.color = effectiveColor;
    } else {
      payload.colorPreset = eventSettings.colorPreset;
    }
    if (table?.stripImageDataUri) {
      payload.stripURL = table.stripImageDataUri;
    }
    if (eventSettings.logoImageDataUri) {
      payload.logoURL = eventSettings.logoImageDataUri;
    }
    if (eventSettings.iconImageDataUri) {
      payload.iconURL = eventSettings.iconImageDataUri;
    }
    const relevantDates = buildRelevantDates(guest);
    if (relevantDates) {
      payload.relevantDates = relevantDates;
    }
  } else {
    payload.colorPreset = eventSettings.colorPreset;
  }

  if (expirationDays != null) {
    payload.expirationDays = expirationDays;
  }

  return payload;
}

export async function checkUsage(apiKey) {
  return callApi('/api/auth/usage', { apiKey });
}

// CI-1〜CI-11: 発行。呼び出し元(GuestStore)がDraft状態であることを保証済みの前提(状態ガードはdomain層の責務)。
export async function issueTicket(guest, eventSettings, table, { apiKey, isPro, expirationDays }) {
  const payload = buildPassPayload(guest, eventSettings, table, { isPro, expirationDays });
  const result = await callApi('/api/passes', { method: 'POST', apiKey, body: payload });
  return { serialNumber: result.serialNumber, ticketUrl: result.shareUrl };
}

// CI-12〜CI-16: 更新。serialNumberは呼び出し元がIssued状態から取得する。
export async function updateTicket(guest, eventSettings, table, { apiKey, isPro, expirationDays }) {
  const payload = buildPassPayload(guest, eventSettings, table, { isPro, expirationDays });
  await callApi(`/api/passes/${guest.serialNumber}`, { method: 'PUT', apiKey, body: payload });
}

// CI-17〜CI-22: 無効化。confirmedの検証は呼び出し元(domain層のassertCanRevoke)が担う。
export async function revokeTicket(guest, { apiKey }) {
  await callApi(`/api/passes/${guest.serialNumber}`, { method: 'DELETE', apiKey });
}
