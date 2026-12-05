import { describe, it, expect } from 'vitest';
import {
  GuestState,
  GuestStateError,
  createGuest,
  markIssued,
  markRevoked,
  applyUpdatedFields,
  duplicateGuest,
  assertCanIssue,
  assertCanUpdate,
  assertCanRevoke,
  assertCanDelete,
} from '../src/domain/guest.js';

function issuedGuest() {
  return markIssued(createGuest(), { serialNumber: 'SN-1', ticketUrl: 'https://example.test/t/1' });
}

function revokedGuest() {
  return markRevoked(issuedGuest(), true);
}

// TO-A: Revoked状態からのissue/updateは必ずエラーになる(CI-20)
describe('CI-20: Revokedからの禁止遷移', () => {
  it('Revoked状態のguestはissueできない', () => {
    expect(() => assertCanIssue(revokedGuest())).toThrow(GuestStateError);
  });

  it('Revoked状態のguestはupdateできない', () => {
    expect(() => assertCanUpdate(revokedGuest())).toThrow(GuestStateError);
  });
});

// TO-D: 確認(confirmed)を経ないrevokeは実行できない(CI-18)
describe('CI-18: revoke確認導線の強制', () => {
  it('confirmedがtrueでなければrevokeできない', () => {
    expect(() => assertCanRevoke(issuedGuest(), false)).toThrow(GuestStateError);
    expect(() => assertCanRevoke(issuedGuest(), undefined)).toThrow(GuestStateError);
  });

  it('confirmed=trueかつIssued状態ならrevokeできる', () => {
    const revoked = markRevoked(issuedGuest(), true);
    expect(revoked.state).toBe(GuestState.REVOKED);
  });
});

describe('CI-1/CI-12: 状態ガードの基本系', () => {
  it('Draftのみ発行できる', () => {
    expect(() => assertCanIssue(createGuest())).not.toThrow();
    expect(() => assertCanIssue(issuedGuest())).toThrow(GuestStateError);
  });

  it('Issuedのみ更新できる', () => {
    expect(() => assertCanUpdate(createGuest())).toThrow(GuestStateError);
    expect(() => assertCanUpdate(issuedGuest())).not.toThrow();
  });
});

describe('CI-7: Issued状態はserialNumberを必ず持つ', () => {
  it('発行後はserialNumberとticketUrlが設定される', () => {
    const guest = issuedGuest();
    expect(guest.serialNumber).toBe('SN-1');
    expect(guest.ticketUrl).toBe('https://example.test/t/1');
  });
});

describe('CI-15: 更新はserialNumberを変更しない', () => {
  it('applyUpdatedFieldsはserialNumberを保持する', () => {
    const guest = issuedGuest();
    const updated = applyUpdatedFields(guest, { tableId: 'table-1' });
    expect(updated.serialNumber).toBe(guest.serialNumber);
    expect(updated.tableId).toBe('table-1');
  });
});

describe('CI-19: 無効化後もserialNumberは履歴として保持される', () => {
  it('revoke後、serialNumberは残る', () => {
    const guest = revokedGuest();
    expect(guest.state).toBe(GuestState.REVOKED);
    expect(guest.serialNumber).toBe('SN-1');
  });
});

describe('CI-23/24/25: 複製の意味', () => {
  it('状態不問で複製でき、新規guestはDraftで発行情報を引き継がない', () => {
    const copy = duplicateGuest(revokedGuest());
    expect(copy.state).toBe(GuestState.DRAFT);
    expect(copy.serialNumber).toBeNull();
    expect(copy.ticketUrl).toBeNull();
  });

  it('氏名には"(copy) "が付き、他フィールドは引き継がれる', () => {
    const original = createGuest();
    original.name = '田中太郎';
    original.tableId = 'table-1';
    original.backFieldEntries = [{ label: '着付け', value: '10:00 @ サロン' }];
    const copy = duplicateGuest(original);
    expect(copy.name).toBe('(copy) 田中太郎');
    expect(copy.tableId).toBe('table-1');
    expect(copy.id).not.toBe(original.id);
    expect(copy.backFieldEntries).toEqual(original.backFieldEntries);
    expect(copy.backFieldEntries).not.toBe(original.backFieldEntries);
  });
});

describe('Draft/Revokedのみ削除可能', () => {
  it('Issuedは削除できない(まず無効化が必要)', () => {
    expect(() => assertCanDelete(issuedGuest())).toThrow(GuestStateError);
  });

  it('Draftは削除できる', () => {
    expect(() => assertCanDelete(createGuest())).not.toThrow();
  });

  it('Revokedは削除できる', () => {
    expect(() => assertCanDelete(revokedGuest())).not.toThrow();
  });
});
