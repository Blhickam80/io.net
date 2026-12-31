// Builds worker/content/seed.json from content/. Fails loudly if a lesson points at a heading that does not exist.
import crypto from 'node:crypto';
import fs from 'node:fs';
import paths from '../content/academy.mjs';
import checks from '../content/lesson-checks.mjs';
import videos from '../content/videos.json' with { type: 'json' };
const root = new URL('..', import.meta.url); const read = (p) => fs.readFileSync(new URL(p, root), 'utf8'); const hash = (x) => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16);
const book = read('content/knowledge/sales-playbook-v1.md'), work = read('content/knowledge/mindset-goals-workbook.md'); const problems = [];
const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
const sectionsOf = (text) => { const m = new Map(); for (const part of text.split(/\n(?=#{2,3} )/)) { const h = part.match(/^#{2,3} (.+)\n?/); if (h && !m.has(norm(h[1]))) m.set(norm(h[1]), part.slice(h[0].length).trim()); } return m; };
// Part title pages in the Word file ("PART 3 / Storm & Insurance") land at the end of the section before them.
const clean = (s) => s.replace(/\n*> \*\*PART \d+\*\*(\n> .*)*\s*$/, '');
const playbook = sectionsOf(book), workbook = sectionsOf(work.replace(/^EXERCISE .*$/gm, '## $&'));
// The app has courses, not chapters.
const COURSE = { 5: 'Professionalism and Field Standards', 13: 'Objection Handling', 15: 'DOME and Neighborhood Growth', 18: 'Follow-Up', 20: 'Know Your Numbers', 21: 'Your First 90 Days', 22: 'Professionalism and Field Standards' };
const refs = (s) => s.replace(/Chapter (\d+)( of the playbook)?/g, (m, n) => (COURSE[n] ? `the ${COURSE[n]} course` : (problems.push(`no course for ${m}`), m))).replace(/See Part 3\./g, 'See the Storm and Insurance course.').replace(/\(Workbook (\d)\)/g, '(lesson $1)').replace('Read that chapter first, then do the workbook.', 'Read that course first, then do these.').replace('The details in the next chapters', 'The details in the next courses')
  .replace('Write in it. Use pen. The exercises only work if you actually fill them in.', 'Fill in the boxes. The exercises only work if you actually do them.')
  .replace('like the funnel above', 'like the funnel in lesson 1').replace('- Budget: [$___ per job], set by marketing.', '- Marketing sets the budget.')
  // Blanks nobody has filled in yet. Reps see that plainly instead of an empty bracket.
  .replace(/\| \[(___ stars, ___ reviews|_{6,})\] \|/g, '| Not confirmed yet. Don\'t quote one. |').replace('| [___] |', '| Not set yet |')
  .replace('Use the 4-step door approach from the DOME and Neighborhood Growth course. Keep it simple', 'Keep it simple');
const section = (from, h, where) => { const k = norm(h.includes('|') ? h.split('|')[1] : h); if (!from.has(k)) { problems.push(`${where}: no section “${k}”`); return ''; } const b = clean(from.get(k)); return b ? `## ${k.replace(/^\d+ (?![a-z])/, '')}\n\n${b}` : ''; };
const piece = (x, id) => (typeof x === 'string' ? [section(playbook, x, id)] : x.from ? [...x.from.map((h) => section(workbook, h, id)), x.md] : x.h ? [section(playbook, x.h, id).replace(/\n\n(?=\|)/, `\n\n::grid ${x.grid}\n`)] : [x.md]);
const films = new Map(videos.map((v) => [v.id, v])); if (films.size !== videos.length) problems.push('two videos share a lesson');
const out = paths.map((p, sort) => ({ id: p.id, title: p.title, summary: p.summary, sort,
  lessons: p.lessons.map(([title, parts], i) => {
    const id = `${p.id}-${i + 1}`; const body = refs((i === 0 && p.note ? `> **Note**\n> ${p.note}\n\n` : '') + (Array.isArray(parts) ? parts : [parts]).flatMap((x) => piece(x, id)).filter(Boolean).join('\n\n'));
    const keys = [...body.matchAll(/^::(?:line|area|grid) ([a-z0-9]+)/gm)].map((m) => m[1]); if (new Set(keys).size !== keys.length) problems.push(`${id}: an answer key is used twice`); if (/^::(line|area)(?! [a-z0-9]+ \| .)/m.test(body)) problems.push(`${id}: a box has no key or label`);
    const c = checks[id]; if (c?.length !== 2) problems.push(`${id}: needs two quick questions`);
    return { id, title, sort: i, body, videoUrl: films.get(id)?.video_url ?? '', posterUrl: films.get(id)?.poster_url ?? '', checks: (c ?? []).map(([prompt, right, w1, w2, why], n) => { const options = [w1, w2], answer = parseInt(hash(`${id}${n}`).slice(0, 4), 16) % 3; options.splice(answer, 0, right); return { prompt, options, answer, why }; }) };
  }),
  questions: p.q.map(([prompt, options, answer, why], i) => ({ id: `${p.id}-q${i + 1}`, sort: i, prompt, options, answer, why })) }));
const ids = new Set(out.flatMap((p) => p.lessons.map((l) => l.id))); for (const k of Object.keys(checks)) if (!ids.has(k)) problems.push(`questions for a lesson that doesn’t exist: ${k}`); for (const k of films.keys()) if (!ids.has(k)) problems.push(`a video for a lesson that doesn’t exist: ${k}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
const documents = [
  { id: 'playbook-v1', title: 'Tillotson Sales Playbook: The Elevated Roofing Experience', kind: 'training', status: 'approved', note: 'The current playbook. Its cover says Version 1.0.', body: book },
  { id: 'truck-cheat-sheet', title: 'Residential Sales Truck Cheat Sheet', kind: 'training', status: 'draft', note: 'Held as a draft. It conflicts with the playbook: a fixed $31,871 price anchor (the playbook forbids inflating the Cost vs. Value number), 40+ photos instead of 60–80, and warranties from GAF, OC and CertainTeed instead of GAF only.', body: read('content/knowledge/truck-cheat-sheet.md') },
  { id: 'mindset-workbook', title: 'Mindset & Goals Workbook', kind: 'training', status: 'approved', note: '', body: work },
];
// The worker compares these with what it last loaded, and updates only what changed.
const versions = { courses: hash(out), ...Object.fromEntries(documents.map((d) => [`doc:${d.id}`, hash(d)])) };
fs.writeFileSync(new URL('worker/content/seed.json', root), JSON.stringify({ versions, paths: out, documents }));
console.log(`${out.length} paths, ${out.reduce((n, p) => n + p.lessons.length, 0)} lessons, ${out.reduce((n, p) => n + p.questions.length, 0)} questions, ${documents.length} documents`);
const used = new Set(paths.flatMap((p) => p.lessons.flatMap(([, x]) => (Array.isArray(x) ? x : [x]).flatMap((y) => (typeof y === 'string' ? [norm(y.split('|').pop())] : y.from ? y.from.map(norm) : y.h ? [norm(y.h)] : [])))));
const left = [...playbook, ...workbook].filter(([k, b]) => b && !used.has(k)).map(([k]) => k); if (process.argv.includes('--coverage')) console.log('Not copied word for word:\n' + left.map((x) => `  ${x}`).join('\n'));
