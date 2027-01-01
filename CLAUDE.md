# Workout app for two

@AGENTS.md

Phone-first PWA: open it at the gym, see today's workout, log sets in a couple of taps, get told
what weight to use next.

**All 7 milestones are built.** Milestone 7 (AI coach) is waiting on the user's phone test. Don't add
features without the user's go-ahead.

## Commands

- `npm run dev`, `npm run build`
- `npm run typecheck`, `npm run lint`, `npm test`
- `npm run icons` redraws the app icons

## Stack

Next.js 16 App Router (`proxy.ts`, not `middleware.ts`), strict TypeScript, Tailwind 4, Supabase
(Postgres and Auth), Dexie, Zod, `@google/genai`, Recharts, Vitest, Vercel Hobby.

## How offline works

- `/` is one client app (`app/_app/`). Its screens live in the URL hash, so moving between them never
  needs the network. `/login` is a separate page that needs signal.
- `public/sw.js` caches only the app shell, and swaps in a new version once all its files are saved.
  An update shows up the second time the app is opened.
- Every change goes through `lib/db/actions.ts`, which saves to Dexie and queues it in `outbox` in one
  transaction. `lib/sync/engine.ts` sends workouts, then check-ins, then sets, then the rest, as upserts.
- Local databases are per user. Never push one user's rows into another account.

## Guest version

- `/guest` is the same app with no account, for anyone. `proxy.ts` lets it through and it never calls
  Supabase: `lib/guest/remote.ts` stands in for it, and everything stays in the `workout-guest` database.
- First opening asks for a name and protein target (`setup.tsx`). Accounts see it while the name is still
  the database's "New lifter".
- No AI and no crew. Check `ai` from `useSession()` before showing anything with AI, and `guest` before anything with a crew. The AI
  routes refuse signed-out requests regardless.
- `lib/guest/catalog.json` is a copy of the exercises and splits. After changing those in Supabase with a
  migration, update it too. Its test compares it with the migrations.

## Accounts

- Anyone can sign up on `/login`. This needs two Supabase settings: new sign-ups on, "Confirm email" off,
  since the free plan can't email people outside the project. It also means no password resets by email.
- Signing up doesn't give AI. `can_use_ai()` in the database allows the accounts in `private.ai_accounts`
  and their crews. Every AI route calls `refuseAi()` first, and the app hides AI when `ai` from
  `useSession()` is false.

## Weight suggestions and progress

- All suggestion rules live in `lib/progression.ts`: pure, no AI, every rule tested. Agreed details:
  the first time on a barbell lift starts at the 45 lb bar (`barWeight`), going lighter always moves at least one step, two misses only count at the same working weight, and
  sets below the working weight block an increase.
- A past session is judged against its own saved `workouts.plan`, not today's plan.
- `lib/progress.ts` works out 1RM, PRs, hard sets, bodyweight average and the lighter week note.
- `lib/muscle-stats.ts` drives the "Muscles worked" map. Shades are fixed ranges
  (`SHADE_STEPS`), never relative, and a month or more uses the weekly average. Hard sets are shown out of 10.
  "You've grown" is the average change in estimated 1RM, never volume, so extra sets don't look like growth.
- `completion` in `lib/workout/plan.ts` says how much of a workout got done. One saved partway shows a ring
  instead of a check, still counts as a training day, and can be reopened the same day.
- Deleting the last set of a finished workout deletes the workout.
- Charts must work offline, so import Recharts normally. A lazy chunk wouldn't be in the cached shell.

## Typed logging

- `lib/logging/parse.ts` reads common phrases with no network. When it isn't sure,
  `lib/logging/read.ts` makes one request to `/api/ai/parse-text`.
- If that fails, the confirm card opens with whatever our own parser understood.
- Exercises match by exact name, alias, part of the name, then close spelling. A tie means ask.
- Nothing saves before the confirm card. "Rough" is a note, never a rating. A weight given in plates
  is left blank.
- `set_logs.note` is visible to the crew.
- Add new phrases to `lib/logging/phrases.test.ts`.

## Voice logging

- Tap to start, tap to stop. The clip goes to `/api/ai/parse-audio` with today's exercises and the one
  on screen, then to the same confirm card as typing (`confirm-sheet.tsx`).
