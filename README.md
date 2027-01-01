<div align="center">

# Workout

A gym tracker that works without signal. Log a set in two taps.

**[Watch the demo](https://www.youtube.com/watch?v=9DSXm5MzP88)** &nbsp;·&nbsp; **[Try it, no account needed](https://workout-app-ebon-ten.vercel.app/guest)**

<a href="https://www.youtube.com/watch?v=9DSXm5MzP88"><img src="docs/screens.png" alt="Today's workout, logging a set, the muscle map and the crew streak"></a>

</div>

## Features

- **Offline first**: Sets save on your phone and sync when you have signal
- **Next weight**: Worked out from your past sets and how hard they felt
- **Fast logging**: Tap, type or talk. You confirm before AI saves anything
- **Progress**: Muscle map, lift charts, PRs and weekly sets
- **Crews**: See a friend's lifts and keep a streak together
- **AI coach**: Weekly reviews and questions about your training
- **Also**: protein tracking, seven splits and exercise swaps

## Built with

Next.js, React, TypeScript, Tailwind, Supabase, Dexie, Gemini and Vitest

## Run it locally

1. Create a Supabase project and run the files in `supabase/migrations/` in order.
2. Copy `.env.example` to `.env.local` and fill it in.
3. Start it:

```bash
npm install
npm run dev
```

For sign-ups, turn on new users and turn off "Confirm email" in Supabase. AI is limited to accounts made
before the last migration and their crews.

Run the checks with:

```bash
npm run typecheck && npm run lint && npm test
```
