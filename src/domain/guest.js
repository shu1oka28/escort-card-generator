export const GuestState = Object.freeze({
  DRAFT: 'draft',
  ISSUED: 'issued',
  REVOKED: 'revoked',
});

export class GuestStateError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GuestStateError';
  }
}

let idCounter = 0;
function nextId() {
  idCounter += 1;
  return `guest-${Date.now()}-${idCounter}`;
}

export function createGuest() {
  return {
    id: nextId(),
    state: GuestState.DRAFT,
    checked: false,
    name: '',
    seat: '',
    // 集合時刻(ホテル到着時刻)。集合場所は常にホテルフロントで固定のため専用フィールドは持たない。
    meetingTime: '',
    // backFields相当の自由入力リスト({label, value})。着付け予約・メッセージ等、
    // 何を載せるかは新郎新婦が自由に決める(Q2-C/Q4-A/Q6-A)。
    backFieldEntries: [],
    stripImageDataUri: null,
    // このguestだけの背景色(16進)。未入力ならeventSettings.color/colorPresetを使う
    // (テーブルごとに色を変えたい場合、同じテーブルの各guestへ同じ値を入力する)。
    colorOverride: '',
    // Lock-Screen Dates(Pro限定、WalletWalletのrelevantDates)。ISO8601(+09:00固定)の
    // 文字列、またはどちらも未入力なら''。両方空欄なら設定しない、片方のみ入力なら
    // そちらを単一の日時として設定、両方入力ならStarts〜Endsの期間として設定する
    // (呼び出し元=adapterの責務、ここでは保持するだけ)。
    lockScreenStart: '',
    lockScreenEnd: '',
    serialNumber: null,
    ticketUrl: null,
  };
}

// CI-1: Draft状態のみ発行可能
export function canIssue(guest) {
  return guest.state === GuestState.DRAFT;
}

// CI-12/CI-13: Issued状態のみ更新可能(Revokedからの更新は禁止)
export function canUpdate(guest) {
  return guest.state === GuestState.ISSUED;
}

// CI-17/CI-18: Issued状態かつ明示的な確認を経た場合のみ無効化可能
export function canRevoke(guest, confirmed) {
  return guest.state === GuestState.ISSUED && confirmed === true;
}

// Draft/Revokedはローカル記録を削除可能。Issuedは直接削除できず、まず無効化(revoke)
// してWalletWallet側を失効させてから削除する必要がある(発行中のパスを記録だけ
// 消してしまう=WalletWallet側に孤立したパスを残す事故を防ぐため)。
export function canDelete(guest) {
  return guest.state === GuestState.DRAFT || guest.state === GuestState.REVOKED;
}

export function assertCanIssue(guest) {
  if (!canIssue(guest)) {
    throw new GuestStateError(
      `Guest ${guest.id} は ${guest.state} 状態のため発行できません(Draftのみ発行可)`
    );
  }
}

export function assertCanUpdate(guest) {
  if (!canUpdate(guest)) {
    throw new GuestStateError(
      `Guest ${guest.id} は ${guest.state} 状態のため更新できません(Issuedのみ更新可)`
    );
  }
}

export function assertCanRevoke(guest, confirmed) {
  if (guest.state !== GuestState.ISSUED) {
    throw new GuestStateError(
      `Guest ${guest.id} は ${guest.state} 状態のため無効化できません(Issuedのみ無効化可)`
    );
  }
  if (confirmed !== true) {
    throw new GuestStateError('revokeは明示的な確認(confirmed: true)なしに実行できません');
  }
}

export function assertCanDelete(guest) {
  if (!canDelete(guest)) {
    throw new GuestStateError(
      `Guest ${guest.id} は ${guest.state} 状態のため削除できません(Draft/Revokedのみ削除可)`
    );
  }
}

// CI-5/CI-7: 発行成功時、serialNumberとともにIssuedへ遷移
export function markIssued(guest, { serialNumber, ticketUrl }) {
  assertCanIssue(guest);
  return { ...guest, state: GuestState.ISSUED, serialNumber, ticketUrl };
}

// CI-14/CI-15: 更新成功時、serialNumberは変えずフィールドのみ反映
export function applyUpdatedFields(guest, fields) {
  assertCanUpdate(guest);
  return { ...guest, ...fields };
}

// CI-19: 無効化後もserialNumberは履歴として保持する
export function markRevoked(guest, confirmed) {
  assertCanRevoke(guest, confirmed);
  return { ...guest, state: GuestState.REVOKED, checked: false };
}

// CI-23/24/25: 状態不問で複製可能。発行済み情報は引き継がず、氏名には"(copy) "を付ける
export function duplicateGuest(guest) {
  return {
    ...createGuest(),
    name: guest.name ? `(copy) ${guest.name}` : '(copy)',
    seat: guest.seat,
    meetingTime: guest.meetingTime,
    backFieldEntries: guest.backFieldEntries.map((entry) => ({ ...entry })),
    stripImageDataUri: guest.stripImageDataUri,
    colorOverride: guest.colorOverride,
    lockScreenStart: guest.lockScreenStart,
    lockScreenEnd: guest.lockScreenEnd,
  };
}