- Gemini only reports what was said. "Up 5" comes back as `change: 5` and `lib/logging/draft.ts` does
  the sum from that exercise's last set today, which is never sent.
- "Up 5" on an assisted set is ambiguous, so the weight is left blank.
- An exercise outside today's workout is suggested, never picked.

## AI coach

- `lib/coach/facts.ts` works out every number. `lib/coach/schema.ts` is the full list of what Google
  gets. Never add names, bodyweight, check-ins, pain notes or set notes to it.
- One review per finished week, saved with the numbers it was based on. The route returns the saved one
  instead of asking again.
- Reviews and questions use `GEMINI_REVIEW_MODEL`, which is slower and has a small daily limit. Swaps use
  `GEMINI_LOGGING_MODEL`.
- Swap picks are limited to our own exercises, in code. `swapOptions` lists up to 4 without AI: same
  `swap_group`, then same main muscle. A test checks every exercise on every day has at least 3.
- `lib/coach/sample.ts` is a made-up review, labelled as one, shown until there's a real one.
- If someone mentions pain, `PainAdvice` is shown in our own words and swap reasons are hidden.

## Food and crew

- Protein only, no calorie tracking. The target lives in `protein_targets`, not `profiles`, because
  the crew can read profiles. Never use `profiles.protein_target_g`.
- `protein_logs` ids are time-ordered (`timeOrderedId`), since the table has no time column.
- The Crew tab reads only profiles, workouts and sets, and keeps the last copy in `meta.crew`.
- Crews are joined with a code that works once (`crew_code`, `join_crew` and `leave_crew` in the database).
  Those functions are the only way `crew_id` changes. An invite link only fills the code in, never joins.
- `lib/crew.ts` works out the shared streak: weeks run Monday to Sunday, two workouts in a day are one
  day, each week uses the split trained that week, and the current week can't break the streak.
- Never reward training past the split's minimum.

## Look and navigation

- Modelled on the black and silver "Quant assistant" design the user picked. Never use its logo or images.
- No colour except `danger` and the `heat` steps on the muscle map: `accent` is white, for the main button (`primary`), a selected choice, progress
  and worked muscles. Other buttons use `quiet`. Since plain text is white too, show a selected row with a
  white background, not `text-accent`.
- `title` is thin and fades from grey. `card` has a hairline edge, `sheen` marks a screen's main card, and
  `Ring` shows progress. All of it is Inter Tight.
- `lib/muscles.ts` says what each exercise works. Add new exercises there, or they fall back to their
  muscle group, and add form cues in `lib/exercise-guide.ts`, in our own words. `body-map.tsx` is our own drawing. Always name the muscles in words beside it.
- `app.tsx` has the tab bar and the bar that leads back to a workout in progress. Pages with tabs end
  with `pb-(--tabs-space)`, which makes room for both.
- One site for phones and computers. From 64rem wide (`lg`) the tabs become a sidebar, pages use
  `desk-grid`, sheets sit in the middle and `dock` buttons move to the top right. Design for the phone first.
- On computers the login page is split: the form, and `app/login/showcase.tsx` with real screens from made-up
  data. Phones only get the form and never download the pictures.
- Once today's workout is saved, Today shows what was done and what's next, with no big Start button.
- On the workout screen, keep the next set's row visible above the logging panel.

## Hard rules

- Everything stays free. No paid services.
- Logging a set never depends on AI or signal.
- Weight suggestions are plain code, not AI.
- AI never saves or changes anything until the user confirms.
- `GEMINI_API_KEY` is server-only. No Supabase service role key anywhere; RLS does access control.
- Every AI route checks for a signed-in user who is allowed AI first (`refuseAi`).
- Never send names, emails or user ids to Gemini. Never store or log audio or transcripts.
- All Gemini calls live in `lib/ai/index.ts`: one attempt, no retries.
- Never ask for secrets in chat. They go in `.env.local` and Vercel.

## Database

- `supabase/migrations/` is the source of truth. The first one is a copy of `workout_schema.sql`.
  Don't edit it; put changes in a new migration and explain why.
- The user runs migrations by hand in the Supabase SQL Editor, before the code that needs them is
  pushed. Pushing `main` deploys the live site.
- `workouts.plan` is what was planned that day. `ended: true` means swapped away partway through.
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
