import { describe, it, expect, vi } from 'vitest';
import { createGuestStore } from '../src/domain/guestStore.js';
import { createShareableState, ShareableStateFormatError } from '../src/sharing/shareableState.js';

function makeStore(initial) {
  let saved = initial ?? null;
  return createGuestStore({
    load: () => saved,
    save: vi.fn((state) => {
      saved = state;
    }),
    checkUsage: vi.fn(),
    issueTicket: vi.fn(),
    updateTicket: vi.fn(),
    revokeTicket: vi.fn(),
  });
}

describe('exportState / importState', () => {
  it('exportした内容を別のstoreへimportし、適用前は反映されない(Q12-B)', () => {
    const sourceStore = makeStore();
    sourceStore.setApiKey('ww_live_xxx');
    sourceStore.addGuest();
    const source = createShareableState(sourceStore);
    const exported = sourceStore.getGuests();

    const targetStore = makeStore();
    const target = createShareableState(targetStore);
    const text = source.exportState();

    const { summary, apply } = target.importState(text);

    expect(summary.added).toBe(1);
    expect(summary.apiKeyChanged).toBe(true);
    // apply前はまだ反映されない
    expect(targetStore.getGuests()).toHaveLength(0);

    apply();

    expect(targetStore.getGuests()).toHaveLength(exported.length);
    expect(targetStore.getApiKey()).toBe('ww_live_xxx');
  });

  it('氏名など日本語を含む内容も往復できる', () => {
    const store = makeStore();
    store.setApiKey('key');
    const g = store.addGuest();
    store.updateGuestFields(g.id, { name: '田中太郎', tableId: 'table-1' });
    const shareable = createShareableState(store);

    const text = shareable.exportState();

    const otherStore = makeStore();
    const other = createShareableState(otherStore);
    const { apply } = other.importState(text);
    apply();

    expect(otherStore.getGuests()[0].name).toBe('田中太郎');
    expect(otherStore.getGuests()[0].tableId).toBe('table-1');
  });

  it('変更なしの再importはadded/changed/removedすべて0になる', () => {
    const store = makeStore();
    store.addGuest();
    const shareable = createShareableState(store);
    const text = shareable.exportState();

    const { summary } = shareable.importState(text);

    expect(summary).toEqual({
      added: 0,
      changed: 0,
      removed: 0,
      apiKeyChanged: false,
      eventSettingsChanged: false,
      tablesChanged: false,
    });
  });

  it('CI-47/50: EventSettingsもexport/importに含まれ、差分がeventSettingsChangedに反映される', () => {
    const sourceStore = makeStore();
    sourceStore.updateEventSettings({ ceremonyStart: '13:30', receptionStart: '14:30', weddingDate: '1/1' });
    const shareable = createShareableState(sourceStore);
    const text = shareable.exportState();

    const targetStore = makeStore();
    const target = createShareableState(targetStore);
    const { summary, apply } = target.importState(text);

    expect(summary.eventSettingsChanged).toBe(true);
    apply();

    expect(targetStore.getEventSettings()).toMatchObject({
      ceremonyStart: '13:30',
      receptionStart: '14:30',
      weddingDate: '1/1',
    });
  });

  it('フィールドを変更した場合はchangedとしてカウントされる', () => {
    const store = makeStore();
    const g = store.addGuest();
    const shareable = createShareableState(store);
    const text = shareable.exportState();

    store.updateGuestFields(g.id, { tableId: 'table-2' });
    const { summary } = shareable.importState(text); // 古いエクスポート内容(tableId変更前)をimport

    expect(summary.changed).toBe(1);
  });

  it('相手側にしかいないguestはremovedとしてカウントされる', () => {
    const sourceStore = makeStore();
    const shareable = createShareableState(sourceStore);
    const text = shareable.exportState(); // guestゼロ件の状態

    const targetStore = makeStore();
    targetStore.addGuest();
    const target = createShareableState(targetStore);

    const { summary } = target.importState(text);
    expect(summary.removed).toBe(1);
  });
});

describe('不正な入力の扱い', () => {
  it('base64として解釈できない文字列はShareableStateFormatError', () => {
    const store = makeStore();
    const shareable = createShareableState(store);
    expect(() => shareable.importState('not-valid-base64-json!!! ***')).toThrow(
      ShareableStateFormatError
    );
  });

  it('schemaVersionが異なる場合はShareableStateFormatError', () => {
    const store = makeStore();
    const shareable = createShareableState(store);
    const badPayload = Buffer.from(
      JSON.stringify({ schemaVersion: 999, apiKey: '', guests: [] }),
      'utf-8'
    ).toString('base64');

    expect(() => shareable.importState(badPayload)).toThrow(ShareableStateFormatError);
  });
});
