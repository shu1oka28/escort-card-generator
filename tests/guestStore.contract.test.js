import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createGuestStore,
  InsufficientQuotaError,
  IncompleteEventSettingsError,
  ExpiredEventSettingsError,
  IncompatibleColorForFreePlanError,
  FreePlanImageDataLossError,
} from '../src/domain/guestStore.js';
import { GuestStateError } from '../src/domain/guest.js';

const COMPLETE_EVENT_SETTINGS = {
  ceremonyStart: '13:30',
  receptionStart: '14:30',
  weddingDate: '12/19',
};

function makeFakeRepo() {
  let saved = null;
  return {
    load: () => saved,
    save: vi.fn((state) => {
      saved = state;
    }),
  };
}

function makeStore({ remaining = 1000, plan = 'free', issueImpl, updateImpl, revokeImpl, now } = {}) {
  const repo = makeFakeRepo();
  const checkUsage = vi.fn(async () => ({ count: 0, limit: 1000, remaining, resetDate: '', plan }));
  const issueTicket =
    issueImpl ?? vi.fn(async () => ({ serialNumber: 'SN-1', ticketUrl: 'https://example.test/1' }));
  const updateTicket = updateImpl ?? vi.fn(async () => {});
  const revokeTicket = revokeImpl ?? vi.fn(async () => {});

  const store = createGuestStore({
    load: repo.load,
    save: repo.save,
    checkUsage,
    issueTicket,
    updateTicket,
    revokeTicket,
    ...(now ? { now } : {}),
  });
  store.updateEventSettings(COMPLETE_EVENT_SETTINGS);
  return { store, repo, checkUsage, issueTicket, updateTicket, revokeTicket };
}

