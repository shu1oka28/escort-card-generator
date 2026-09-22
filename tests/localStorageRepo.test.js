import { describe, it, expect, beforeEach } from 'vitest';
import { loadState, saveState, clearState } from '../src/persistence/localStorageRepo.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

describe('localStorageRepo', () => {
  beforeEach(() => {
    globalThis.localStorage = makeMemoryStorage();
  });

  it('保存した状態をそのまま読み出せる', () => {
    const state = { apiKey: 'key-1', guests: [{ id: 'g1' }] };
    saveState(state);
    expect(loadState()).toEqual(state);
  });

  it('未保存の場合はnullを返す', () => {
    expect(loadState()).toBeNull();
  });

  it('壊れたJSONの場合はnullを返す(例外を投げない)', () => {
    globalThis.localStorage.setItem('escort-cards-state-v1', '{invalid json');
    expect(loadState()).toBeNull();
  });

  it('clearStateで削除できる', () => {
    saveState({ apiKey: '', guests: [] });
    clearState();
    expect(loadState()).toBeNull();
  });
});
