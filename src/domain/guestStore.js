import {
  createGuest as createGuestEntity,
  duplicateGuest as duplicateGuestEntity,
  markIssued,
  markRevoked,
  assertCanIssue,
  assertCanUpdate,
  assertCanRevoke,
  assertCanDelete,
} from './guest.js';
import {
  createEventSettings,
  withEventSettingsDefaults,
  isEventSettingsComplete,
  computeExpirationDays,
  isColorIncompatibleWithFreePlan,
} from './eventSettings.js';
import {
  issueTicket as apiIssueTicket,
  updateTicket as apiUpdateTicket,
  revokeTicket as apiRevokeTicket,
  checkUsage as apiCheckUsage,
  isProPlan,
} from '../adapters/walletWalletAdapter.js';
import { loadState, saveState } from '../persistence/localStorageRepo.js';

export class InsufficientQuotaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InsufficientQuotaError';
  }
}

export class IncompleteEventSettingsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IncompleteEventSettingsError';
  }
}

export class ExpiredEventSettingsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ExpiredEventSettingsError';
  }
}

// 実プランがFreeで、色がプリセット外(自由入力のhex)の場合。確認なしで常にブロックする。
export class IncompatibleColorForFreePlanError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IncompatibleColorForFreePlanError';
  }
}

// 実プランがFreeで、写真(strip/logo/icon)が設定されている場合。UIが確認ダイアログを
// 出し、ユーザーが続行を選べば{ acknowledged: true }で再度呼び出してもらう。
export class FreePlanImageDataLossError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FreePlanImageDataLossError';
  }
}

