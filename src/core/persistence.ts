import type { Card, PersistedState } from '../types.ts';
import { initialCardProgress } from './scheduler.ts';

export const STORAGE_KEY = '@natsu-cards/state-v1';

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function createSeedState(cards: Card[]): PersistedState {
  return {
    schemaVersion: 1,
    cardProgress: Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()])),
    activeSession: null,
    settings: {
      sessionSize: 10,
      theme: 'system',
      reduceMotion: false,
    },
    introSeen: false,
    streak: {
      current: 0,
      lastReviewDate: null,
    },
    filters: {
      search: '',
      topicFilter: 'all',
    },
  };
}

function isPersistedState(value: unknown): value is PersistedState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PersistedState>;
  return (
    candidate.schemaVersion === 1
    && !!candidate.cardProgress
    && typeof candidate.cardProgress === 'object'
    && !!candidate.settings
    && [5, 10, 20].includes(candidate.settings.sessionSize ?? -1)
    && ['system', 'light', 'dark'].includes(candidate.settings.theme ?? '')
    && typeof candidate.settings.reduceMotion === 'boolean'
    && typeof candidate.introSeen === 'boolean'
    && !!candidate.filters
  );
}

export async function loadState(
  store: KeyValueStore,
  cards: Card[],
): Promise<{ state: PersistedState; error: string | null }> {
  const seed = createSeedState(cards);
  try {
    const raw = await store.getItem(STORAGE_KEY);
    if (!raw) return { state: seed, error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!isPersistedState(parsed)) throw new Error('Saved progress has an unsupported shape.');

    const mergedProgress = { ...seed.cardProgress, ...parsed.cardProgress };
    const validActiveSession = parsed.activeSession
      && parsed.activeSession.queue.every((cardId) => mergedProgress[cardId])
      ? parsed.activeSession
      : null;
    return {
      state: {
        ...seed,
        ...parsed,
        cardProgress: mergedProgress,
        activeSession: validActiveSession,
        settings: { ...seed.settings, ...parsed.settings },
        filters: { ...seed.filters, ...parsed.filters },
      },
      error: null,
    };
  } catch (error) {
    return {
      state: seed,
      error: error instanceof Error ? error.message : 'Saved progress could not be read.',
    };
  }
}

export async function saveState(store: KeyValueStore, state: PersistedState): Promise<void> {
  await store.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function createQueuedStateSaver(
  store: KeyValueStore,
): (state: PersistedState) => Promise<void> {
  let tail = Promise.resolve();

  return (state) => {
    const snapshot = JSON.stringify(state);
    const write = tail
      .catch(() => undefined)
      .then(() => store.setItem(STORAGE_KEY, snapshot));
    tail = write;
    return write;
  };
}

export async function resetState(store: KeyValueStore, cards: Card[]): Promise<PersistedState> {
  await store.removeItem(STORAGE_KEY);
  return createSeedState(cards);
}

export function updateStreak(
  streak: PersistedState['streak'],
  now: Date,
): PersistedState['streak'] {
  const today = now.toISOString().slice(0, 10);
  if (streak.lastReviewDate === today) return streak;
  if (!streak.lastReviewDate) return { current: 1, lastReviewDate: today };
  const previous = new Date(`${streak.lastReviewDate}T00:00:00.000Z`);
  const current = new Date(`${today}T00:00:00.000Z`);
  const gap = Math.round((current.getTime() - previous.getTime()) / (24 * 60 * 60 * 1000));
  return {
    current: gap === 1 ? streak.current + 1 : 1,
    lastReviewDate: today,
  };
}
