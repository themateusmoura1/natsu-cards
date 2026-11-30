import assert from 'node:assert/strict';
import test from 'node:test';

import { cards, cardsForModule, moduleById } from '../src/data/curriculum.ts';
import {
  DAY_MS,
  GOT_IT_INTERVAL_DAYS,
  buildReviewQueue,
  createSession,
  dueCount,
  initialCardProgress,
  reviewedCardCount,
  scheduleRating,
} from '../src/core/scheduler.ts';

const now = new Date('2026-07-24T10:00:00.000Z');

test('Got it grows through the contracted deterministic intervals', () => {
  let progress = initialCardProgress();
  for (const expectedDays of GOT_IT_INTERVAL_DAYS) {
    const result = scheduleRating(progress, 'production', 'got-it', now);
    assert.equal(
      Date.parse(result.event.dueAt) - now.getTime(),
      expectedDays * DAY_MS,
    );
    progress = result.next;
  }
  assert.equal(progress.production.stage, GOT_IT_INTERVAL_DAYS.length);
  assert.equal(progress.recognition.stage, 0);
  assert.equal(progress.recognition.attempts, 0);
});

test('Again returns later in the same session window and reduces stage', () => {
  let progress = initialCardProgress();
  progress = scheduleRating(progress, 'recognition', 'got-it', now).next;
  progress = scheduleRating(progress, 'recognition', 'got-it', now).next;
  assert.equal(progress.recognition.stage, 2);
  const result = scheduleRating(progress, 'recognition', 'again', now);
  assert.equal(result.next.recognition.stage, 1);
  assert.equal(Date.parse(result.event.dueAt) - now.getTime(), 5 * 60 * 1000);
  assert.equal(result.next.recognition.lapses, 1);
});

test('Hard schedules tomorrow without inflating mastery', () => {
  const progress = scheduleRating(initialCardProgress(), 'production', 'got-it', now).next;
  const result = scheduleRating(progress, 'production', 'hard', now);
  assert.equal(result.next.production.stage, 1);
  assert.equal(Date.parse(result.event.dueAt) - now.getTime(), DAY_MS);
  assert.equal(result.next.production.correct, 1);
  assert.equal(result.next.production.attempts, 2);
});

test('queue construction is deterministic, bounded, and interleaved', () => {
  const progress = Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()]));
  const first = buildReviewQueue(cards, progress, 20, now);
  const second = buildReviewQueue(cards, progress, 20, now);
  assert.deepEqual(first, second);
  assert.equal(first.length, 20);
  assert.equal(new Set(first).size, 20);
  for (let index = 1; index < first.length; index += 1) {
    const previous = cards.find((card) => card.id === first[index - 1])!;
    const current = cards.find((card) => card.id === first[index])!;
    assert.notEqual(previous.topicId, current.topicId);
  }
});

test('topic queue contains only that topic and sessions preserve the requested size', () => {
  const progress = Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()]));
  const queue = buildReviewQueue(cards, progress, 5, now, 'casual-past');
  assert.equal(queue.length, 5);
  assert.ok(queue.every((id) => cards.find((card) => card.id === id)?.topicId === 'casual-past'));
  const session = createSession(queue, 5, now, 'casual-past');
  assert.equal(session.targetSize, 5);
  assert.equal(session.position, 0);
  assert.equal(session.revealed, false);
  assert.equal(session.topicId, 'casual-past');
});

test('module queue contains only cards from the selected course module', () => {
  const moduleCards = cardsForModule(moduleById['two-low-3']!);
  const progress = Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()]));
  const queue = buildReviewQueue(moduleCards, progress, 20, now);
  const moduleIds = new Set(moduleCards.map((card) => card.id));
  assert.equal(queue.length, 20);
  assert.ok(queue.every((id) => moduleIds.has(id)));
});

test('reviewed progress remains visible when scheduled cards become due again', () => {
  const progress = Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()]));
  for (const card of cards.slice(0, 36)) {
    progress[card.id] = scheduleRating(progress[card.id]!, card.skill, 'got-it', now).next;
  }

  assert.equal(dueCount(cards, progress, now), cards.length - 36);
  assert.equal(reviewedCardCount(cards, progress), 36);

  const fourDaysLater = new Date(now.getTime() + 4 * DAY_MS);
  assert.equal(dueCount(cards, progress, fourDaysLater), cards.length);
  assert.equal(reviewedCardCount(cards, progress), 36);
});
