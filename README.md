<div align="center">

# Workout

A gym tracker that works without signal. Log a set in two taps.

**[Watch the demo](https://www.youtube.com/watch?v=9DSXm5MzP88)** &nbsp;·&nbsp; **[Try it, no account needed](https://workout-app-ebon-ten.vercel.app/guest)**

<a href="https://www.youtube.com/watch?v=9DSXm5MzP88"><img src="docs/screens.png" alt="Today's workout, logging a set, the muscle map and the crew streak"></a>

</div>

## Features

<table>
<tr>
<td width="50%" valign="top"><h3>📶 Works offline</h3>Sets save on your phone first, then sync when you have signal.</td>
<td width="50%" valign="top"><h3>🎯 Picks your next weight</h3>Based on your past sets and how hard they felt.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🎙️ Tap, type or talk</h3>Say “same again” and it fills in the set. You confirm before it saves.</td>
<td width="50%" valign="top"><h3>🔥 Shows what you've trained</h3>A muscle map, lift charts, PRs and weekly sets.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🤝 Better with a friend</h3>See each other's lifts and keep a weekly streak.</td>
<td width="50%" valign="top"><h3>🧠 Coach that knows your numbers</h3>Get a weekly review, or ask about your training.</td>
</tr>
<tr>
<td width="50%" valign="top"><h3>🔁 Machine taken?</h3>Swap to a similar exercise in two taps.</td>
<td width="50%" valign="top"><h3>🍗 Protein tracking</h3>Add a meal in one tap and see what's left today.</td>
</tr>
</table>

## Built with

![Next.js](https://img.shields.io/badge/Next.js-33333a?style=for-the-badge&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-33333a?style=for-the-badge&logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-33333a?style=for-the-badge&logo=typescript&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-33333a?style=for-the-badge&logo=tailwindcss&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-33333a?style=for-the-badge&logo=supabase&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-33333a?style=for-the-badge&logo=googlegemini&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-33333a?style=for-the-badge&logo=vitest&logoColor=white)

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
