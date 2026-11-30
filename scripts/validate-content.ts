import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cards, cardsForModule, modules, sources, topics } from '../src/data/curriculum.ts';
import { GOT_IT_INTERVAL_DAYS, buildReviewQueue, initialCardProgress } from '../src/core/scheduler.ts';

const errors: string[] = [];
const warnings: string[] = [];

function duplicateIds(ids: string[], label: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) errors.push(`Duplicate ${label} id: ${id}`);
    seen.add(id);
  }
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function containsKanji(value: string): boolean {
  return /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u.test(value);
}

function kanjiHasImmediateRomaji(value: string): boolean {
  let lastKanji = -1;
  for (let index = 0; index < value.length; index += 1) {
    if (/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/u.test(value[index]!)) lastKanji = index;
  }
  if (lastKanji < 0) return true;
  const afterLastKanji = value.slice(lastKanji + 1);
  return /^[^()\n]{0,100}\([a-z][a-z .,'’!?/-]*\)/iu.test(afterLastKanji);
}

duplicateIds(cards.map((card) => card.id), 'card');
duplicateIds(topics.map((topic) => topic.id), 'topic');
duplicateIds(sources.map((source) => source.id), 'source');
duplicateIds(modules.map((module) => module.id), 'module');

const sourceIds = new Set(sources.map((source) => source.id));
const topicIds = new Set(topics.map((topic) => topic.id));
const gapIds = new Set(topics.filter((topic) => topic.coverage === 'gap').map((topic) => topic.id));

for (const source of sources) {
  if (!isNonEmpty(source.id) || !isNonEmpty(source.label) || !isNonEmpty(source.path)) {
    errors.push(`Source ${source.id || '<missing>'} is missing required fields.`);
  }
  if (!['structured', 'confirmed-metadata'].includes(source.confidence)) {
    errors.push(`Source ${source.id} has invalid confidence.`);
  }
}

for (const topic of topics) {
  for (const field of ['id', 'title', 'eyebrow', 'description'] as const) {
    if (!isNonEmpty(topic[field])) errors.push(`Topic ${topic.id || '<missing>'} lacks ${field}.`);
  }
  if (topic.sourceIds.length === 0) errors.push(`Topic ${topic.id} has no provenance.`);
  for (const sourceId of topic.sourceIds) {
    if (!sourceIds.has(sourceId)) errors.push(`Topic ${topic.id} references missing source ${sourceId}.`);
  }
  if (topic.coverage === 'gap' && !isNonEmpty(topic.gapNote)) {
    errors.push(`Metadata-only topic ${topic.id} needs a truthful gap note.`);
  }
}

for (const module of modules) {
  for (const field of ['id', 'title', 'course', 'description'] as const) {
    if (!isNonEmpty(module[field])) errors.push(`Module ${module.id || '<missing>'} lacks ${field}.`);
  }
  for (const sourceId of module.sourceIds) {
    if (!sourceIds.has(sourceId)) errors.push(`Module ${module.id} references missing source ${sourceId}.`);
  }
  if (module.status === 'next' && !isNonEmpty(module.coverageNote)) {
    errors.push(`Upcoming module ${module.id} needs a truthful coverage note.`);
  }
}

for (const card of cards) {
  for (const field of ['id', 'topicId', 'sourceId', 'kind', 'skill', 'prompt', 'answer', 'support'] as const) {
    if (!isNonEmpty(card[field])) errors.push(`Card ${card.id || '<missing>'} lacks ${field}.`);
  }
  if (!topicIds.has(card.topicId)) errors.push(`Card ${card.id} references missing topic ${card.topicId}.`);
  if (!sourceIds.has(card.sourceId)) errors.push(`Card ${card.id} references missing source ${card.sourceId}.`);
  if (gapIds.has(card.topicId)) errors.push(`Card ${card.id} invents answerable content inside metadata-only topic ${card.topicId}.`);
  if (!['recognition', 'production'].includes(card.skill)) errors.push(`Card ${card.id} has invalid skill ${card.skill}.`);

  for (const field of ['prompt', 'answer', 'support'] as const) {
    const value = card[field];
    if (containsKanji(value) && !kanjiHasImmediateRomaji(value)) {
      errors.push(`Romaji rule failed for ${card.id}.${field}: ${value}`);
    }
  }

  if (card.kind === 'reading') {
    if (!/[a-z]/iu.test(card.answer) || !/[a-z]/iu.test(card.support)) {
      errors.push(`Reading card ${card.id} must reveal both a reading and English support.`);
    }
  }
}

for (const card of cards) {
  const memberships = modules.filter((module) => cardsForModule(module).some((candidate) => candidate.id === card.id));
  if (memberships.length !== 1) {
    errors.push(`Module grouping: card ${card.id} belongs to ${memberships.length} modules.`);
  }
}

const requiredCoverage: Record<string, string[]> = {
  'earliest beginner foundations': ['beginner-foundations'],
  'verbs and everyday actions': ['verbs-actions'],
  'nouns, places, transport, food, events, objects, and people': ['nouns-world'],
  particles: ['particles'],
  'numbers, time, days, schedules, from and until': ['time-schedules'],
  'polite verb forms': ['polite-verbs'],
  'invitations, suggestions, offers, responses, and refusals': ['invitations'],
  'likes, dislikes, frequency, and reasons': ['preferences-frequency'],
  'giving and receiving': ['giving-receiving'],
  existence: ['existence'],
  'question words and information-gap speaking': ['questions'],
  counters: ['counters'],
  colours: ['colours'],
  'te-form, connected actions, instructions, and requests': ['te-form'],
  'casual past forms': ['casual-past'],
  'station dialogue, tickets, price, and duration': ['station'],
  'routes, boarding, transfers, getting off, and chaining': ['routes'],
  'readings, writing, and kana': ['kana-writing'],
  Okinawa: ['okinawa-reading'],
  'flower viewing': ['flower-viewing'],
  itinerary: ['itinerary'],
  etiquette: ['etiquette'],
  calligraphy: ['calligraphy'],
};

for (const [area, ids] of Object.entries(requiredCoverage)) {
  if (!ids.some((id) => topicIds.has(id))) errors.push(`Required curriculum area missing: ${area}`);
}

const minimumCardCoverage: Record<string, number> = {
  'beginner-foundations': 20,
  'preferences-frequency': 10,
  colours: 10,
};

for (const [topicId, minimum] of Object.entries(minimumCardCoverage)) {
  const count = cards.filter((card) => card.topicId === topicId).length;
  if (count < minimum) errors.push(`Curriculum depth: ${topicId} needs at least ${minimum} cards; found ${count}.`);
}

if (GOT_IT_INTERVAL_DAYS.join(',') !== '1,2,4,7,14,30') {
  errors.push(`Got it schedule changed: ${GOT_IT_INTERVAL_DAYS.join(',')}`);
}
if (!GOT_IT_INTERVAL_DAYS.every((value, index, array) => index === 0 || value > array[index - 1]!)) {
  errors.push('Got it intervals must grow strictly.');
}

const progress = Object.fromEntries(cards.map((card) => [card.id, initialCardProgress()]));
const now = new Date('2026-07-24T09:00:00.000Z');
const queueA = buildReviewQueue(cards, progress, 20, now);
const queueB = buildReviewQueue(cards, progress, 20, now);
if (queueA.length !== 20) errors.push(`Scheduler integrity: expected 20 initial cards, received ${queueA.length}.`);
if (queueA.join('|') !== queueB.join('|')) errors.push('Scheduler integrity: same inputs produced different queues.');
if (new Set(queueA).size !== queueA.length) errors.push('Scheduler integrity: initial queue contains duplicates.');
if (queueA.some((id) => !cards.some((card) => card.id === id))) errors.push('Scheduler integrity: queue contains an unknown card.');

const topicCounts = Object.fromEntries(
  topics.map((topic) => [topic.id, cards.filter((card) => card.topicId === topic.id).length]),
);
const metadataOnly = topics.filter((topic) => topic.coverage === 'gap').map((topic) => topic.id);

const report = {
  schemaVersion: 1,
  validator: 'natsu-cards-content',
  result: errors.length === 0 ? 'pass' : 'fail',
  checkedAt: new Date().toISOString(),
  totals: {
    cards: cards.length,
    topics: topics.length,
    modules: modules.length,
    sources: sources.length,
    metadataOnlyTopics: metadataOnly.length,
    recognitionCards: cards.filter((card) => card.skill === 'recognition').length,
    productionCards: cards.filter((card) => card.skill === 'production').length,
  },
  checks: {
    requiredFields: errors.every((error) => !error.includes('lacks') && !error.includes('missing required')),
    uniqueIds: errors.every((error) => !error.startsWith('Duplicate')),
    provenancePaths: errors.every((error) => !error.includes('Source path') && !error.includes('missing source')),
    noCardsInMetadataOnlyTopics: errors.every((error) => !error.includes('metadata-only topic')),
    completeModuleGrouping: errors.every((error) => !error.startsWith('Module grouping:')),
    requiredCurriculumAreas: errors.every((error) => !error.includes('Required curriculum area missing')),
    minimumCurriculumDepth: errors.every((error) => !error.startsWith('Curriculum depth:')),
    kanjiRomajiDisplayRule: errors.every((error) => !error.startsWith('Romaji rule failed')),
    readingRevealSupport: errors.every((error) => !error.startsWith('Reading card')),
    schedulingIntegrity: errors.every((error) => !error.startsWith('Scheduler integrity') && !error.includes('schedule')),
  },
  scheduling: {
    gotItIntervalsDays: GOT_IT_INTERVAL_DAYS,
    deterministicQueueSample: queueA,
  },
  metadataOnly,
  topicCounts,
  warnings,
  errors,
};

const reportFlagIndex = process.argv.indexOf('--report');
if (reportFlagIndex >= 0) {
  const output = process.argv[reportFlagIndex + 1];
  if (!output) throw new Error('--report requires an output path');
  writeFileSync(resolve(output), `${JSON.stringify(report, null, 2)}\n`);
}

console.log(JSON.stringify(report, null, 2));
if (errors.length > 0) process.exitCode = 1;