describe('issueBatch', () => {
  it('CI-34: EventSettingsが未完成なら何も発行せずエラーになる', async () => {
    const repo = makeFakeRepo();
    const checkUsage = vi.fn(async () => ({ count: 0, limit: 1000, remaining: 10, resetDate: '', plan: 'free' }));
    const issueTicket = vi.fn(async () => ({ serialNumber: 'SN-1', ticketUrl: 'https://example.test/1' }));
    const store = createGuestStore({
      load: repo.load,
      save: repo.save,
      checkUsage,
      issueTicket,
      updateTicket: vi.fn(),
      revokeTicket: vi.fn(),
    });
    // EventSettingsを設定しない(デフォルトは空)
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(IncompleteEventSettingsError);
    expect(issueTicket).not.toHaveBeenCalled();
    expect(checkUsage).not.toHaveBeenCalled();
  });

  it('CI-3: 残り枠が対象件数に満たなければ何も発行せずエラーになる', async () => {
    const { store, issueTicket } = makeStore({ remaining: 1 });
    store.addGuest();
    const g2 = store.addGuest();
    store.setChecked(g2.id, true);
    const g1 = store.getGuests()[0];
    store.setChecked(g1.id, true);

    await expect(store.issueBatch([g1.id, g2.id])).rejects.toBeInstanceOf(InsufficientQuotaError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('TO-B/CI-9/CI-10: 途中で失敗したら成功済みはIssuedのまま残り、失敗以降はDraftのまま中断する', async () => {
    let call = 0;
    const issueImpl = vi.fn(async () => {
      call += 1;
      if (call === 2) throw new Error('network down');
      return { serialNumber: `SN-${call}`, ticketUrl: `https://example.test/${call}` };
    });
    const { store } = makeStore({ remaining: 10, issueImpl });

    const g1 = store.addGuest();
    const g2 = store.addGuest();
    const g3 = store.addGuest();
    [g1, g2, g3].forEach((g) => store.setChecked(g.id, true));

    const result = await store.issueBatch([g1.id, g2.id, g3.id]);

    expect(result.succeeded).toEqual([g1.id]);
    expect(result.failed.id).toBe(g2.id);
    expect(store.getGuest(g1.id).state).toBe('issued');
    expect(store.getGuest(g2.id).state).toBe('draft');
    expect(store.getGuest(g3.id).state).toBe('draft');
  });

  it('再実行時は成功済み(Issued)をスキップし、残りだけ処理対象にする(続きから再開)', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10 });
    const g1 = store.addGuest();
    const g2 = store.addGuest();
    store.setChecked(g1.id, true);
    store.setChecked(g2.id, true);

    await store.issueBatch([g1.id, g2.id]);
    expect(issueTicket).toHaveBeenCalledTimes(2);

    issueTicket.mockClear();
    const result = await store.issueBatch([g1.id, g2.id]);
    expect(issueTicket).not.toHaveBeenCalled();
    expect(result.succeeded).toEqual([]);
  });

  it('チェックされていないguestは対象にならない', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10 });
    store.addGuest();

    const result = await store.issueBatch([store.getGuests()[0].id]);
    expect(result.succeeded).toEqual([]);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('CI-59: expirationAt設定済みなら計算したexpirationDaysをadapterへ渡す', async () => {
    const now = () => new Date('2026-12-19T15:00:00+09:00');
    const { store, issueTicket } = makeStore({ remaining: 10, now });
    store.updateEventSettings({ expirationAt: '2026-12-20T10:00:00+09:00' });
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await store.issueBatch([g.id]);

    const [, , , options] = issueTicket.mock.calls[0];
    expect(options.expirationDays).toBe(1);
  });

  it('CI-56/57: expirationAtが既に過去なら、そのguestで失敗しAPI呼び出しは行われない', async () => {
    const now = () => new Date('2026-12-19T15:00:00+09:00');
    const { store, issueTicket } = makeStore({ remaining: 10, now });
    store.updateEventSettings({ expirationAt: '2026-12-19T10:00:00+09:00' }); // 過去
    const g = store.addGuest();
    store.setChecked(g.id, true);

    const result = await store.issueBatch([g.id]);

    expect(result.failed.id).toBe(g.id);
    expect(result.failed.error).toBeInstanceOf(ExpiredEventSettingsError);
    expect(issueTicket).not.toHaveBeenCalled();
    expect(store.getGuest(g.id).state).toBe('draft');
  });

  it('expirationAt未設定ならexpirationDaysはnullのまま渡す(無期限)', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10 });
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await store.issueBatch([g.id]);

    const [, , , options] = issueTicket.mock.calls[0];
    expect(options.expirationDays).toBeNull();
  });

  it('Free相当で色がプリセット外なら、確認なしで常にブロックされる', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    store.updateEventSettings({ color: '#123456' });
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(IncompatibleColorForFreePlanError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('Free相当でも色がプリセットと一致していればブロックされない', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    store.updateEventSettings({ color: '#b91c1c' }); // red相当
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await store.issueBatch([g.id]);
    expect(issueTicket).toHaveBeenCalledTimes(1);
  });

  it('Free相当でテーブルに写真(strip image)があるとFreePlanImageDataLossErrorになり、API呼び出しは行われない', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    const t = store.addTable();
    store.updateTableFields(t.id, { stripImageDataUri: 'data:image/png;base64,AAA' });
    const g = store.addGuest();
    store.updateGuestFields(g.id, { tableId: t.id });
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(FreePlanImageDataLossError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('acknowledged:trueを付けて再実行すれば、写真ありでも発行される(Q3-A)', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    const t = store.addTable();
    store.updateTableFields(t.id, { stripImageDataUri: 'data:image/png;base64,AAA' });
    const g = store.addGuest();
    store.updateGuestFields(g.id, { tableId: t.id });
    store.setChecked(g.id, true);

    const result = await store.issueBatch([g.id], { acknowledged: true });
    expect(result.succeeded).toEqual([g.id]);
    expect(issueTicket).toHaveBeenCalledTimes(1);
  });

  it('Free相当でtable.colorがあるとFreePlanImageDataLossErrorになる(CI-65)', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    const t = store.addTable();
    store.updateTableFields(t.id, { color: '#15803d' });
    const g = store.addGuest();
    store.updateGuestFields(g.id, { tableId: t.id });
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(FreePlanImageDataLossError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('Free相当でguest.lockScreenStart/EndがあるとFreePlanImageDataLossErrorになる(CI-62)', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    const g = store.addGuest();
    store.updateGuestFields(g.id, { lockScreenStart: '2026-12-19T11:00:00+09:00' });
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(FreePlanImageDataLossError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('Free相当でロゴ/アイコンが設定されている場合もFreePlanImageDataLossErrorになる', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'free' });
    store.updateEventSettings({ logoImageDataUri: 'data:image/png;base64,LOGO' });
    const g = store.addGuest();
    store.setChecked(g.id, true);

    await expect(store.issueBatch([g.id])).rejects.toBeInstanceOf(FreePlanImageDataLossError);
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('Pro相当なら色・写真の制約チェックは行われない', async () => {
    const { store, issueTicket } = makeStore({ remaining: 10, plan: 'pro' });
    store.updateEventSettings({ color: '#123456', logoImageDataUri: 'data:image/png;base64,LOGO' });
    const t = store.addTable();
    store.updateTableFields(t.id, { stripImageDataUri: 'data:image/png;base64,AAA' });
    const g = store.addGuest();
    store.updateGuestFields(g.id, { tableId: t.id });
    store.setChecked(g.id, true);

    const result = await store.issueBatch([g.id]);
    expect(result.succeeded).toEqual([g.id]);
    expect(issueTicket).toHaveBeenCalledTimes(1);
  });
});

describe('updateTicket', () => {
  it('CI-12/13: Draft状態のguestは更新できない', async () => {
    const { store } = makeStore();
    const g = store.addGuest();
    await expect(store.updateTicket(g.id, { tableId: 'table-1' })).rejects.toBeInstanceOf(
      GuestStateError
    );
  });

  it('CI-16: PUT失敗時、ローカルのフィールドは更新前のまま保持される', async () => {
    const updateImpl = vi.fn(async () => {
      throw new Error('put failed');
    });
    const { store } = makeStore({ updateImpl });
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);

    await expect(store.updateTicket(g.id, { tableId: 'table-1' })).rejects.toThrow('put failed');
    expect(store.getGuest(g.id).tableId).not.toBe('table-1');
  });

  it('成功時はローカルのフィールドが更新される', async () => {
    const { store } = makeStore();
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);

    const updated = await store.updateTicket(g.id, { tableId: 'table-1' });
    expect(updated.tableId).toBe('table-1');
    expect(store.getGuest(g.id).tableId).toBe('table-1');
  });

  it('CI-56: expirationAtが更新時点で既に過去ならErrorになり、フィールドも更新されない', async () => {
    const now = { value: new Date('2026-12-19T15:00:00+09:00') };
    const { store } = makeStore({ now: () => now.value });
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);

    // issueBatchの後で有効期限を設定し、かつ現在時刻を有効期限の後に進める
    store.updateEventSettings({ expirationAt: '2026-12-19T16:00:00+09:00' });
    now.value = new Date('2026-12-19T17:00:00+09:00');

    await expect(store.updateTicket(g.id, { tableId: 'table-1' })).rejects.toBeInstanceOf(
      ExpiredEventSettingsError
    );
    expect(store.getGuest(g.id).tableId).not.toBe('table-1');
  });

  it('Free相当でテーブルに写真ありならFreePlanImageDataLossErrorになり、acknowledged:trueで再実行すれば更新される', async () => {
    const { store, updateTicket } = makeStore({ plan: 'free' });
    const t = store.addTable();
    store.updateTableFields(t.id, { stripImageDataUri: 'data:image/png;base64,AAA' });
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);

    await expect(store.updateTicket(g.id, { tableId: t.id })).rejects.toBeInstanceOf(
      FreePlanImageDataLossError
    );
    expect(store.getGuest(g.id).tableId).not.toBe(t.id);

    const updated = await store.updateTicket(g.id, { tableId: t.id }, { acknowledged: true });
    expect(updated.tableId).toBe(t.id);
    expect(updateTicket).toHaveBeenCalledTimes(1);
  });
});

