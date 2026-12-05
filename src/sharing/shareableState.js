// CI-48/CI-68: Table新設に伴う破壊的変更(guest.seat/colorOverride/stripImageDataUriを
// 廃止しtableIdへ一本化)。未リリースのため移行処理は実装しない
// (v2以前のデータはimportできずShareableStateFormatErrorになる。ユーザー承認済み)。
const SCHEMA_VERSION = 3;

export class ShareableStateFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ShareableStateFormatError';
  }
}

function encodeBase64Utf8(text) {
  if (typeof btoa === 'function') {
    return btoa(unescape(encodeURIComponent(text)));
  }
  return Buffer.from(text, 'utf-8').toString('base64');
}

function decodeBase64Utf8(base64Text) {
  if (typeof atob === 'function') {
    return decodeURIComponent(escape(atob(base64Text)));
  }
  return Buffer.from(base64Text, 'base64').toString('utf-8');
}

function diff(current, incoming) {
  const currentIds = new Set(current.guests.map((g) => g.id));
  const incomingIds = new Set(incoming.guests.map((g) => g.id));
  const currentById = new Map(current.guests.map((g) => [g.id, g]));

  let added = 0;
  let changed = 0;
  for (const guest of incoming.guests) {
    if (!currentIds.has(guest.id)) {
      added += 1;
    } else if (JSON.stringify(currentById.get(guest.id)) !== JSON.stringify(guest)) {
      changed += 1;
    }
  }

  let removed = 0;
  for (const id of currentIds) {
    if (!incomingIds.has(id)) removed += 1;
  }

  // CI-50: EventSettingsもGuest同様、共有・上書き対象のため差分に含める
  const eventSettingsChanged =
    JSON.stringify(current.eventSettings) !== JSON.stringify(incoming.eventSettings);

  // CI-68: Tableも一括上書き対象。件数差分のみ(Guestのような1件ごとの追加/変更/削除内訳は持たない)。
  const tablesChanged =
    JSON.stringify(current.tables ?? []) !== JSON.stringify(incoming.tables ?? []);

  return {
    added,
    changed,
    removed,
    apiKeyChanged: current.apiKey !== incoming.apiKey,
    eventSettingsChanged,
    tablesChanged,
  };
}

// Interface C: GuestStoreの内部表現(exportRawState/replaceAllState)をラップし、
// バージョン付きschemaでのexport/importと、上書き前の差分プレビューを提供する(Q12-B)。
export function createShareableState(store) {
  function exportState() {
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      ...store.exportRawState(),
    };
    return encodeBase64Utf8(JSON.stringify(payload));
  }

  function decode(base64Text) {
    let json;
    try {
      json = decodeBase64Utf8(base64Text);
    } catch {
      throw new ShareableStateFormatError('base64のデコードに失敗しました');
    }

    let payload;
    try {
      payload = JSON.parse(json);
    } catch {
      throw new ShareableStateFormatError('JSONの解析に失敗しました');
    }

    if (payload.schemaVersion !== SCHEMA_VERSION) {
      throw new ShareableStateFormatError(
        `対応していないバージョンです(schemaVersion: ${payload.schemaVersion})`
      );
    }
    if (!Array.isArray(payload.guests)) {
      throw new ShareableStateFormatError('guestsが不正です');
    }
    return payload;
  }

  // 貼り付けただけでは反映しない。summaryを見せ、apply()を呼んで初めて上書きする。
  function importState(base64Text) {
    const incoming = decode(base64Text);
    const current = store.exportRawState();
    const summary = diff(current, incoming);
    return {
      summary,
      apply: () => {
        store.replaceAllState({
          apiKey: incoming.apiKey,
          guests: incoming.guests,
          tables: incoming.tables,
          eventSettings: incoming.eventSettings,
        });
      },
    };
  }

  return { exportState, importState };
}
