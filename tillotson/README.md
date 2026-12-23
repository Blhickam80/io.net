# Tillotson sales practice

A private training app for retail roofing reps: spoken role-play with an AI homeowner, evidence-based scoring, a short exercise after every practice, a course library, and views for managers and leadership.

- How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- What works and what is missing: [docs/STATUS.md](docs/STATUS.md)

## You need

| What | Why |
|---|---|
| Cloudflare account, Workers Paid plan | Runs the app and database. Password hashing needs more processing time than the free plan allows. |
| Claude API key | Homeowner, scoring, Ask the playbook. Without it those are off and the app says so. |
| Deepgram API key | Speech in and out. Without it reps type and hear the browser's built-in voice. |

## Deploy

The app is live on Cloudflare and its database already exists. To publish a change, run `npm ci`, `npx wrangler login`, `npm run db:remote` and `npm run deploy`. The steps below are the full first-time setup. On a different Cloudflare account, first run `npx wrangler d1 create tillotson-elevated` and put the new id in `wrangler.jsonc`.

```bash
npm ci
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put DEEPGRAM_API_KEY
npx wrangler secret put SETUP_TOKEN           # any long random text, used once
npm run db:remote
npm run deploy
```

Open the address it prints, enter the setup code, and create the first administrator. Then add teams and people under Admin. Each person gets a one-time link that you send yourself.

This deploys a new app beside the existing site. It does not change or replace that site.

## Test link

While the `TEST_CODE` secret is set, anyone who opens `/try/<that code>` can type a name and practice without a password. Up to 15 people, reps only. Remove the secret to close testing: the link stops working and testers are signed out. Their results stay. Treat the link like a password and never put it in this repository.

## Before reps use it

```bash
ANTHROPIC_API_KEY=... npm run eval:live
```

This pits a strong rep and a weak rep against the real AI at every level. It fails if the scores do not separate them. Read a few of the transcripts it saves. It uses your credits and prints the cost.

## Develop

```bash
cp .dev.vars.example .dev.vars    # fill in what you have
npm run dev                       # http://localhost:8787
npm test                          # rules, scoring, permissions, speech detection
npm run build && npm run test:e2e # whole app against a stand-in for Claude, in a real browser
```

The end-to-end tests need Playwright with Chromium. Voice checks run only when `DEEPGRAM_API_KEY` is set.

## Back up before changing the database

```bash
npx wrangler d1 export tillotson-elevated --remote --output backup.sql
```

Add changes as a new numbered file in `migrations/`. Never edit one that has been applied.
