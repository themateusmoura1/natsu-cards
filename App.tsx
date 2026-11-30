import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import LottieView from 'lottie-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Appearance,
  AppState as NativeAppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  cardById,
  cards,
  cardsForModule,
  moduleById,
  modules,
  sourceById,
  topicById,
  topics,
} from './src/data/curriculum.ts';
import {
  buildReviewQueue,
  createSession,
  dueCount,
  ensureCardProgress,
  memoryScore,
  recentAccuracy,
  reviewedCardCount,
  reviewedDates,
  scheduleRating,
} from './src/core/scheduler.ts';
import {
  createQueuedStateSaver,
  createSeedState,
  loadState,
  updateStreak,
} from './src/core/persistence.ts';
import { darkColors, lightColors, spacing, type ThemeColors } from './src/theme.ts';
import type {
  ActiveSession,
  AppState,
  Card,
  PersistedState,
  Rating,
  ThemePreference,
  StudyModule,
  Topic,
  TopicFilter,
} from './src/types.ts';

type TabId = 'review' | 'topics' | 'progress';
const EVIDENCE_MODE = process.env.EXPO_PUBLIC_EVIDENCE_MODE ?? '';

const STORE = {
  getItem: AsyncStorage.getItem.bind(AsyncStorage),
  setItem: AsyncStorage.setItem.bind(AsyncStorage),
  removeItem: AsyncStorage.removeItem.bind(AsyncStorage),
};

const seed = createSeedState(cards);

function toAppState(state: PersistedState, storageError: string | null): AppState {
  return { ...state, hydrated: true, storageError };
}

function persisted(state: AppState): PersistedState {
  const { hydrated: _hydrated, storageError: _storageError, ...rest } = state;
  return rest;
}

function withTopicColor(item: Pick<Topic, 'color'>, colors: ThemeColors): { strong: string; soft: string } {
  if (item.color === 'coral') return { strong: colors.coral, soft: colors.coralSoft };
  if (item.color === 'indigo') return { strong: colors.indigo, soft: colors.indigoSoft };
  if (item.color === 'orange') return { strong: colors.orange, soft: colors.orangeSoft };
  return { strong: colors.teal, soft: colors.tealSoft };
}

function AppButton({
  label,
  onPress,
  colors,
  variant = 'primary',
  icon,
  accessibilityHint,
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  variant?: 'primary' | 'secondary' | 'danger' | 'quiet';
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  accessibilityHint?: string;
  disabled?: boolean;
  testID?: string;
}) {
  const backgroundColor =
    variant === 'primary'
      ? colors.teal
      : variant === 'danger'
        ? colors.danger
        : variant === 'secondary'
          ? colors.surfaceStrong
          : 'transparent';
  const color = variant === 'primary' || variant === 'danger' ? '#FFFFFF' : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor,
          borderColor: variant === 'secondary' ? colors.border : backgroundColor,
          opacity: disabled ? 0.45 : pressed ? 0.82 : 1,
        },
      ]}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={21} color={color} /> : null}
      <Text style={[styles.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function ChoiceChip({
  label,
  selected,
  onPress,
  colors,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  colors: ThemeColors;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.tealSoft : colors.surfaceStrong,
          borderColor: selected ? colors.teal : colors.border,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      {selected ? <MaterialCommunityIcons name="check" size={16} color={colors.teal} /> : null}
      <Text style={[styles.chipText, { color: selected ? colors.teal : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function ProgressBar({
  value,
  colors,
  label,
  accent,
}: {
  value: number;
  colors: ThemeColors;
  label: string;
  accent?: string;
}) {
  const bounded = Math.max(0, Math.min(1, value));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(bounded * 100) }}
      style={[styles.progressTrack, { backgroundColor: colors.border }]}
    >
      <View
        style={[
          styles.progressFill,
          { backgroundColor: accent ?? colors.teal, width: `${Math.max(2, bounded * 100)}%` },
        ]}
      />
    </View>
  );
}

function StaticCardSun({ colors, compact = false }: { colors: ThemeColors; compact?: boolean }) {
  const scale = compact ? 0.65 : 1;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="A stack of study cards in front of a rising sun"
      style={[styles.staticMark, { width: 220 * scale, height: 176 * scale }]}
    >
      <View
        style={[
          styles.staticSun,
          {
            backgroundColor: colors.orange,
            width: 72 * scale,
            height: 72 * scale,
            borderRadius: 36 * scale,
            top: 10 * scale,
            left: 74 * scale,
          },
        ]}
      />
      <View
        style={[
          styles.staticCard,
          {
            backgroundColor: colors.coral,
            width: 146 * scale,
            height: 88 * scale,
            borderRadius: 16 * scale,
            left: 24 * scale,
            top: 72 * scale,
            transform: [{ rotate: '-7deg' }],
          },
        ]}
      />
      <View
        style={[
          styles.staticCard,
          {
            backgroundColor: colors.indigo,
            width: 150 * scale,
            height: 90 * scale,
            borderRadius: 16 * scale,
            left: 52 * scale,
            top: 74 * scale,
            transform: [{ rotate: '6deg' }],
          },
        ]}
      />
      <View
        style={[
          styles.staticCard,
          {
            backgroundColor: colors.teal,
            width: 156 * scale,
            height: 94 * scale,
            borderRadius: 18 * scale,
            left: 32 * scale,
            top: 78 * scale,
          },
        ]}
      >
        <View style={[styles.markDot, { backgroundColor: colors.background }]} />
        <View style={[styles.markLine, { backgroundColor: colors.background, width: 70 * scale }]} />
      </View>
    </View>
  );
}

function ErrorBanner({
  message,
  onRepair,
  colors,
}: {
  message: string;
  onRepair: () => void;
  colors: ThemeColors;
}) {
  return (
    <View
      accessibilityRole="alert"
      style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.danger }]}
    >
      <MaterialCommunityIcons name="database-alert-outline" size={25} color={colors.danger} />
      <View style={styles.flex}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Saved progress needs repair</Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          We couldn’t read saved progress. Seed cards are safe. Repair local data to start with a clean review history.
        </Text>
        <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={3}>
          Detail: {message}
        </Text>
        <View style={styles.inlineTop}>
          <AppButton label="Repair local data" onPress={onRepair} colors={colors} variant="danger" />
        </View>
      </View>
    </View>
  );
}

