import type {
  ActiveSession,
  Card,
  CardProgress,
  PersistedState,
  Rating,
  ReviewEvent,
  Skill,
  SkillProgress,
} from '../types.ts';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const GOT_IT_INTERVAL_DAYS = [1, 2, 4, 7, 14, 30] as const;

export function initialSkillProgress(): SkillProgress {
  return {
    stage: 0,
    dueAt: new Date(0).toISOString(),
    attempts: 0,
    correct: 0,
    lapses: 0,
  };
}

export function initialCardProgress(): CardProgress {
  return {
    recognition: initialSkillProgress(),
    production: initialSkillProgress(),
    history: [],
  };
}

export function ensureCardProgress(
  map: Record<string, CardProgress>,
  cardId: string,
): CardProgress {
  return map[cardId] ?? initialCardProgress();
}

export interface ScheduleResult {
  next: CardProgress;
  event: ReviewEvent;
}

export function scheduleRating(
  progress: CardProgress,
  skill: Skill,
  rating: Rating,
  now: Date,
): ScheduleResult {
  const current = progress[skill];
  const stageBefore = current.stage;
  let stageAfter = stageBefore;
  let dueAt: Date;

  if (rating === 'again') {
    stageAfter = Math.max(0, stageBefore - 1);
    dueAt = new Date(now.getTime() + 5 * 60 * 1000);
  } else if (rating === 'hard') {
    dueAt = new Date(now.getTime() + DAY_MS);
  } else {
    const interval = GOT_IT_INTERVAL_DAYS[Math.min(stageBefore, GOT_IT_INTERVAL_DAYS.length - 1)]!;
    stageAfter = Math.min(GOT_IT_INTERVAL_DAYS.length, stageBefore + 1);
    dueAt = new Date(now.getTime() + interval * DAY_MS);
  }

  const event: ReviewEvent = {
    at: now.toISOString(),
    rating,
    skill,
    stageBefore,
    stageAfter,
    dueAt: dueAt.toISOString(),
  };

  const updatedSkill: SkillProgress = {
    stage: stageAfter,
    dueAt: dueAt.toISOString(),
    attempts: current.attempts + 1,
    correct: current.correct + (rating === 'got-it' ? 1 : 0),
    lapses: current.lapses + (rating === 'again' ? 1 : 0),
  };

  return {
    next: {
      ...progress,
      [skill]: updatedSkill,
      history: [...progress.history, event].slice(-60),
    },
    event,
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function selectedProgress(
  card: Card,
  progressMap: Record<string, CardProgress>,
): SkillProgress {
  return ensureCardProgress(progressMap, card.id)[card.skill];
}

function interleave(cards: Card[], count: number): Card[] {
  const pool = [...cards];
  const result: Card[] = [];

  while (pool.length > 0 && result.length < count) {
    const previous = result.at(-1);
    let index = previous
      ? pool.findIndex((candidate) => candidate.topicId !== previous.topicId)
      : 0;
    if (index < 0) index = 0;
    const [next] = pool.splice(index, 1);
    if (next) result.push(next);
  }
  return result;
}

export function buildReviewQueue(
  allCards: Card[],
  progressMap: Record<string, CardProgress>,
  size: 5 | 10 | 20,
  now: Date,
  topicId?: string,
): string[] {
  const dayKey = now.toISOString().slice(0, 10);
  const eligible = allCards.filter((card) => !topicId || card.topicId === topicId);
  const due = eligible
    .filter((card) => Date.parse(selectedProgress(card, progressMap).dueAt) <= now.getTime())
    .sort((left, right) => {
      const leftProgress = selectedProgress(left, progressMap);
      const rightProgress = selectedProgress(right, progressMap);
      return (
        Date.parse(leftProgress.dueAt) - Date.parse(rightProgress.dueAt)
        || rightProgress.lapses - leftProgress.lapses
        || hashString(`${dayKey}:${left.id}`) - hashString(`${dayKey}:${right.id}`)
      );
    });

  const dueIds = new Set(due.map((card) => card.id));
  const weak = eligible
    .filter((card) => !dueIds.has(card.id))
    .sort((left, right) => {
      const leftProgress = selectedProgress(left, progressMap);
      const rightProgress = selectedProgress(right, progressMap);
      const leftWeakness = leftProgress.lapses * 3 + leftProgress.attempts - leftProgress.correct;
      const rightWeakness = rightProgress.lapses * 3 + rightProgress.attempts - rightProgress.correct;
      return rightWeakness - leftWeakness || left.id.localeCompare(right.id);
    });

  const weakIds = new Set(weak.filter((card) => selectedProgress(card, progressMap).attempts > 0).map((card) => card.id));
  const wider = eligible
    .filter((card) => !dueIds.has(card.id) && !weakIds.has(card.id))
    .sort((left, right) => hashString(`${dayKey}:mix:${left.id}`) - hashString(`${dayKey}:mix:${right.id}`));

  const ordered = [
    ...due,
    ...weak.filter((card) => weakIds.has(card.id)),
    ...wider,
  ];
  return interleave(ordered, Math.min(size, ordered.length)).map((card) => card.id);
}

export function createSession(
  queue: string[],
  size: 5 | 10 | 20,
  now: Date,
  topicId?: string,
): ActiveSession {
  return {
    id: `session-${now.toISOString()}`,
    targetSize: size,
    queue,
    position: 0,
    revealed: false,
    results: [],
    retryCounts: {},
    startedAt: now.toISOString(),
    topicId,
  };
}

export function dueCount(
  allCards: Card[],
  progressMap: Record<string, CardProgress>,
  now: Date,
): number {
  return allCards.filter(
    (card) => Date.parse(selectedProgress(card, progressMap).dueAt) <= now.getTime(),
  ).length;
}

export function reviewedCardCount(
  allCards: Card[],
  progressMap: Record<string, CardProgress>,
): number {
  return allCards.filter(
    (card) => selectedProgress(card, progressMap).attempts > 0,
  ).length;
}

export function memoryScore(state: PersistedState): number | null {
  const events = Object.values(state.cardProgress)
    .flatMap((progress) => progress.history)
    .sort((left, right) => right.at.localeCompare(left.at))
    .slice(0, 60);
  if (events.length === 0) return null;

  const duePerformance =
    events.slice(0, 30).reduce((sum, event) => {
      if (event.rating === 'got-it') return sum + 1;
      if (event.rating === 'hard') return sum + 0.5;
      return sum;
    }, 0) / Math.min(events.length, 30);

  const mature = events.filter((event) => event.stageBefore >= 3);
  const matureRetention = mature.length > 0
    ? mature.reduce((sum, event) => {
      if (event.rating === 'got-it') return sum + 1;
      if (event.rating === 'hard') return sum + 0.6;
      return sum;
    }, 0) / mature.length
    : duePerformance;

  return Math.round((duePerformance * 0.65 + matureRetention * 0.35) * 100);
}

export function recentAccuracy(state: PersistedState): number | null {
  const events = Object.values(state.cardProgress)
    .flatMap((progress) => progress.history)
    .sort((left, right) => right.at.localeCompare(left.at))
    .slice(0, 30);
  if (events.length === 0) return null;
  return Math.round((events.filter((event) => event.rating === 'got-it').length / events.length) * 100);
}

export function reviewedDates(state: PersistedState): Record<string, number> {
  const dates: Record<string, number> = {};
  for (const event of Object.values(state.cardProgress).flatMap((progress) => progress.history)) {
    const date = event.at.slice(0, 10);
    dates[date] = (dates[date] ?? 0) + 1;
  }
  return dates;
}
