export type Skill = 'recognition' | 'production';
export type CardKind =
  | 'japanese-to-english'
  | 'english-to-japanese'
  | 'reading'
  | 'particle-cloze'
  | 'verb-transform'
  | 'grammar-choice'
  | 'short-production';
export type Rating = 'again' | 'hard' | 'got-it';
export type ThemePreference = 'system' | 'light' | 'dark';
export type TopicFilter = 'all' | 'cards' | 'gaps';

export interface SourceRef {
  id: string;
  label: string;
  path: string;
  lesson?: string;
  confidence: 'structured' | 'confirmed-metadata';
}

export interface Topic {
  id: string;
  title: string;
  eyebrow: string;
  description: string;
  sourceIds: string[];
  color: 'teal' | 'coral' | 'indigo' | 'orange';
  coverage: 'cards' | 'gap';
  gapNote?: string;
  searchTerms: string[];
}

export interface StudyModule {
  id: string;
  title: string;
  course: string;
  description: string;
  sourceIds: string[];
  color: Topic['color'];
  status: 'studied' | 'next';
  coverageNote?: string;
}

export interface Card {
  id: string;
  topicId: string;
  sourceId: string;
  kind: CardKind;
  skill: Skill;
  prompt: string;
  answer: string;
  support: string;
  searchTerms: string[];
}

export interface ReviewEvent {
  at: string;
  rating: Rating;
  skill: Skill;
  stageBefore: number;
  stageAfter: number;
  dueAt: string;
}

export interface SkillProgress {
  stage: number;
  dueAt: string;
  attempts: number;
  correct: number;
  lapses: number;
}

export interface CardProgress {
  recognition: SkillProgress;
  production: SkillProgress;
  history: ReviewEvent[];
}

export interface SessionResult {
  cardId: string;
  rating: Rating;
  skill: Skill;
  at: string;
}

export interface ActiveSession {
  id: string;
  targetSize: 5 | 10 | 20;
  queue: string[];
  position: number;
  revealed: boolean;
  results: SessionResult[];
  retryCounts: Record<string, number>;
  startedAt: string;
  topicId?: string;
}

export interface Settings {
  sessionSize: 5 | 10 | 20;
  theme: ThemePreference;
  reduceMotion: boolean;
}

export interface PersistedState {
  schemaVersion: 1;
  cardProgress: Record<string, CardProgress>;
  activeSession: ActiveSession | null;
  settings: Settings;
  introSeen: boolean;
  streak: {
    current: number;
    lastReviewDate: string | null;
  };
  filters: {
    search: string;
    topicFilter: TopicFilter;
  };
}

export interface AppState extends PersistedState {
  hydrated: boolean;
  storageError: string | null;
}
