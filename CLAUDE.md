# Workout app for two

@AGENTS.md

Phone-first PWA: open it at the gym, see today's workout, log sets in a couple of taps, get told
what weight to use next.

**Current milestone: 1 (setup and mic test).** Built, waiting on the gym test. Don't start
Milestone 2 without the user's go-ahead.

## Commands

- `npm run dev`, `npm run build`
- `npm run typecheck`, `npm run lint`, `npm test`
- `npm run icons` redraws the app icons

## Stack

Next.js 16 App Router (`proxy.ts`, not `middleware.ts`), strict TypeScript, Tailwind 4, Supabase
(Postgres and Auth), Zod, `@google/genai`, Vitest, Vercel Hobby. Dexie arrives in Milestone 2 and
Recharts in Milestone 3.

## Hard rules

- Everything stays free. No paid services.
- Logging a set never depends on AI or signal.
- Weight suggestions are plain code, not AI.
- AI never saves or changes anything until the user confirms.
- `GEMINI_API_KEY` is server-only. No Supabase service role key anywhere; RLS does access control.
- Every AI route checks for a signed-in user first.
- Never send names, emails or user ids to Gemini. Never store or log audio or transcripts.
- All Gemini calls live in `lib/ai/index.ts`: one attempt, no retries.
- Never ask for secrets in chat. They go in `.env.local` and Vercel.

## Database

- `supabase/migrations/` is the source of truth. The first one is a copy of `workout_schema.sql`.
  Don't edit it; put changes in a new migration and explain why.
- Weights are lb. Negative means assistance: show -40 as "40 lb assist".
- `rir` 4 means "4 or more", null means skipped.
- Always send the user's local date for `logged_on`.
- Check-ins, pain notes, bodyweight, protein and AI reviews stay private from the crew.

## iPhone

- Email and password login only. Timers store an end timestamp.
- Open the mic only from a tap and stop all tracks after each clip. No SpeechRecognition.
- Tap targets 48px or more, inputs 16px or more, respect safe areas.

## Workflow

One milestone at a time: short plan, build, then typecheck, lint, tests and production build,
commit, stop, and list what to test on the phone.
