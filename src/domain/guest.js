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
    message: '',
    // 着付け/ヘアメイク予約の有無。予約がある場合の集合時刻・場所は
    // meetingTime/meetingPlace(この招待客にとって最初の集合)をそのまま使う。
    reservation: { requested: false },
    meetingTime: '',
    meetingPlace: '',
    stripImageDataUri: null,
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
    message: guest.message,
    reservation: { ...guest.reservation },
    meetingTime: guest.meetingTime,
    meetingPlace: guest.meetingPlace,
    stripImageDataUri: guest.stripImageDataUri,
  };
}