function Intro({
  colors,
  onDone,
}: {
  colors: ThemeColors;
  onDone: () => void;
}) {
  useEffect(() => {
    if (EVIDENCE_MODE === 'intro') return undefined;
    const timer = setTimeout(onDone, 1120);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <SafeAreaView style={[styles.intro, { backgroundColor: colors.background }]}>
      <LottieView
        source={require('./assets/animations/card-stack-sunrise.json')}
        autoPlay
        loop={false}
        resizeMode="contain"
        style={styles.lottie}
      />
      <Text accessibilityRole="header" style={[styles.introTitle, { color: colors.text }]}>
        Natsu Cards
      </Text>
      <Text style={[styles.introCopy, { color: colors.textMuted }]}>A calm daily review of my Japanese class material.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip intro"
        onPress={onDone}
        style={styles.skipButton}
      >
        <Text style={[styles.linkText, { color: colors.teal }]}>Skip intro</Text>
      </Pressable>
    </SafeAreaView>
  );
}

function TabButton({
  id,
  active,
  onPress,
  colors,
  rail,
}: {
  id: TabId;
  active: boolean;
  onPress: () => void;
  colors: ThemeColors;
  rail: boolean;
}) {
  const data = {
    review: { label: 'Review', icon: 'cards-outline' as const },
    topics: { label: 'Modules', icon: 'book-open-page-variant-outline' as const },
    progress: { label: 'Progress', icon: 'chart-line' as const },
  }[id];
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${data.label} tab`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        rail ? styles.railTab : styles.bottomTab,
        {
          backgroundColor: active ? colors.tealSoft : 'transparent',
          borderColor: active ? colors.teal : 'transparent',
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={active ? data.icon.replace('-outline', '') as keyof typeof MaterialCommunityIcons.glyphMap : data.icon}
        size={24}
        color={active ? colors.teal : colors.textMuted}
      />
      <Text style={[styles.tabLabel, { color: active ? colors.teal : colors.textMuted }]}>{data.label}</Text>
    </Pressable>
  );
}

function AppShell({
  tab,
  setTab,
  children,
  colors,
}: {
  tab: TabId;
  setTab: (tab: TabId) => void;
  children: React.ReactNode;
  colors: ThemeColors;
}) {
  const { width } = useWindowDimensions();
  const rail = width >= 760;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.shell, rail && styles.shellWide]}>
        {rail ? (
          <View style={[styles.rail, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.railLogo, { backgroundColor: colors.teal }]}>
              <MaterialCommunityIcons name="cards" size={24} color="#FFFFFF" />
            </View>
            {(['review', 'topics', 'progress'] as TabId[]).map((id) => (
              <TabButton key={id} id={id} active={tab === id} onPress={() => setTab(id)} colors={colors} rail />
            ))}
          </View>
        ) : null}
        <View style={styles.shellContent}>{children}</View>
        {!rail ? (
          <View style={[styles.bottomNav, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {(['review', 'topics', 'progress'] as TabId[]).map((id) => (
              <TabButton key={id} id={id} active={tab === id} onPress={() => setTab(id)} colors={colors} rail={false} />
            ))}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function ScreenHeader({
  eyebrow,
  title,
  body,
  colors,
}: {
  eyebrow: string;
  title: string;
  body: string;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.header}>
      <Text style={[styles.eyebrow, { color: colors.teal }]}>{eyebrow}</Text>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.lead, { color: colors.textMuted }]}>{body}</Text>
    </View>
  );
}

function ReviewScreen({
  state,
  colors,
  now,
  startReview,
  resumeReview,
  updateSettings,
  repair,
}: {
  state: AppState;
  colors: ThemeColors;
  now: Date;
  startReview: () => void;
  resumeReview: () => void;
  updateSettings: (patch: Partial<PersistedState['settings']>) => void;
  repair: () => void;
}) {
  const due = dueCount(cards, state.cardProgress, now);
  const reviewed = reviewedCardCount(cards, state.cardProgress);
  const unseen = cards.length - reviewed;
  const reviewsDue = Math.max(0, due - unseen);
  const hasSession = !!state.activeSession;
  const nextCards = buildReviewQueue(cards, state.cardProgress, state.settings.sessionSize, now)
    .slice(0, 3)
    .map((id) => cardById[id])
    .filter((card): card is Card => !!card);

  return (
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      testID="review-screen"
    >
      {state.storageError ? <ErrorBanner message={state.storageError} onRepair={repair} colors={colors} /> : null}
      <ScreenHeader
        eyebrow="TODAY’S REVIEW"
        title={reviewed === 0
          ? `${unseen} ${unseen === 1 ? 'card' : 'cards'} to learn`
          : reviewsDue > 0 && unseen > 0
            ? `${reviewsDue} ${reviewsDue === 1 ? 'review' : 'reviews'} due · ${unseen} new`
            : reviewsDue > 0
              ? `${reviewsDue} ${reviewsDue === 1 ? 'review' : 'reviews'} due`
              : unseen > 0
                ? `${unseen} new ${unseen === 1 ? 'card' : 'cards'} available`
                : 'You’re caught up'}
        body={reviewed > 0
          ? `You’ve reviewed ${reviewed} ${reviewed === 1 ? 'card' : 'cards'}. That history is saved; new cards have no reviews yet.`
          : 'Start anywhere. Reviews will return later based on your ratings.'}
        colors={colors}
      />

      <View style={[styles.heroCard, { backgroundColor: colors.teal }]}>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>{hasSession ? 'SESSION SAVED' : `${state.settings.sessionSize}-CARD SESSION`}</Text>
          <Text style={styles.heroTitle}>
            {hasSession ? 'Pick up where you left off.' : due > 0 ? 'Keep the class material alive.' : 'A short practice is available.'}
          </Text>
          <Text style={styles.heroBody}>
            {hasSession
              ? `Card ${(state.activeSession?.position ?? 0) + 1} of ${state.activeSession?.queue.length ?? 0} is ready.`
              : 'Recognition and production stay separate, so each skill gets an honest score.'}
          </Text>
          <AppButton
            label={hasSession ? 'Resume review' : due > 0 ? 'Start review' : 'Practise anyway'}
            onPress={hasSession ? resumeReview : startReview}
            colors={colors}
            variant="secondary"
            icon={hasSession ? 'play-circle-outline' : 'cards-outline'}
            testID="start-review"
          />
        </View>
        <StaticCardSun colors={colors} compact />
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeadingRow}>
          <View style={styles.flex}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Session length</Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>Choose a size that fits today.</Text>
          </View>
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Session length" style={styles.chipRow}>
          {([5, 10, 20] as const).map((size) => (
            <ChoiceChip
              key={size}
              label={`${size} cards`}
              selected={state.settings.sessionSize === size}
              onPress={() => updateSettings({ sessionSize: size })}
              colors={colors}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeadingRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>First in the queue</Text>
          <View style={[styles.countPill, { backgroundColor: colors.orangeSoft }]}>
            <Text style={[styles.countPillText, { color: colors.orange }]}>{due} due</Text>
          </View>
        </View>
        {nextCards.length > 0 ? nextCards.map((card, index) => {
          const topic = topicById[card.topicId]!;
          const tint = withTopicColor(topic, colors);
          return (
            <View key={card.id} style={[styles.queueRow, { borderColor: colors.border }]}>
              <View style={[styles.queueIndex, { backgroundColor: tint.soft }]}>
                <Text style={[styles.queueIndexText, { color: tint.strong }]}>{index + 1}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{topic.title}</Text>
                <Text style={[styles.body, { color: colors.textMuted }]} numberOfLines={2}>{card.prompt}</Text>
              </View>
              <View style={[styles.skillPill, { backgroundColor: colors.surfaceStrong }]}>
                <Text style={[styles.skillPillText, { color: colors.textMuted }]}>
                  {card.skill === 'production' ? 'Produce' : 'Recognise'}
                </Text>
              </View>
            </View>
          );
        }) : (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name="calendar-check-outline" size={32} color={colors.teal} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>No cards are waiting</Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>Your next scheduled cards will appear here when they are due.</Text>
          </View>
        )}
      </View>
      <View style={styles.bottomSpacer} />
    </ScrollView>
  );
}

function TopicRow({
  topic,
  colors,
  progress,
  onPress,
}: {
  topic: Topic;
  colors: ThemeColors;
  progress: number;
  onPress: () => void;
}) {
  const tint = withTopicColor(topic, colors);
  const count = cards.filter((card) => card.topicId === topic.id).length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${topic.title}. ${topic.coverage === 'gap' ? 'Coverage note' : `${count} cards`}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.topicRow,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.78 : 1 },
      ]}
    >
      <View style={[styles.topicIcon, { backgroundColor: tint.soft }]}>
        <MaterialCommunityIcons
          name={topic.coverage === 'gap' ? 'information-outline' : 'cards-outline'}
          size={24}
          color={tint.strong}
        />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.eyebrow, { color: tint.strong }]}>{topic.eyebrow.toUpperCase()}</Text>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{topic.title}</Text>
        <Text style={[styles.body, { color: colors.textMuted }]} numberOfLines={2}>{topic.description}</Text>
        {topic.coverage === 'cards' ? (
          <View style={styles.inlineTop}>
            <ProgressBar value={progress} colors={colors} label={`${Math.round(progress * 100)} percent reviewed`} accent={tint.strong} />
            <Text style={[styles.caption, { color: colors.textMuted }]}>{count} cards</Text>
          </View>
        ) : (
          <Text style={[styles.gapLabel, { color: colors.orange }]}>Metadata only · no invented cards</Text>
        )}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.textMuted} />
    </Pressable>
  );
}

function ModuleRow({
  module,
  colors,
  progress,
  onPress,
}: {
  module: StudyModule;
  colors: ThemeColors;
  progress: number;
  onPress: () => void;
}) {
  const tint = withTopicColor(module, colors);
  const count = cardsForModule(module).length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${module.course}, ${module.title}. ${count > 0 ? `${count} cards` : 'No cards yet'}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.moduleRow,
        { backgroundColor: tint.soft, borderColor: tint.strong, opacity: pressed ? 0.78 : 1 },
      ]}
    >
      <View style={[styles.moduleBadge, { backgroundColor: tint.strong }]}>
        <MaterialCommunityIcons
          name={module.status === 'next' ? 'book-plus-outline' : 'book-open-variant'}
          size={25}
          color="#FFFFFF"
        />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.eyebrow, { color: tint.strong }]}>{module.course.toUpperCase()}</Text>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{module.title}</Text>
        <Text style={[styles.body, { color: colors.textMuted }]} numberOfLines={2}>{module.description}</Text>
        {count > 0 ? (
          <View style={styles.inlineTop}>
            <ProgressBar value={progress} colors={colors} label={`${Math.round(progress * 100)} percent reviewed`} accent={tint.strong} />
            <Text style={[styles.caption, { color: colors.textMuted }]}>{count} cards</Text>
          </View>
        ) : (
          <Text style={[styles.gapLabel, { color: tint.strong }]}>NEXT · CARDS WILL APPEAR WITH NEW LESSONS</Text>
        )}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colors.textMuted} />
    </Pressable>
  );
}

function TopicsScreen({
  state,
  colors,
  openModule,
  openTopic,
  setSearch,
  setFilter,
}: {
  state: AppState;
  colors: ThemeColors;
  openModule: (moduleId: string) => void;
  openTopic: (topicId: string) => void;
  setSearch: (search: string) => void;
  setFilter: (filter: TopicFilter) => void;
}) {
  const query = state.filters.search.trim().toLowerCase();
  const visible = topics.filter((topic) => {
    const filterMatch =
      state.filters.topicFilter === 'all'
      || (state.filters.topicFilter === 'cards' && topic.coverage === 'cards')
      || (state.filters.topicFilter === 'gaps' && topic.coverage === 'gap');
    const queryMatch =
      !query
      || topic.title.toLowerCase().includes(query)
      || topic.description.toLowerCase().includes(query)
      || topic.searchTerms.some((term) => term.toLowerCase().includes(query))
      || cards.some(
        (card) =>
          card.topicId === topic.id
          && `${card.prompt} ${card.answer} ${card.searchTerms.join(' ')}`.toLowerCase().includes(query),
      );
    return filterMatch && queryMatch;
  });

  const reviewedForTopic = (topicId: string) => {
    const topicCards = cards.filter((card) => card.topicId === topicId);
    if (topicCards.length === 0) return 0;
    return topicCards.filter((card) => {
      const progress = ensureCardProgress(state.cardProgress, card.id)[card.skill];
      return progress.attempts > 0;
    }).length / topicCards.length;
  };

  const reviewedForModule = (module: StudyModule) => {
    const moduleCards = cardsForModule(module);
    if (moduleCards.length === 0) return 0;
    return moduleCards.filter((card) => {
      const progress = ensureCardProgress(state.cardProgress, card.id)[card.skill];
      return progress.attempts > 0;
    }).length / moduleCards.length;
  };

  return (
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      testID="topics-screen"
    >
      <ScreenHeader
        eyebrow="YOUR COURSE JOURNEY"
        title="Modules"
        body="Revisit each module in order, open its flashcards, or start a focused module review."
        colors={colors}
      />
      <View style={styles.section}>
        <View style={styles.sectionHeadingRow}>
          <View style={styles.flex}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Study by module</Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>From your first Beginner lessons through 2 Low Module 3.</Text>
          </View>
        </View>
        {modules.map((module) => (
          <ModuleRow
            key={module.id}
            module={module}
            colors={colors}
            progress={reviewedForModule(module)}
            onPress={() => openModule(module.id)}
          />
        ))}
      </View>
      <View style={styles.sectionHeadingRow}>
        <View style={styles.flex}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Browse by topic</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>Find the same cards by grammar or vocabulary theme.</Text>
        </View>
      </View>
      <View style={[styles.searchBox, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}>
        <MaterialCommunityIcons name="magnify" size={23} color={colors.textMuted} />
        <TextInput
          accessibilityLabel="Search topics and cards"
          placeholder="Search topics or cards"
          placeholderTextColor={colors.textMuted}
          value={state.filters.search}
          onChangeText={setSearch}
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.text }]}
          testID="topic-search"
        />
        {state.filters.search ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => setSearch('')}
            style={styles.iconTarget}
          >
            <MaterialCommunityIcons name="close-circle" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Topic coverage filter" style={styles.chipRow}>
        {([
          ['all', 'All'],
          ['cards', 'Has cards'],
          ['gaps', 'Coverage gaps'],
        ] as const).map(([filter, label]) => (
          <ChoiceChip
            key={filter}
            label={label}
            selected={state.filters.topicFilter === filter}
            onPress={() => setFilter(filter)}
            colors={colors}
          />
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.resultCount, { color: colors.textMuted }]}>
        {visible.length} {visible.length === 1 ? 'topic' : 'topics'}
      </Text>
      {visible.length > 0 ? visible.map((topic) => (
        <TopicRow
          key={topic.id}
          topic={topic}
          colors={colors}
          progress={reviewedForTopic(topic.id)}
          onPress={() => openTopic(topic.id)}
        />
      )) : (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="text-search" size={34} color={colors.indigo} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>No matching topics</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>Try another word or choose All to see the full curriculum.</Text>
          <AppButton label="Clear search and filters" onPress={() => { setSearch(''); setFilter('all'); }} colors={colors} variant="secondary" />
        </View>
      )}
      <View style={styles.bottomSpacer} />
    </ScrollView>
  );
}

function TopicDetail({
  topic,
  state,
  colors,
  goBack,
  startTopic,
}: {
  topic: Topic;
  state: AppState;
  colors: ThemeColors;
  goBack: () => void;
  startTopic: () => void;
}) {
  const topicCards = cards.filter((card) => card.topicId === topic.id);
  const tint = withTopicColor(topic, colors);
  const sourceLabels = topic.sourceIds.map((id) => sourceById[id]?.label).filter(Boolean);
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.screen} testID="topic-detail">
        <Pressable accessibilityRole="button" accessibilityLabel="Back to topics" onPress={goBack} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={25} color={colors.text} />
          <Text style={[styles.backText, { color: colors.text }]}>Topics</Text>
        </Pressable>
        <View style={[styles.topicHero, { backgroundColor: tint.soft }]}>
          <View style={[styles.topicHeroIcon, { backgroundColor: tint.strong }]}>
            <MaterialCommunityIcons name={topic.coverage === 'gap' ? 'information-outline' : 'cards-outline'} size={30} color="#FFFFFF" />
          </View>
          <Text style={[styles.eyebrow, { color: tint.strong }]}>{topic.eyebrow.toUpperCase()}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{topic.title}</Text>
          <Text style={[styles.lead, { color: colors.textMuted }]}>{topic.description}</Text>
          <View style={styles.topicMetaRow}>
            <Text style={[styles.metaStrong, { color: colors.text }]}>
              {topicCards.length > 0 ? `${topicCards.length} cards` : 'No answerable cards'}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>{sourceLabels.length} source {sourceLabels.length === 1 ? 'record' : 'records'}</Text>
          </View>
        </View>

        {topic.gapNote ? (
          <View style={[styles.gapCard, { backgroundColor: colors.orangeSoft, borderColor: colors.orange }]}>
            <MaterialCommunityIcons name="shield-check-outline" size={26} color={colors.orange} />
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Truthful coverage note</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>{topic.gapNote}</Text>
            </View>
          </View>
        ) : null}

        {topicCards.length > 0 ? (
          <>
            <AppButton
              label={`Start ${Math.min(state.settings.sessionSize, topicCards.length)}-card topic review`}
              onPress={startTopic}
              colors={colors}
              icon="play-circle-outline"
            />
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Cards in this topic</Text>
              {topicCards.map((card) => (
                <View key={card.id} style={[styles.previewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={styles.previewTop}>
                    <View style={[styles.skillPill, { backgroundColor: card.skill === 'production' ? colors.coralSoft : colors.indigoSoft }]}>
                      <Text style={[styles.skillPillText, { color: card.skill === 'production' ? colors.coral : colors.indigo }]}>
                        {card.skill === 'production' ? 'Production' : 'Recognition'}
                      </Text>
                    </View>
                    <Text style={[styles.caption, { color: colors.textMuted }]}>{card.kind.replaceAll('-', ' ')}</Text>
                  </View>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>{card.prompt}</Text>
                  <Text style={[styles.body, { color: colors.textMuted }]}>Answer: {card.answer}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name="book-lock-outline" size={34} color={colors.orange} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Waiting for readable source material</Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>This topic stays visible for curriculum coverage, but it will not enter a review queue.</Text>
          </View>
        )}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Source provenance</Text>
          {sourceLabels.map((label) => (
            <View key={label} style={styles.sourceRow}>
              <MaterialCommunityIcons name="file-document-check-outline" size={20} color={colors.teal} />
              <Text style={[styles.body, { color: colors.text }]}>{label}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ModuleDetail({
  module,
  state,
  colors,
  goBack,
  startModule,
}: {
  module: StudyModule;
  state: AppState;
  colors: ThemeColors;
  goBack: () => void;
  startModule: () => void;
}) {
  const moduleCards = cardsForModule(module);
  const tint = withTopicColor(module, colors);
  const topicCount = new Set(moduleCards.map((card) => card.topicId)).size;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.screen} testID="module-detail">
        <Pressable accessibilityRole="button" accessibilityLabel="Back to modules" onPress={goBack} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={25} color={colors.text} />
          <Text style={[styles.backText, { color: colors.text }]}>Modules</Text>
        </Pressable>
        <View style={[styles.topicHero, { backgroundColor: tint.soft }]}>
          <View style={[styles.topicHeroIcon, { backgroundColor: tint.strong }]}>
            <MaterialCommunityIcons name={module.status === 'next' ? 'book-plus-outline' : 'book-open-variant'} size={30} color="#FFFFFF" />
          </View>
          <Text style={[styles.eyebrow, { color: tint.strong }]}>{module.course.toUpperCase()}</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{module.title}</Text>
          <Text style={[styles.lead, { color: colors.textMuted }]}>{module.description}</Text>
          <View style={styles.topicMetaRow}>
            <Text style={[styles.metaStrong, { color: colors.text }]}>
              {moduleCards.length > 0 ? `${moduleCards.length} flashcards` : 'No cards yet'}
            </Text>
            {moduleCards.length > 0 ? (
              <Text style={[styles.caption, { color: colors.textMuted }]}>{topicCount} {topicCount === 1 ? 'topic' : 'topics'}</Text>
            ) : null}
          </View>
        </View>

        {module.coverageNote ? (
          <View style={[styles.gapCard, { backgroundColor: colors.indigoSoft, borderColor: colors.indigo }]}>
            <MaterialCommunityIcons name="calendar-arrow-right" size={26} color={colors.indigo} />
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Ready for what comes next</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>{module.coverageNote}</Text>
            </View>
          </View>
        ) : null}

        {moduleCards.length > 0 ? (
          <>
            <AppButton
              label={`Start ${Math.min(state.settings.sessionSize, moduleCards.length)}-card module review`}
              onPress={startModule}
              colors={colors}
              icon="play-circle-outline"
            />
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Flashcards in this module</Text>
              {moduleCards.map((card) => {
                const topic = topicById[card.topicId]!;
                return (
                  <View key={card.id} style={[styles.previewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <View style={styles.previewTop}>
                      <View style={[styles.skillPill, { backgroundColor: card.skill === 'production' ? colors.coralSoft : colors.indigoSoft }]}>
                        <Text style={[styles.skillPillText, { color: card.skill === 'production' ? colors.coral : colors.indigo }]}>
                          {card.skill === 'production' ? 'Production' : 'Recognition'}
                        </Text>
                      </View>
                      <Text style={[styles.caption, { color: colors.textMuted }]}>{topic.title}</Text>
                    </View>
                    <Text style={[styles.cardTitle, { color: colors.text }]}>{card.prompt}</Text>
                    <Text style={[styles.body, { color: colors.textMuted }]}>Answer: {card.answer}</Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
}

function MetricCard({
  label,
  value,
  note,
  colors,
  accent,
}: {
  label: string;
  value: string;
  note: string;
  colors: ThemeColors;
  accent: string;
}) {
  return (
    <View style={[styles.metricCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.eyebrow, { color: accent }]}>{label.toUpperCase()}</Text>
      <Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.caption, { color: colors.textMuted }]}>{note}</Text>
    </View>
  );
}

function ProgressScreen({
  state,
  colors,
  updateSettings,
  requestReset,
}: {
  state: AppState;
  colors: ThemeColors;
  updateSettings: (patch: Partial<PersistedState['settings']>) => void;
  requestReset: () => void;
}) {
  const score = memoryScore(state);
  const accuracy = recentAccuracy(state);
  const dates = reviewedDates(state);
  const events = Object.values(state.cardProgress).flatMap((progress) => progress.history);
  const recognition = Object.values(state.cardProgress).reduce(
    (sum, progress) => ({ attempts: sum.attempts + progress.recognition.attempts, correct: sum.correct + progress.recognition.correct }),
    { attempts: 0, correct: 0 },
  );
  const production = Object.values(state.cardProgress).reduce(
    (sum, progress) => ({ attempts: sum.attempts + progress.production.attempts, correct: sum.correct + progress.production.correct }),
    { attempts: 0, correct: 0 },
  );
  const weakTopics = topics
    .filter((topic) => topic.coverage === 'cards')
    .map((topic) => ({
      topic,
      misses: cards
        .filter((card) => card.topicId === topic.id)
        .reduce((sum, card) => sum + ensureCardProgress(state.cardProgress, card.id)[card.skill].lapses, 0),
    }))
    .filter((item) => item.misses > 0)
    .sort((left, right) => right.misses - left.misses)
    .slice(0, 3);
  const calendar = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - (13 - index));
    return date.toISOString().slice(0, 10);
  });

  return (
    <ScrollView contentContainerStyle={styles.screen} testID="progress-screen">
      <ScreenHeader
        eyebrow="LOCAL PROGRESS"
        title="Progress"
        body="Your ratings stay on this device. Recognition and production are tracked separately."
        colors={colors}
      />

      {events.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="chart-timeline-variant" size={36} color={colors.indigo} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>No review history yet</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>Complete a card to start the memory score, accuracy, weak-topic list, and review calendar.</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Memory score"
          value={score === null ? '—' : `${score}%`}
          note="A transparent blend of due-card performance and mature-card retention."
          colors={colors}
          accent={colors.teal}
        />
        <MetricCard
          label="Recent accuracy"
          value={accuracy === null ? '—' : `${accuracy}%`}
          note="Got it ratings across the latest 30 answers."
          colors={colors}
          accent={colors.coral}
        />
        <MetricCard
          label="Current streak"
          value={`${state.streak.current}`}
          note={state.streak.current === 1 ? 'review day' : 'review days'}
          colors={colors}
          accent={colors.orange}
        />
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Skill split</Text>
        <View style={[styles.skillPanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.skillStat}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Recognition</Text>
            <Text style={[styles.metricSmall, { color: colors.indigo }]}>
              {recognition.attempts ? `${Math.round((recognition.correct / recognition.attempts) * 100)}%` : 'No ratings'}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>{recognition.attempts} attempts</Text>
          </View>
          <View style={[styles.verticalRule, { backgroundColor: colors.border }]} />
          <View style={styles.skillStat}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Production</Text>
            <Text style={[styles.metricSmall, { color: colors.coral }]}>
              {production.attempts ? `${Math.round((production.correct / production.attempts) * 100)}%` : 'No ratings'}
            </Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>{production.attempts} attempts</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Last 14 days</Text>
        <View
          accessible
          accessibilityLabel={`${Object.keys(dates).length} days with review activity in the visible calendar`}
          style={styles.calendarRow}
        >
          {calendar.map((date) => {
            const count = dates[date] ?? 0;
            return (
              <View key={date} style={styles.calendarDay}>
                <View
                  style={[
                    styles.calendarSquare,
                    {
                      backgroundColor: count > 0 ? colors.lime : colors.surfaceStrong,
                      borderColor: count > 0 ? colors.lime : colors.border,
                    },
                  ]}
                >
                  {count > 0 ? <MaterialCommunityIcons name="check" size={14} color="#173B3A" /> : null}
                </View>
                <Text style={[styles.calendarLabel, { color: colors.textMuted }]}>{date.slice(8)}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Weak topics</Text>
        {weakTopics.length > 0 ? weakTopics.map(({ topic, misses }) => (
          <View key={topic.id} style={[styles.weakRow, { borderColor: colors.border }]}>
            <MaterialCommunityIcons name="refresh" size={21} color={colors.coral} />
            <Text style={[styles.bodyStrong, { color: colors.text }]}>{topic.title}</Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>{misses} {misses === 1 ? 'retry' : 'retries'}</Text>
          </View>
        )) : (
          <Text style={[styles.body, { color: colors.textMuted }]}>Weak topics appear after an Again rating.</Text>
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Settings</Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Appearance</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>Choose the app’s colour theme.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={styles.chipRow}>
            {(['system', 'light', 'dark'] as ThemePreference[]).map((theme) => (
              <ChoiceChip
                key={theme}
                label={theme[0]!.toUpperCase() + theme.slice(1)}
                selected={state.settings.theme === theme}
                onPress={() => updateSettings({ theme })}
                colors={colors}
              />
            ))}
          </View>
          <View style={[styles.settingRow, { borderColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Reduce motion</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>Use the static card-and-sun mark and skip the intro animation.</Text>
            </View>
            <Switch
              accessibilityLabel="Reduce motion"
              value={state.settings.reduceMotion}
              onValueChange={(reduceMotion) => updateSettings({ reduceMotion })}
              trackColor={{ false: colors.border, true: colors.tealSoft }}
              thumbColor={state.settings.reduceMotion ? colors.teal : colors.textMuted}
            />
          </View>
          <View style={[styles.settingRow, { borderColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Local data</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>Progress is stored only on this device. Seed cards are bundled separately.</Text>
            </View>
          </View>
          <AppButton label="Reset progress…" onPress={requestReset} colors={colors} variant="danger" icon="delete-outline" />
        </View>
      </View>
      <View style={styles.bottomSpacer} />
    </ScrollView>
  );
}

function RatingButton({
  rating,
  colors,
  onPress,
}: {
  rating: Rating;
  colors: ThemeColors;
  onPress: () => void;
}) {
  const detail = {
    again: { label: 'Again', note: 'Later this session', icon: 'refresh' as const, color: colors.coral, soft: colors.coralSoft },
    hard: { label: 'Hard', note: 'Review tomorrow', icon: 'progress-clock' as const, color: colors.orange, soft: colors.orangeSoft },
    'got-it': { label: 'Got it', note: 'Grow the interval', icon: 'check-circle-outline' as const, color: colors.teal, soft: colors.tealSoft },
  }[rating];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${detail.label}. ${detail.note}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.ratingButton,
        { backgroundColor: detail.soft, borderColor: detail.color, opacity: pressed ? 0.76 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={detail.icon} size={23} color={detail.color} />
      <Text style={[styles.ratingLabel, { color: detail.color }]}>{detail.label}</Text>
      <Text style={[styles.ratingNote, { color: colors.textMuted }]}>{detail.note}</Text>
    </Pressable>
  );
}

function SessionSummary({
  session,
  colors,
  finish,
  retryWeak,
}: {
  session: ActiveSession;
  colors: ThemeColors;
  finish: () => void;
  retryWeak: () => void;
}) {
  const counts = {
    again: session.results.filter((result) => result.rating === 'again').length,
    hard: session.results.filter((result) => result.rating === 'hard').length,
    got: session.results.filter((result) => result.rating === 'got-it').length,
  };
  const weak = session.results.filter((result) => result.rating !== 'got-it').length;
  const score = session.results.length
    ? Math.round(((counts.got + counts.hard * 0.5) / session.results.length) * 100)
    : 0;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.screen, styles.summaryScreen]} testID="session-summary">
        <View style={[styles.summaryIcon, { backgroundColor: colors.tealSoft }]}>
          <MaterialCommunityIcons name="check-decagram-outline" size={48} color={colors.teal} />
        </View>
        <Text style={[styles.eyebrow, { color: colors.teal }]}>SESSION COMPLETE</Text>
        <Text accessibilityRole="header" style={[styles.title, styles.centerText, { color: colors.text }]}>Review settled</Text>
        <Text style={[styles.lead, styles.centerText, { color: colors.textMuted }]}>
          Your ratings are saved. Cards marked Again return sooner; Hard cards are due tomorrow.
        </Text>
        <View style={[styles.summaryScore, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.metricValue, { color: colors.text }]}>{score}%</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>Session performance</Text>
          <ProgressBar value={score / 100} colors={colors} label={`Session performance ${score} percent`} />
        </View>
        <View style={styles.summaryCounts}>
          <MetricCard label="Again" value={`${counts.again}`} note="same-session retries" colors={colors} accent={colors.coral} />
          <MetricCard label="Hard" value={`${counts.hard}`} note="due tomorrow" colors={colors} accent={colors.orange} />
          <MetricCard label="Got it" value={`${counts.got}`} note="intervals grown" colors={colors} accent={colors.teal} />
        </View>
        {weak > 0 ? (
          <AppButton label={`Retry ${weak} weak ${weak === 1 ? 'card' : 'cards'}`} onPress={retryWeak} colors={colors} icon="refresh" />
        ) : null}
        <AppButton label="Back to Review" onPress={finish} colors={colors} variant="secondary" />
      </ScrollView>
    </SafeAreaView>
  );
}

function StudySession({
  state,
  colors,
  reduceMotion,
  close,
  reveal,
  rate,
  finish,
  retryWeak,
}: {
  state: AppState;
  colors: ThemeColors;
  reduceMotion: boolean;
  close: () => void;
  reveal: () => void;
  rate: (rating: Rating) => void;
  finish: () => void;
  retryWeak: () => void;
}) {
  const session = state.activeSession!;
  const [feedback, setFeedback] = useState<Rating | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  if (session.position >= session.queue.length) {
    return <SessionSummary session={session} colors={colors} finish={finish} retryWeak={retryWeak} />;
  }

  const card = cardById[session.queue[session.position]!]!;
  const topic = topicById[card.topicId]!;
  const source = sourceById[card.sourceId]!;
  const tint = withTopicColor(topic, colors);
  const progress = (session.position + 1) / session.queue.length;

  const handleRate = (rating: Rating) => {
    if (feedback) return;
    setFeedback(rating);
    rate(rating);
    feedbackTimer.current = setTimeout(() => setFeedback(null), reduceMotion ? 350 : 620);
  };

  const feedbackCopy = feedback
    ? {
      again: 'Again saved · this card returns later in the session.',
      hard: 'Hard saved · this skill is due tomorrow.',
      'got-it': 'Got it saved · the interval has grown.',
    }[feedback]
    : null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.studyScreen} testID="study-session">
          <View style={styles.studyHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close study session"
              accessibilityHint="Your position will be saved"
              onPress={close}
              style={[styles.closeButton, { backgroundColor: colors.surfaceStrong, borderColor: colors.border }]}
            >
              <MaterialCommunityIcons name="close" size={26} color={colors.text} />
            </Pressable>
            <View style={styles.studyProgress}>
              <Text style={[styles.bodyStrong, { color: colors.text }]}>Card {session.position + 1} of {session.queue.length}</Text>
              <ProgressBar value={progress} colors={colors} label={`Card ${session.position + 1} of ${session.queue.length}`} />
            </View>
            <View style={[styles.skillPill, { backgroundColor: card.skill === 'production' ? colors.coralSoft : colors.indigoSoft }]}>
              <Text style={[styles.skillPillText, { color: card.skill === 'production' ? colors.coral : colors.indigo }]}>
                {card.skill === 'production' ? 'Produce' : 'Recognise'}
              </Text>
            </View>
          </View>

          <View style={styles.studyMeta}>
            <View style={[styles.topicDot, { backgroundColor: tint.strong }]} />
            <Text style={[styles.eyebrow, { color: tint.strong }]}>{topic.title.toUpperCase()}</Text>
            <Text style={[styles.caption, { color: colors.textMuted }]}>· {card.kind.replaceAll('-', ' ')}</Text>
          </View>

          <View
            accessible
            accessibilityLabel={session.revealed ? `Question: ${card.prompt}. Answer: ${card.answer}` : `Question: ${card.prompt}`}
            style={[
              styles.studyCard,
              {
                backgroundColor: session.revealed ? colors.surfaceStrong : tint.strong,
                borderColor: session.revealed ? tint.strong : tint.strong,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Text style={[styles.studyLabel, { color: session.revealed ? tint.strong : 'rgba(255,255,255,0.76)' }]}>
              {session.revealed ? 'ANSWER' : 'YOUR PROMPT'}
            </Text>
            <Text
              style={[
                styles.prompt,
                { color: session.revealed ? colors.text : '#FFFFFF' },
              ]}
            >
              {card.prompt}
            </Text>
            {session.revealed ? (
              <View style={[styles.answerBlock, { borderColor: colors.border }]}>
                <Text style={[styles.answer, { color: colors.text }]}>{card.answer}</Text>
                <Text style={[styles.answerSupport, { color: colors.textMuted }]}>{card.support}</Text>
                <View style={styles.sourceBadge}>
                  <MaterialCommunityIcons name="file-document-check-outline" size={18} color={colors.teal} />
                  <Text style={[styles.sourceText, { color: colors.textMuted }]}>
                    {source.lesson ? `${source.lesson} · ` : ''}{source.label}
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.thinkCopy}>Think first. There is no time limit.</Text>
            )}
          </View>

          {feedbackCopy ? (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              style={[styles.feedbackBanner, { backgroundColor: colors.tealSoft, borderColor: colors.teal }]}
              testID="rating-feedback"
            >
              <MaterialCommunityIcons name="content-save-check-outline" size={23} color={colors.teal} />
              <Text style={[styles.bodyStrong, { color: colors.text }]}>{feedbackCopy}</Text>
            </View>
          ) : null}

          {!session.revealed ? (
            <AppButton
              label="Show answer"
              onPress={reveal}
              colors={colors}
              icon="eye-outline"
              accessibilityHint="Reveals the answer and rating choices"
              testID="show-answer"
            />
          ) : (
            <View>
              <Text style={[styles.ratingQuestion, { color: colors.text }]}>How did this answer feel?</Text>
              <View style={styles.ratingRow}>
                <RatingButton rating="again" colors={colors} onPress={() => handleRate('again')} />
                <RatingButton rating="hard" colors={colors} onPress={() => handleRate('hard')} />
                <RatingButton rating="got-it" colors={colors} onPress={() => handleRate('got-it')} />
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ResetModal({
  visible,
  colors,
  cancel,
  confirm,
}: {
  visible: boolean;
  colors: ThemeColors;
  cancel: () => void;
  confirm: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
      <View style={styles.modalScrim}>
        <View accessibilityViewIsModal style={[styles.modalCard, { backgroundColor: colors.surfaceStrong }]}>
          <View style={[styles.modalIcon, { backgroundColor: colors.coralSoft }]}>
            <MaterialCommunityIcons name="delete-alert-outline" size={30} color={colors.danger} />
          </View>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>Reset all progress?</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            This deletes ratings, card history, streak, saved session, filters, and settings from this device. The bundled seed cards stay available.
          </Text>
          <View style={styles.modalActions}>
            <AppButton label="Cancel" onPress={cancel} colors={colors} variant="secondary" />
            <AppButton label="Reset progress" onPress={confirm} colors={colors} variant="danger" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function App() {
  const systemScheme = useColorScheme();
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  const [state, setState] = useState<AppState>({ ...seed, hydrated: false, storageError: null });
  const [tab, setTab] = useState<TabId>('review');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [resetVisible, setResetVisible] = useState(false);
  const saveStateQueued = useMemo(() => createQueuedStateSaver(STORE), []);

  useEffect(() => {
    let mounted = true;
    loadState(STORE, cards).then(({ state: loaded, error }) => {
      if (!mounted) return;
      if (EVIDENCE_MODE === 'intro') {
        setState(toAppState({ ...createSeedState(cards), introSeen: false }, null));
      } else if (EVIDENCE_MODE === 'error') {
        setState(toAppState({ ...createSeedState(cards), introSeen: true }, 'Saved JSON is incomplete and could not be decoded.'));
      } else if (EVIDENCE_MODE === 'no-due') {
        const future = '2099-01-01T00:00:00.000Z';
        const noDueProgress = Object.fromEntries(
          Object.entries(loaded.cardProgress).map(([id, progress]) => [
            id,
            {
              ...progress,
              recognition: { ...progress.recognition, dueAt: future },
              production: { ...progress.production, dueAt: future },
            },
          ]),
        );
        setState(toAppState({ ...loaded, introSeen: true, cardProgress: noDueProgress }, null));
      } else if (EVIDENCE_MODE === 'dark') {
        setState(toAppState({ ...loaded, introSeen: true, settings: { ...loaded.settings, theme: 'dark' } }, error));
      } else if (EVIDENCE_MODE === 'reduced') {
        setState(toAppState({ ...loaded, introSeen: true, settings: { ...loaded.settings, reduceMotion: true } }, error));
      } else {
        setState(toAppState(loaded, error));
      }
    });
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setSystemReduceMotion(enabled);
    });
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduceMotion);
    return () => {
      mounted = false;
      listener.remove();
    };
  }, []);

  useEffect(() => {
    if (!state.hydrated || state.storageError) return;
    saveStateQueued(persisted(state)).catch(() => {
      setState((current) => ({ ...current, storageError: 'The latest progress could not be saved.' }));
    });
  }, [saveStateQueued, state]);

  useEffect(() => {
    const subscription = NativeAppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && state.hydrated && !state.storageError) {
        saveStateQueued(persisted(state)).catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [saveStateQueued, state]);

  const dark =
    state.settings.theme === 'dark'
    || (state.settings.theme === 'system' && (systemScheme ?? Appearance.getColorScheme()) === 'dark');
  const colors = dark ? darkColors : lightColors;
  const reduceMotion = systemReduceMotion || state.settings.reduceMotion;

  const updateState = useCallback((updater: (current: AppState) => AppState) => {
    setState(updater);
  }, []);

  const updateSettings = (patch: Partial<PersistedState['settings']>) => {
    updateState((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  };

  const repair = async () => {
    const repaired = createSeedState(cards);
    await saveStateQueued(repaired);
    setState(toAppState(repaired, null));
    setTab('review');
    setTopicId(null);
    setModuleId(null);
    setSessionOpen(false);
  };

  const start = (selectedTopicId?: string, explicitQueue?: string[]) => {
    const now = new Date();
    const queue = explicitQueue ?? buildReviewQueue(
      cards,
      state.cardProgress,
      state.settings.sessionSize,
      now,
      selectedTopicId,
    );
    if (queue.length === 0) {
      Alert.alert('No cards in this topic', 'This coverage note has no answerable cards.');
      return;
    }
    updateState((current) => ({
      ...current,
      activeSession: createSession(queue, current.settings.sessionSize, now, selectedTopicId),
    }));
    setSessionOpen(true);
  };

  const reveal = () => {
    updateState((current) => current.activeSession
      ? { ...current, activeSession: { ...current.activeSession, revealed: true } }
      : current);
  };

  const rate = (rating: Rating) => {
    const now = new Date();
    updateState((current) => {
      const session = current.activeSession;
      if (!session || session.position >= session.queue.length || !session.revealed) return current;
      const cardId = session.queue[session.position]!;
      const card = cardById[cardId]!;
      const scheduled = scheduleRating(
        ensureCardProgress(current.cardProgress, cardId),
        card.skill,
        rating,
        now,
      );
      const queue = [...session.queue];
      const retryCounts = { ...session.retryCounts };
      if (rating === 'again' && (retryCounts[cardId] ?? 0) < 1) {
        retryCounts[cardId] = (retryCounts[cardId] ?? 0) + 1;
        queue.splice(Math.min(session.position + 3, queue.length), 0, cardId);
      }
      return {
        ...current,
        cardProgress: { ...current.cardProgress, [cardId]: scheduled.next },
        streak: updateStreak(current.streak, now),
        activeSession: {
          ...session,
          queue,
          position: session.position + 1,
          revealed: false,
          retryCounts,
          results: [...session.results, { cardId, rating, skill: card.skill, at: now.toISOString() }],
        },
      };
    });
  };

  const finishSession = () => {
    updateState((current) => ({ ...current, activeSession: null }));
    setSessionOpen(false);
    setTab('review');
  };

  const retryWeak = () => {
    const currentSession = state.activeSession;
    if (!currentSession) return;
    const queue = [...new Set(
      currentSession.results.filter((result) => result.rating !== 'got-it').map((result) => result.cardId),
    )];
    if (queue.length === 0) return;
    start(currentSession.topicId, queue);
  };

  const completeIntro = useCallback(() => {
    setState((current) => ({ ...current, introSeen: true }));
  }, []);

  if (!state.hydrated) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={[styles.loading, { backgroundColor: colors.background }]}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={[styles.body, { color: colors.textMuted }]}>Loading the bundled curriculum…</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!state.introSeen && !reduceMotion) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <Intro colors={colors} onDone={completeIntro} />
      </SafeAreaProvider>
    );
  }

  if (sessionOpen && state.activeSession) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <StudySession
          state={state}
          colors={colors}
          reduceMotion={reduceMotion}
          close={() => setSessionOpen(false)}
          reveal={reveal}
          rate={rate}
          finish={finishSession}
          retryWeak={retryWeak}
        />
      </SafeAreaProvider>
    );
  }

  const selectedTopic = topicId ? topicById[topicId] : null;
  if (selectedTopic) {
    return (
      <SafeAreaProvider>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <TopicDetail
          topic={selectedTopic}
          state={state}
          colors={colors}
          goBack={() => setTopicId(null)}
          startTopic={() => start(selectedTopic.id)}
        />
      </SafeAreaProvider>
    );
  }

  const selectedModule = moduleId ? moduleById[moduleId] : null;
  if (selectedModule) {
    const moduleCards = cardsForModule(selectedModule);
    return (
      <SafeAreaProvider>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
        <ModuleDetail
          module={selectedModule}
          state={state}
          colors={colors}
          goBack={() => setModuleId(null)}
          startModule={() => start(
            undefined,
            buildReviewQueue(moduleCards, state.cardProgress, state.settings.sessionSize, new Date()),
          )}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={colors.background} />
      <AppShell tab={tab} setTab={setTab} colors={colors}>
        {tab === 'review' ? (
          <ReviewScreen
            state={state}
            colors={colors}
            now={new Date()}
            startReview={() => start()}
            resumeReview={() => setSessionOpen(true)}
            updateSettings={updateSettings}
            repair={repair}
          />
        ) : tab === 'topics' ? (
          <TopicsScreen
            state={state}
            colors={colors}
            openModule={setModuleId}
            openTopic={setTopicId}
            setSearch={(search) => updateState((current) => ({ ...current, filters: { ...current.filters, search } }))}
            setFilter={(topicFilter) => updateState((current) => ({ ...current, filters: { ...current.filters, topicFilter } }))}
          />
        ) : (
          <ProgressScreen
            state={state}
            colors={colors}
            updateSettings={updateSettings}
            requestReset={() => setResetVisible(true)}
          />
        )}
      </AppShell>
      <ResetModal
        visible={resetVisible}
        colors={colors}
        cancel={() => setResetVisible(false)}
        confirm={() => {
          setResetVisible(false);
          repair().catch(() => undefined);
        }}
      />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  shell: { flex: 1 },
  shellWide: { flexDirection: 'row' },
  shellContent: { flex: 1 },
  rail: {
    width: 104,
    borderRightWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.lg,
    gap: spacing.sm,
    alignItems: 'stretch',
  },
  railLogo: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  railTab: {
    minHeight: 70,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
  },
  bottomNav: {
    minHeight: 72,
    borderTopWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: spacing.sm,
    paddingBottom: Platform.OS === 'android' ? spacing.sm : 0,
  },
  bottomTab: {
    flex: 1,
    minHeight: 64,
    margin: spacing.xs,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: { fontSize: 12, fontWeight: '700' },
  screen: {
    width: '100%',
    maxWidth: 820,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    gap: spacing.lg,
  },
  bottomSpacer: { height: spacing.xxl },
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.8 },
  lead: { fontSize: 17, lineHeight: 25 },
  body: { fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  caption: { fontSize: 12, lineHeight: 17 },
  cardTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  sectionTitle: { fontSize: 21, lineHeight: 28, fontWeight: '800' },
  section: { gap: spacing.md, marginTop: spacing.sm },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  button: {
    minHeight: 52,
    minWidth: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  progressTrack: { height: 8, borderRadius: 999, overflow: 'hidden', flex: 1, minWidth: 70 },
  progressFill: { height: '100%', borderRadius: 999 },
  heroCard: {
    borderRadius: 28,
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    overflow: 'hidden',
  },
  heroCopy: { flex: 1, gap: spacing.md, minWidth: 190, zIndex: 2 },
  heroEyebrow: { color: 'rgba(255,255,255,0.74)', fontSize: 12, fontWeight: '800', letterSpacing: 0.7 },
  heroTitle: { color: '#FFFFFF', fontSize: 25, lineHeight: 31, fontWeight: '800', letterSpacing: -0.4 },
  heroBody: { color: 'rgba(255,255,255,0.82)', fontSize: 15, lineHeight: 22 },
  staticMark: { position: 'relative', alignSelf: 'center', flexShrink: 0 },
  staticSun: { position: 'absolute' },
  staticCard: { position: 'absolute', justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 12 },
  markDot: { width: 12, height: 12, borderRadius: 6 },
  markLine: { height: 8, borderRadius: 4, opacity: 0.84 },
  countPill: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 999 },
  countPillText: { fontSize: 13, fontWeight: '800' },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, paddingVertical: spacing.md },
  queueIndex: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  queueIndexText: { fontSize: 15, fontWeight: '800' },
  skillPill: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: 999, flexShrink: 0 },
  skillPillText: { fontSize: 11, fontWeight: '800' },
  emptyCard: { borderRadius: 22, borderWidth: 1, borderStyle: 'dashed', padding: spacing.xl, gap: spacing.md, alignItems: 'flex-start' },
  inlineTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  errorBanner: { borderRadius: 20, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', gap: spacing.md },
  intro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  lottie: { width: 300, height: 300 },
  introTitle: { fontSize: 36, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  introCopy: { fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: spacing.sm },
  skipButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md },
  linkText: { fontSize: 15, fontWeight: '800' },
  searchBox: { minHeight: 54, borderRadius: 17, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.md },
  searchInput: { flex: 1, minHeight: 52, fontSize: 16, paddingHorizontal: spacing.sm },
  iconTarget: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  resultCount: { marginTop: -spacing.sm, fontWeight: '700' },
  topicRow: { borderRadius: 22, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  topicIcon: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  moduleRow: { borderRadius: 22, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  moduleBadge: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  gapLabel: { fontSize: 12, fontWeight: '800', marginTop: spacing.sm },
  backButton: { minHeight: 48, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.md },
  backText: { fontSize: 16, fontWeight: '800' },
  topicHero: { borderRadius: 28, padding: spacing.xl, gap: spacing.sm },
  topicHeroIcon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  topicMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, flexWrap: 'wrap', marginTop: spacing.md },
  metaStrong: { fontSize: 15, fontWeight: '800' },
  gapCard: { borderRadius: 20, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', gap: spacing.md },
  previewCard: { borderRadius: 18, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  previewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metricCard: { minWidth: 180, flex: 1, borderRadius: 20, borderWidth: 1, padding: spacing.lg, gap: spacing.xs },
  metricValue: { fontSize: 36, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  skillPanel: { borderRadius: 20, borderWidth: 1, padding: spacing.lg, flexDirection: 'row', gap: spacing.lg },
  skillStat: { flex: 1, gap: spacing.xs },
  verticalRule: { width: 1 },
  metricSmall: { fontSize: 24, lineHeight: 30, fontWeight: '800' },
  calendarRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  calendarDay: { alignItems: 'center', gap: 4 },
  calendarSquare: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  calendarLabel: { fontSize: 10 },
  weakRow: { minHeight: 50, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  settingsCard: { borderRadius: 22, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  settingRow: { borderTopWidth: 1, paddingTop: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  studyScreen: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
    flexGrow: 1,
  },
  studyHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  closeButton: { width: 50, height: 50, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  studyProgress: { flex: 1, gap: spacing.sm },
  studyMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  topicDot: { width: 10, height: 10, borderRadius: 5 },
  studyCard: {
    minHeight: 350,
    borderRadius: 30,
    borderWidth: 1,
    padding: spacing.xl,
    justifyContent: 'space-between',
    gap: spacing.xl,
    elevation: 4,
    shadowOpacity: 0.13,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  studyLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 1.1 },
  prompt: { fontSize: 30, lineHeight: 42, fontWeight: '800', letterSpacing: -0.4 },
  thinkCopy: { color: 'rgba(255,255,255,0.72)', fontSize: 15, lineHeight: 22 },
  answerBlock: { borderTopWidth: 1, paddingTop: spacing.xl, gap: spacing.md },
  answer: { fontSize: 27, lineHeight: 38, fontWeight: '800' },
  answerSupport: { fontSize: 16, lineHeight: 24 },
  sourceBadge: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  sourceText: { fontSize: 12, lineHeight: 17, flex: 1 },
  ratingQuestion: { fontSize: 18, lineHeight: 24, fontWeight: '800', marginBottom: spacing.md },
  ratingRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  ratingButton: { minHeight: 86, minWidth: 104, flex: 1, borderRadius: 18, borderWidth: 1, padding: spacing.md, alignItems: 'center', justifyContent: 'center', gap: 2 },
  ratingLabel: { fontSize: 16, lineHeight: 21, fontWeight: '900' },
  ratingNote: { fontSize: 10, lineHeight: 14, textAlign: 'center' },
  feedbackBanner: { borderRadius: 17, borderWidth: 1, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryScreen: { alignItems: 'center', paddingTop: spacing.huge },
  summaryIcon: { width: 92, height: 92, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  summaryScore: { width: '100%', maxWidth: 430, borderRadius: 24, borderWidth: 1, padding: spacing.xl, alignItems: 'center', gap: spacing.sm },
  summaryCounts: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  modalScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  modalCard: { width: '100%', maxWidth: 500, borderRadius: 26, padding: spacing.xl, gap: spacing.lg },
  modalIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  modalActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm },
});
