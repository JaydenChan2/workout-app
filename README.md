# Workout

A phone-first gym tracker. Open it, see today's workout, and log each set in two taps.

**[Try it without an account](https://workout-app-ebon-ten.vercel.app/guest)**

[![Watch the demo](docs/demo.jpg)](docs/demo.mp4)

## Features

- **Works offline.** Sets save on your phone and sync when you have signal.
- **Suggests your next weight** from your past sets and how hard they felt.
- **Logs by tap, text or voice.** Nothing from AI saves until you confirm.
- **Shows your progress:** muscle map, lift charts, PRs and weekly sets.
- **Crews:** see a friend's lifts and keep a shared streak.
- **AI coach:** weekly reviews and questions about your training.
- **Protein tracking**, seven splits, and exercise swaps.

## Stack

Next.js, React, TypeScript, Tailwind, Supabase (Postgres and Auth), Dexie (IndexedDB), Gemini, Vitest

## Run it locally

1. Create a Supabase project and run the files in `supabase/migrations/` in order.
2. Copy `.env.example` to `.env.local` and fill it in.
3. Start it:

```bash
npm install
npm run dev
```

To allow sign-ups, turn on new users and turn off "Confirm email" in Supabase's Auth settings.

Only accounts made before the last migration, and people in their crews, can use AI. Everything else
works without it.

## Checks

```bash
npm run typecheck
npm run lint
npm test
```
