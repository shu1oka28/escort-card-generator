let idCounter = 0;
function nextId() {
  idCounter += 1;
  return `table-${Date.now()}-${idCounter}`;
}

// CI-63: Tableは状態遷移を持たない値レコード(Guestと違い発行/無効化の概念がない)。
// テーブルごとに写真・色をまとめて1枚だけ持つことで、guestの人数分だけ画像が
// 重複していた問題を解消する(各guestはtableIdで参照するだけ)。
export function createTable() {
  return {
    id: nextId(),
    name: '',
    color: '',
    stripImageDataUri: null,
  };
}

export function duplicateTable(table) {
  return {
    ...createTable(),
    name: table.name ? `(copy) ${table.name}` : '(copy)',
    color: table.color,
    stripImageDataUri: table.stripImageDataUri,
  };
}
