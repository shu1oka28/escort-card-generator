import {
  createGuestStore,
  InsufficientQuotaError,
  IncompleteEventSettingsError,
} from '../domain/guestStore.js';
import { createShareableState, ShareableStateFormatError } from '../sharing/shareableState.js';

// GuestStoreは素のJSオブジェクト(状態遷移ガードを持つ)。
// このファイルはSvelte 5のrunesでそれをラップし、UIから使えるリアクティブな窓口にする。
export function createAppState() {
  const store = createGuestStore();
  const shareable = createShareableState(store);

  let guests = $state(store.getGuests());
  let tables = $state(store.getTables());
  let apiKey = $state(store.getApiKey());
  let eventSettings = $state(store.getEventSettings());
  let usage = $state(null); // {count, limit, remaining, resetDate, plan, isPro}
  let usageError = $state('');
  let usageLoading = $state(false);

  function refresh() {
    guests = store.getGuests();
    tables = store.getTables();
    apiKey = store.getApiKey();
    eventSettings = store.getEventSettings();
  }

  function updateEventSettings(fields) {
    const es = store.updateEventSettings(fields);
    refresh();
    return es;
  }

  async function loadUsage() {
    if (!apiKey) {
      usage = null;
      usageError = '';
      return;
    }
    usageLoading = true;
    usageError = '';
    try {
      usage = await store.checkUsage();
    } catch (err) {
      usage = null;
      usageError = err.message ?? String(err);
    } finally {
      usageLoading = false;
    }
  }

  function setApiKey(key) {
    store.setApiKey(key);
    refresh();
  }

  function addGuest() {
    const g = store.addGuest();
    refresh();
    return g;
  }

  function duplicateGuest(id) {
    const g = store.duplicateGuest(id);
    refresh();
    return g;
  }

  function updateGuestFields(id, fields) {
    const g = store.updateGuestFields(id, fields);
    refresh();
    return g;
  }

  function setChecked(id, checked) {
    const g = store.setChecked(id, checked);
    refresh();
    return g;
  }

  function deleteGuest(id) {
    store.deleteGuest(id);
    refresh();
  }

  function addTable() {
    const t = store.addTable();
    refresh();
    return t;
  }

  function duplicateTable(id) {
    const t = store.duplicateTable(id);
    refresh();
    return t;
  }

  function updateTableFields(id, fields) {
    const t = store.updateTableFields(id, fields);
    refresh();
    return t;
  }

  function deleteTable(id) {
    store.deleteTable(id);
    refresh();
  }

  // CI-3(Q6): 事前チェックでの不足、CI-34: EventSettings未完成は、この呼び出し元が捕捉して表示する。
  // FreePlanImageDataLossError/IncompatibleColorForFreePlanErrorはUI側(GuestList)で
  // confirm()等の判断が必要なため、ここでは変換せずそのまま投げる。
  async function issueBatch(ids, options) {
    try {
      const result = await store.issueBatch(ids, options);
      refresh();
      return result;
    } catch (err) {
      refresh();
      if (err instanceof InsufficientQuotaError || err instanceof IncompleteEventSettingsError) {
        return { succeeded: [], failed: null, quotaError: err.message };
      }
      throw err;
    }
  }

  async function updateTicket(id, fields, options) {
    const g = await store.updateTicket(id, fields, options);
    refresh();
    return g;
  }

  // CI-18: confirmedは呼び出し元(RevokeConfirmScreen)の確認導線を経て初めてtrueになる
  async function revokeTicket(id, confirmed) {
    const g = await store.revokeTicket(id, confirmed);
    refresh();
    return g;
  }

  function exportState() {
    return shareable.exportState();
  }

  function previewImport(text) {
    return shareable.importState(text); // {summary, apply}
  }

  return {
    get guests() {
      return guests;
    },
    get tables() {
      return tables;
    },
    get apiKey() {
      return apiKey;
    },
    get eventSettings() {
      return eventSettings;
    },
    get usage() {
      return usage;
    },
    get usageError() {
      return usageError;
    },
    get usageLoading() {
      return usageLoading;
    },
    loadUsage,
    setApiKey,
    updateEventSettings,
    addGuest,
    duplicateGuest,
    updateGuestFields,
    setChecked,
    deleteGuest,
    addTable,
    duplicateTable,
    updateTableFields,
    deleteTable,
    issueBatch,
    updateTicket,
    revokeTicket,
    exportState,
    previewImport,
    refresh,
  };
}

export { ShareableStateFormatError };
