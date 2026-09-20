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

// CI-6/CI-27: 氏名相当のフィールドを一切含めない。
// CI-4/CI-28: Free相当(isPro=false)の場合はstripURLを含めない。
export function buildPassPayload(guest, { isPro }) {
  const secondaryFields = [
    { label: '集合時刻', value: guest.meetingTime || '' },
    { label: '集合場所', value: guest.meetingPlace || '' },
  ];

  const backFields = [];
  if (guest.message) {
    backFields.push({ label: 'メッセージ', value: guest.message });
  }
  if (guest.reservation?.requested) {
    backFields.push({
      label: '着付け/ヘアメイクのご予約',
      value: `${guest.meetingTime || ''} ${guest.meetingPlace || ''}`.trim(),
    });
  }

  const payload = {
    primaryFields: [{ label: 'お席', value: guest.seat || '' }],
    secondaryFields,
    backFields,
  };

  if (isPro && guest.stripImageDataUri) {
    payload.stripURL = guest.stripImageDataUri;
  }

  return payload;
}

export async function checkUsage(apiKey) {
  return callApi('/api/auth/usage', { apiKey });
}

// CI-1〜CI-11: 発行。呼び出し元(GuestStore)がDraft状態であることを保証済みの前提(状態ガードはdomain層の責務)。
export async function issueTicket(guest, { apiKey, isPro }) {
  const payload = buildPassPayload(guest, { isPro });
  const result = await callApi('/api/passes', { method: 'POST', apiKey, body: payload });
  return { serialNumber: result.serialNumber, ticketUrl: result.shareUrl };
}

// CI-12〜CI-16: 更新。serialNumberは呼び出し元がIssued状態から取得する。
export async function updateTicket(guest, { apiKey, isPro }) {
  const payload = buildPassPayload(guest, { isPro });
  await callApi(`/api/passes/${guest.serialNumber}`, { method: 'PUT', apiKey, body: payload });
}

// CI-17〜CI-22: 無効化。confirmedの検証は呼び出し元(domain層のassertCanRevoke)が担う。
export async function revokeTicket(guest, { apiKey }) {
  await callApi(`/api/passes/${guest.serialNumber}`, { method: 'DELETE', apiKey });
}
