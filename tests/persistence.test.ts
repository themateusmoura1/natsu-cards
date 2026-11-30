import assert from 'node:assert/strict';
import test from 'node:test';

import { cards } from '../src/data/curriculum.ts';
import {
  STORAGE_KEY,
  createQueuedStateSaver,
  createSeedState,
  loadState,
  resetState,
  saveState,
  type KeyValueStore,
} from '../src/core/persistence.ts';
import { createSession, scheduleRating } from '../src/core/scheduler.ts';

class MemoryStore implements KeyValueStore {
  values = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.values.delete(key);
  }
}

test('fresh load seeds immutable curriculum progress', async () => {
  const store = new MemoryStore();
  const result = await loadState(store, cards);
  assert.equal(result.error, null);
  assert.equal(Object.keys(result.state.cardProgress).length, cards.length);
  assert.equal(result.state.settings.sessionSize, 10);
  assert.equal(result.state.activeSession, null);
});

test('ratings, filters, settings, and session position survive a relaunch', async () => {
  const store = new MemoryStore();
  const state = createSeedState(cards);
  const first = cards[0]!;
  state.cardProgress[first.id] = scheduleRating(
    state.cardProgress[first.id]!,
    first.skill,
    'hard',
    new Date('2026-07-24T10:00:00.000Z'),
  ).next;
  state.activeSession = {
    ...createSession([first.id, cards[1]!.id], 5, new Date('2026-07-24T10:00:00.000Z')),
    position: 1,
    revealed: true,
  };
  state.filters = { search: 'station', topicFilter: 'cards' };
  state.settings = { sessionSize: 20, theme: 'dark', reduceMotion: true };
  await saveState(store, state);

  const loaded = await loadState(store, cards);
  assert.equal(loaded.error, null);
  assert.equal(loaded.state.cardProgress[first.id]!.history.length, 1);
  assert.equal(loaded.state.activeSession?.position, 1);
  assert.equal(loaded.state.activeSession?.revealed, true);
  assert.deepEqual(loaded.state.filters, state.filters);
  assert.deepEqual(loaded.state.settings, state.settings);
});

test('a curriculum refresh adds new cards without erasing existing progress', async () => {
  const store = new MemoryStore();
  const previousCards = cards.slice(0, -1);
  const state = createSeedState(previousCards);
  const first = previousCards[0]!;
  state.cardProgress[first.id] = scheduleRating(
    state.cardProgress[first.id]!,
    first.skill,
    'got-it',
    new Date('2026-07-24T10:00:00.000Z'),
  ).next;
  await saveState(store, state);

  const loaded = await loadState(store, cards);
  const added = cards.at(-1)!;
  assert.equal(loaded.error, null);
  assert.equal(loaded.state.cardProgress[first.id]!.history.length, 1);
  assert.equal(loaded.state.cardProgress[added.id]!.history.length, 0);
  assert.equal(Object.keys(loaded.state.cardProgress).length, cards.length);
});

test('queued saves cannot let an older snapshot overwrite newer progress', async () => {
  const store = new MemoryStore();
  let releaseFirst!: () => void;
  let markFirstStarted!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    markFirstStarted = resolve;
  });
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let writes = 0;
  store.setItem = async (key, value) => {
    writes += 1;
    if (writes === 1) {
      markFirstStarted();
      await firstGate;
    }
    store.values.set(key, value);
  };

  const queuedSave = createQueuedStateSaver(store);
  const older = createSeedState(cards);
  const newer = { ...createSeedState(cards), introSeen: true };
  const olderWrite = queuedSave(older);
  const newerWrite = queuedSave(newer);

  await firstStarted;
  assert.equal(writes, 1);
  releaseFirst();
  await Promise.all([olderWrite, newerWrite]);

  const loaded = await loadState(store, cards);
  assert.equal(writes, 2);
  assert.equal(loaded.state.introSeen, true);
});

test('corrupt local data recovers to seed with a truthful error', async () => {
  const store = new MemoryStore();
  store.values.set(STORAGE_KEY, '{not-json');
  const loaded = await loadState(store, cards);
  assert.ok(loaded.error);
  assert.equal(Object.keys(loaded.state.cardProgress).length, cards.length);
  assert.equal(loaded.state.activeSession, null);
});

test('session referencing removed content is discarded while progress remains safe', async () => {
  const store = new MemoryStore();
  const state = createSeedState(cards);
  state.activeSession = createSession(['missing-card'], 5, new Date('2026-07-24T10:00:00.000Z'));
  await saveState(store, state);
  const loaded = await loadState(store, cards);
  assert.equal(loaded.error, null);
  assert.equal(loaded.state.activeSession, null);
  assert.equal(Object.keys(loaded.state.cardProgress).length, cards.length);
});

test('reset removes local state and returns a fresh seed', async () => {
  const store = new MemoryStore();
  const state = createSeedState(cards);
  state.introSeen = true;
  await saveState(store, state);
  const reset = await resetState(store, cards);
  assert.equal(store.values.has(STORAGE_KEY), false);
  assert.equal(reset.introSeen, false);
  assert.equal(Object.keys(reset.cardProgress).length, cards.length);
});