describe('revokeTicket', () => {
  it('CI-18: confirmedがtrueでなければAPI呼び出し自体が行われない', async () => {
    const { store, revokeTicket } = makeStore();
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);

    await expect(store.revokeTicket(g.id, false)).rejects.toBeInstanceOf(GuestStateError);
    expect(revokeTicket).not.toHaveBeenCalled();
  });

  it('confirmed=trueならRevokedへ遷移し、serialNumberは保持される', async () => {
    const { store } = makeStore();
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);
    const serialNumber = store.getGuest(g.id).serialNumber;

    const revoked = await store.revokeTicket(g.id, true);
    expect(revoked.state).toBe('revoked');
    expect(revoked.serialNumber).toBe(serialNumber);
  });
});

describe('deleteGuest', () => {
  it('Issuedは削除できない(まず無効化が必要)', async () => {
    const { store } = makeStore();
    const issued = store.addGuest();
    store.setChecked(issued.id, true);
    await store.issueBatch([issued.id]);
    expect(() => store.deleteGuest(issued.id)).toThrow(GuestStateError);
  });

  it('Draftは削除でき、一覧から消える', async () => {
    const { store, issueTicket } = makeStore();
    const draft = store.addGuest();

    store.deleteGuest(draft.id);

    expect(store.getGuests().find((guest) => guest.id === draft.id)).toBeUndefined();
    expect(issueTicket).not.toHaveBeenCalled();
  });

  it('Revokedは削除でき、一覧から消える(API呼び出しは行わない)', async () => {
    const { store, revokeTicket } = makeStore();
    const g = store.addGuest();
    store.setChecked(g.id, true);
    await store.issueBatch([g.id]);
    await store.revokeTicket(g.id, true);
    revokeTicket.mockClear();

    store.deleteGuest(g.id);

    expect(store.getGuests().find((guest) => guest.id === g.id)).toBeUndefined();
    expect(revokeTicket).not.toHaveBeenCalled();
  });
});