// Interface A(GuestStore): consumerはこの窓口だけを通じてGuestを操作する。
// LocalStorageのキー構造・WalletWalletの生フィールド名はここから先へ漏らさない。
export function createGuestStore(deps = {}) {
  const adapter = {
    issueTicket: deps.issueTicket ?? apiIssueTicket,
    updateTicket: deps.updateTicket ?? apiUpdateTicket,
    revokeTicket: deps.revokeTicket ?? apiRevokeTicket,
    checkUsage: deps.checkUsage ?? apiCheckUsage,
  };
  const repo = {
    load: deps.load ?? loadState,
    save: deps.save ?? saveState,
  };
  const now = deps.now ?? (() => new Date());

  const initial = repo.load() ?? { apiKey: '', guests: [], eventSettings: createEventSettings() };
  let apiKey = initial.apiKey ?? '';
  let guests = initial.guests ?? [];
  // 古いバージョンのLocalStorage/共有テキストに無いフィールドはデフォルト値で補う。
  let eventSettings = withEventSettingsDefaults(initial.eventSettings);

  function persist() {
    repo.save({ apiKey, guests, eventSettings });
  }

  function getGuests() {
    return guests;
  }

  function getGuest(id) {
    const guest = guests.find((g) => g.id === id);
    if (!guest) throw new Error(`Guest not found: ${id}`);
    return guest;
  }

  function replaceGuest(updated) {
    guests = guests.map((g) => (g.id === updated.id ? updated : g));
    persist();
  }

  function setApiKey(key) {
    apiKey = key;
    persist();
  }

  function getApiKey() {
    return apiKey;
  }

  // CI-32/33: EventSettingsは常に単一のレコード。GuestStoreと同じ永続化リソースを
  // 共有するため、書き手をGuestStore1つに保つ(別モジュールを作らない、Interface separation参照)。
  function getEventSettings() {
    return eventSettings;
  }

  function updateEventSettings(fields) {
    eventSettings = { ...eventSettings, ...fields };
    persist();
    return eventSettings;
  }

  // ShareableState(Interface C)専用: GuestStoreの内部表現をそのまま公開しない
  // 変換層を挟むための生アクセス。domain状態ガードは適用しない(一括置換のため)。
  function exportRawState() {
    return { apiKey, guests, eventSettings };
  }

  function replaceAllState(newState) {
    apiKey = newState.apiKey ?? '';
    guests = newState.guests ?? [];
    // 古いバージョンの共有テキストに無いフィールドはデフォルト値で補う(schemaVersionは維持)。
    eventSettings = withEventSettingsDefaults(newState.eventSettings);
    persist();
  }

  function addGuest() {
    const guest = createGuestEntity();
    guests = [...guests, guest];
    persist();
    return guest;
  }

  function duplicateGuest(id) {
    const copy = duplicateGuestEntity(getGuest(id));
    guests = [...guests, copy];
    persist();
    return copy;
  }

  // Draft段階の自由編集、チェックボックスのON/OFF等、状態遷移を伴わない更新
  function updateGuestFields(id, fields) {
    const updated = { ...getGuest(id), ...fields };
    replaceGuest(updated);
    return updated;
  }

  function setChecked(id, checked) {
    return updateGuestFields(id, { checked });
  }

  // Draft/Revokedのみ削除可能。Issuedは直接削除できない(まず無効化が必要)。
  // WalletWallet側は既にDraftなら未発行・Revokedなら失効済みのため、API呼び出しは行わない
  // (純粋にローカルの記録整理)。
  function deleteGuest(id) {
    const guest = getGuest(id);
    assertCanDelete(guest);
    guests = guests.filter((g) => g.id !== id);
    persist();
  }

  async function checkUsage() {
    const usage = await adapter.checkUsage(apiKey);
    return { ...usage, isPro: isProPlan(usage.plan) };
  }

  // 実プランがFreeの時、Proのつもりで用意したデータとの食い違いを確認する。
  // 色の不一致は常にブロック(上書きされて意図しない色になる事故を防ぐ)。
  // 写真は確認ダイアログでの続行を許す(UIがacknowledgedを立てて再呼び出しする)。
  function checkFreePlanCompatibility(
    isPro,
    { hasStripImage, hasColorOverride, hasLockScreenDates, acknowledged }
  ) {
    if (isPro) return;

    if (isColorIncompatibleWithFreePlan(eventSettings)) {
      throw new IncompatibleColorForFreePlanError(
        'WalletWalletのAPIキーがFreeプランです。指定した色(プリセット以外)は反映されません。イベント設定の色をプリセットから選び直すか、APIキーを見直してください。'
      );
    }

    // guestごとの色指定(colorOverride)・Lock-Screen Dates(lockScreenStart/End)も
    // strip/logo/icon画像と同様Pro限定のため、写真と合わせて確認ダイアログでの
    // 続行を許す(acknowledged)扱いにする。
    const hasProOnlyImages =
      hasStripImage ||
      hasColorOverride ||
      hasLockScreenDates ||
      Boolean(eventSettings.logoImageDataUri) ||
      Boolean(eventSettings.iconImageDataUri);
    if (hasProOnlyImages && !acknowledged) {
      throw new FreePlanImageDataLossError(
        'WalletWalletのAPIキーがFreeプランです。画像・個別の色指定・Lock-Screen Datesが反映されません。'
      );
    }
  }

  // CI-56/57: expirationAt未設定ならnull(無期限)。設定済みで既に過去ならエラー。
  // バッチ処理中に現在時刻が有効期限を追い越しうるため、呼び出しのたびに計算し直す。
  function resolveExpirationDays() {
    if (!eventSettings.expirationAt) return null;
    const days = computeExpirationDays(eventSettings.expirationAt, now());
    if (days === null) {
      throw new ExpiredEventSettingsError(
        `有効期限(${eventSettings.expirationAt})が既に過去の日時になっています。イベント設定を見直してください。`
      );
    }
    return days;
  }

  // CI-3/CI-9/CI-10/CI-11a/CI-11b: 事前残高チェック→逐次発行→失敗(タイムアウト含む)時は中断。
  // CI-34: EventSettingsの必須項目が空ならAPI呼び出し前にエラーにする。
  // 成功済みguestはIssuedのまま残り、失敗したguest以降はDraftのまま次回issueBatchで再開できる。
  async function issueBatch(ids, { acknowledged = false } = {}) {
    const targets = ids.map(getGuest).filter((g) => g.state === 'draft' && g.checked);
    if (targets.length === 0) {
      return { succeeded: [], failed: null };
    }

    if (!isEventSettingsComplete(eventSettings)) {
      throw new IncompleteEventSettingsError(
        '挙式開始・披露宴開始・結婚式の日付が未入力です。イベント設定を先に完了してください。'
      );
    }

    const usage = await adapter.checkUsage(apiKey);
    if (usage.remaining < targets.length) {
      throw new InsufficientQuotaError(
        `残り枠(${usage.remaining}件)が発行対象(${targets.length}件)に足りません`
      );
    }
    const isPro = isProPlan(usage.plan);
    checkFreePlanCompatibility(isPro, {
      hasStripImage: targets.some((g) => g.stripImageDataUri),
      hasColorOverride: targets.some((g) => g.colorOverride),
      hasLockScreenDates: targets.some((g) => g.lockScreenStart || g.lockScreenEnd),
      acknowledged,
    });

    const succeeded = [];
    for (const guest of targets) {
      try {
        assertCanIssue(guest);
        const expirationDays = resolveExpirationDays();
        const result = await adapter.issueTicket(guest, eventSettings, { apiKey, isPro, expirationDays });
        replaceGuest(markIssued(guest, result));
        succeeded.push(guest.id);
      } catch (error) {
        return { succeeded, failed: { id: guest.id, error } };
      }
    }
    return { succeeded, failed: null };
  }

  // CI-12/13/14/15/16: Issued状態のguestのみ対象。PUT成功後にのみローカルへ確定する。
  async function updateTicket(id, fields = {}, { acknowledged = false } = {}) {
    const guest = getGuest(id);
    assertCanUpdate(guest);
    const candidate = { ...guest, ...fields };

    const usage = await adapter.checkUsage(apiKey);
    const isPro = isProPlan(usage.plan);
    checkFreePlanCompatibility(isPro, {
      hasStripImage: Boolean(candidate.stripImageDataUri),
      hasColorOverride: Boolean(candidate.colorOverride),
      hasLockScreenDates: Boolean(candidate.lockScreenStart || candidate.lockScreenEnd),
      acknowledged,
    });
    const expirationDays = resolveExpirationDays();
    await adapter.updateTicket(candidate, eventSettings, { apiKey, isPro, expirationDays });

    replaceGuest(candidate);
    return candidate;
  }

  // CI-17/18/19/20/21: 明示的なconfirmedなしにAPI呼び出しへ進まない。
  async function revokeTicket(id, confirmed) {
    const guest = getGuest(id);
    assertCanRevoke(guest, confirmed);

    await adapter.revokeTicket(guest, { apiKey });

    const updated = markRevoked(guest, confirmed);
    replaceGuest(updated);
    return updated;
  }

  return {
    getGuests,
    getGuest,
    addGuest,
    duplicateGuest,
    updateGuestFields,
    setChecked,
    deleteGuest,
    setApiKey,
    getApiKey,
    getEventSettings,
    updateEventSettings,
    exportRawState,
    replaceAllState,
    checkUsage,
    issueBatch,
    updateTicket,
    revokeTicket,
  };
}
