// Builds worker/content/seed.json from content/. Fails loudly if a lesson points at a heading that does not exist.
import fs from 'node:fs';
import paths from '../content/academy.mjs';
const root = new URL('..', import.meta.url); const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const book = read('content/knowledge/sales-playbook-v1.md');
const sections = new Map(); const norm = (s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").trim();
for (const part of book.split(/\n(?=#{2,3} )/)) { const m = part.match(/^#{2,3} (.+)\n?/); if (m && !sections.has(norm(m[1]))) sections.set(norm(m[1]), part.slice(m[0].length).trim()); }
const missing = [];
const out = paths.map((p, sort) => ({ id: p.id, title: p.title, summary: p.summary, sort, practice: p.practice,
  lessons: p.lessons.map(([title, heads], i) => ({ id: `${p.id}-${i + 1}`, title, sort: i, body: (i === 0 && p.note ? `> **Note**\n> ${p.note}\n\n` : '') + heads.map((h) => { const key = norm(h.includes('|') ? h.split('|')[1] : h); if (!sections.has(key)) missing.push(`${p.id}: ${key}`); const b = sections.get(key) ?? ''; return b ? `## ${key.replace(/^\d+ /, '')}\n\n${b}` : ''; }).filter(Boolean).join('\n\n') })),
  questions: p.q.map(([prompt, options, answer, why], i) => ({ id: `${p.id}-q${i + 1}`, sort: i, prompt, options, answer, why })) }));
if (missing.length) { console.error('Missing playbook sections:\n' + missing.join('\n')); process.exit(1); }
const documents = [
  { id: 'playbook-v1', title: 'Tillotson Sales Playbook: The Elevated Roofing Experience', kind: 'training', status: 'approved', note: 'The current playbook. Its cover says Version 1.0.', body: book },
  { id: 'truck-cheat-sheet', title: 'Residential Sales Truck Cheat Sheet', kind: 'training', status: 'draft', note: 'Held as a draft. It conflicts with the playbook: a fixed $31,871 price anchor (the playbook forbids inflating the Cost vs. Value number), 40+ photos instead of 60–80, and warranties from GAF, OC and CertainTeed instead of GAF only.', body: read('content/knowledge/truck-cheat-sheet.md') },
  { id: 'mindset-workbook', title: 'Mindset & Goals Workbook', kind: 'training', status: 'approved', note: '', body: read('content/knowledge/mindset-goals-workbook.md') },
];
fs.writeFileSync(new URL('worker/content/seed.json', root), JSON.stringify({ paths: out, documents }));
console.log(`${out.length} paths, ${out.reduce((n, p) => n + p.lessons.length, 0)} lessons, ${out.reduce((n, p) => n + p.questions.length, 0)} questions, ${documents.length} documents`);