describe('getEventSettings/updateEventSettings', () => {
  it('CI-32/33: 常に単一のレコードとしてマージ・永続化される', () => {
    const { store, repo } = makeStore();
    store.updateEventSettings({ ceremonyStart: '13:00' });
    store.updateEventSettings({ receptionStart: '14:00' });

    expect(store.getEventSettings()).toMatchObject({
      ceremonyStart: '13:00',
      receptionStart: '14:00',
    });
    expect(repo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ eventSettings: expect.objectContaining({ ceremonyStart: '13:00' }) })
    );
  });
});

describe('永続化', () => {
  it('操作のたびにrepo.saveが呼ばれる', async () => {
    const { store, repo } = makeStore();
    store.addGuest();
    expect(repo.save).toHaveBeenCalled();
  });

  it('保存済み状態から復元できる', () => {
    const savedState = { apiKey: 'key-1', guests: [{ id: 'g1', state: 'draft', name: '山田' }] };
    const store = createGuestStore({
      load: () => savedState,
      save: vi.fn(),
      checkUsage: vi.fn(),
      issueTicket: vi.fn(),
      updateTicket: vi.fn(),
      revokeTicket: vi.fn(),
    });
    expect(store.getApiKey()).toBe('key-1');
    expect(store.getGuests()).toHaveLength(1);
  });

  it('古いバージョンの保存済み状態(eventSettings自体が無い/新フィールドが無い)でも復元でき、デフォルト値が補われる', () => {
    const oldSavedState = {
      apiKey: 'key-1',
      guests: [],
      eventSettings: { ceremonyStart: '13:30', receptionStart: '14:30', weddingDate: '12/19' },
    };
    const store = createGuestStore({
      load: () => oldSavedState,
      save: vi.fn(),
      checkUsage: vi.fn(),
      issueTicket: vi.fn(),
      updateTicket: vi.fn(),
      revokeTicket: vi.fn(),
    });
    expect(store.getEventSettings().expectsProPlan).toBe(true);
    expect(store.getEventSettings().ceremonyStart).toBe('13:30');
  });
});
