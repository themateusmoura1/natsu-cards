# Natsu Cards

A flashcard app I built to practise Japanese between classes.

I take a weekly Japanese class. The cards follow what we cover there: vocabulary, kana, grammar points like giving and receiving, telling the time and making plans. There are 144 cards grouped into modules, so I can review one lesson at a time.

Each card has a type (recognition, production, reading or grammar choice) and a short note on why it's there. Review is simple spaced repetition: miss a card and it comes back in five minutes, get it and the gap grows. New cards and due reviews are kept apart, so a big lesson doesn't bury what's due today.

The card notes point at my own class notes. Those notes aren't in this repo.

## How it was built

My builder agent Takumi wrote the app through [AppForge](https://github.com/themateusmoura1/app-forge), and a separate reviewer agent checked each version before it reached me. I set the scope, the curriculum and the acceptance checks.

## Run it

Expo SDK 54, runs in Expo Go.

```bash
npm install
npx expo start
```

## Checks

```bash
npm run check
```

That validates the card content, runs the scheduler and persistence tests and type checks the app.
