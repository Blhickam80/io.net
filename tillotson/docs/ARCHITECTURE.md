# Architecture

One Cloudflare Worker serves the API and the web app, with a D1 (SQLite) database.

```
Browser (React)  --audio, text-->  Worker  -->  Claude      homeowner, tracker, scoring, answers
mic, speaker     <--words, voice--         -->  Deepgram    speech to text, text to speech
                                           -->  D1          people, sessions, reports, content
```

## Modules

| Module | File | Job |
|---|---|---|
| Homeowner personality | `worker/engines/persona.ts` | Builds a hidden profile from a random seed. No AI call. |
| Homeowner simulation | `worker/engines/homeowner.ts` | Turns profile and mood into instructions. Drops anything out of character. |
| Conversation memory | `director.ts`, `state.ts` | A second AI call reports what happened. Code, not the AI, moves trust, value and patience. |
| Methodology | `worker/content/methodology.ts` | The only definition of what good looks like. Each item records its source. |
| Evaluation | `worker/engines/evaluation.ts` | The AI rates and quotes. Code checks the quotes, applies caps and does the math. |
| Coaching | `coaching.ts`, `content/exercises.ts` | Picks one exercise of five minutes or less for the weakest skill. |
| Knowledge | `worker/engines/knowledge.ts` | Search over approved documents only, kept apart by type. |
| Voice | `worker/engines/voice.ts`, `src/voice.ts` | Provider behind a small interface. |
| Language model | `worker/engines/llm.ts` | The only file that knows the vendor. |
| Courses | `content/*.mjs`, `scripts/build-content.mjs` | Builds the courses from the playbook text. `npm run content -- --coverage` lists any playbook section no lesson uses. |
| Content updates | `worker/seed.ts` | After a deploy, brings the built-in courses and documents up to date, one part per request. It skips anything an administrator changed or deleted. |
| Weekly goal | `worker/engines/week.ts` | Counts training days, in Omaha time, weeks starting Monday. |

## Decisions worth knowing

- **A sale has to be earned in code.** The homeowner may agree only when trust, value and open concerns clear a bar that rises with difficulty.
- **Outcome and execution are separate.** The outcome never enters the score.
- **Ratings need proof.** A rating above Weak with no matching quote from the rep is lowered. Follow-up can count the written card. Restraint and talk time are exceptions, and talk time is measured.
- **Voice is speech to text, then Claude, then speech.** It costs less than a speech-to-speech model and lets the app control the homeowner's mood each turn. The price is a short wait after each turn. To keep it short, the homeowner runs on a faster model than scoring does, speech plays as it is generated, and recognition starts during the pause that ends a turn. Streaming recognition is the next step if the wait still feels long.
- **Audio is never stored.** Text is.
- **Workbook answers go back only to the person who wrote them.** No manager or admin screen or endpoint returns them.
- **Lesson ids never change.** Progress hangs on them, so rewriting a lesson keeps it.
- **Keys stay on the server.** The browser never gets a provider key or the hidden profile.

## Access

| | Own practice | Team | Everyone | Assign | Content | People, settings |
|---|---|---|---|---|---|---|
| Rep | yes | | | | | |
| Manager | yes | yes | | team | | |
| Trainer | yes | yes | yes | yes | yes | |
| Leadership | yes | yes | yes | | | |
| Administrator | yes | yes | yes | yes | yes | yes |

Also in place: salted password hashes, hashed session tokens, one-time invite links, rate limits, a monthly AI budget that stops new practice, cost records per call, and an activity log.
