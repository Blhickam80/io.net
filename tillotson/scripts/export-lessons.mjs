/**
 * Writes every lesson that has no video yet to one JSON file, in course order: node scripts/export-lessons.mjs <file>
 * `id` is the app's own lesson id, so a video made from an entry goes back on that lesson. Quizzes are left out.
 * The app's charts and answer boxes become plain Markdown, taken from the same source reps see.
 */
import fs from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const out = process.argv[2]; if (!out) throw new Error('Say where to write the file.');
const seed = JSON.parse(fs.readFileSync(new URL('../worker/content/seed.json', import.meta.url), 'utf8'));
const vite = await createServer({ configFile: false, root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { CHARTS } = await vite.ssrLoadModule('/src/charts.tsx'); await vite.close();

const text = (h = '') => h.replace(/<\/?b>/g, '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const find = (h, re) => h.match(re)?.[1] ?? ''; const all = (h, re) => [...h.matchAll(re)].map((m) => m[1]);
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
function chart(name) {
  const h = renderToStaticMarkup(createElement(CHARTS[name])).replace(/<svg[\s\S]*?<\/svg>/g, ''); const li = all(h, /<li[^>]*>([\s\S]*?)<\/li>/g); let body;
  if (h.includes('class="fsteps"')) body = li.map((x) => { const mark = text(find(x, /<div class="mark"><b>([\s\S]*?)<\/b>/)), sub = text(find(x, /<\/b><span>([\s\S]*?)<\/span>/)), rest = x.slice(x.indexOf('</div>') + 6); const ps = all(rest, /<p[^>]*>([\s\S]*?)<\/p>/g).map(text);
    return `- **${/^\d+$/.test(mark) ? `${mark}. ` : `${mark}${sub ? ` (${sub})` : ''}: `}${text(find(rest, /<b>([\s\S]*?)<\/b>/))}**${/^\d+$/.test(mark) && sub ? ` (${sub})` : ''} ${ps.join(' ')}`; }).join('\n');
  else if (h.includes('class="funnel')) body = table(['Step', 'Amount', 'Percentage'], li.map((x) => [text(find(x, /<b>([\s\S]*?)<\/b>/)), text(find(x, /<\/b><span>([\s\S]*?)<\/span>/)), text(find(x, /class="rate">([\s\S]*?)<\/span>/)) || '—']));
  else if (h.includes('class="pyramid"')) body = li.reverse().map((x, i) => `${i + 1}. **${text(find(x, /<b>([\s\S]*?)<\/b>/))}** ${text(find(x, /<span>([\s\S]*?)<\/span>/))}`.trim()).join('\n');
  else if (h.includes('class="key"')) body = table(['Label', 'Part', 'What it is'], li.map((x) => [text(find(x, /<span>([\s\S]*?)<\/span>/)), text(find(x, /<b>([\s\S]*?)<\/b>/)), text(find(x, /<\/b>([\s\S]*?)<\/div>/))]));
  else body = li.map((x) => `- **${text(find(x, /<b>([\s\S]*?)<\/b>/))}:** ${text(x.slice(x.indexOf('</b>') + 4))}`).join('\n');
  const title = text(find(h, /<figcaption><b>([\s\S]*?)<\/b>/)), note = text(find(h, /<figcaption>[\s\S]*?<span>([\s\S]*?)<\/span><\/figcaption>/)), foot = text(find(h, /class="figfoot">([\s\S]*?)<\/p>/));
  if (!title || !li.length || !body) throw new Error(`Couldn't read the ${name} chart.`); return [`### Chart: ${title}`, note, body, foot].filter(Boolean).join('\n\n');
}
const markdown = (body) => body.replace(/^::chart (\w+)$/gm, (_, n) => chart(n)).replace(/^::(line|area) \w+ \| (.+)$/gm, (_, k, label) => `- **${label}:** (rep writes ${k === 'line' ? 'one line' : 'a few sentences'})`).replace(/^::grid \w+\n/gm, '').replace(/^::print .*\n?/gm, '').replace(/\n{3,}/g, '\n\n').trim();

const rows = seed.paths.flatMap((p) => p.lessons.filter((l) => !l.videoUrl).map((l) => { const content = markdown(l.body); return { id: l.id, course: p.title, lesson: l.title, section: [...new Set([...content.matchAll(/^#{2,3} (?:Chart: )?(.+)$/gm)].map((m) => m[1]))].join('; '), content }; }));
if (new Set(rows.map((r) => r.id)).size !== rows.length) throw new Error('Two lessons share an id.');
for (const r of rows) { if (/^::/m.test(r.content)) throw new Error(`${r.id}: an app-only line is left over.`); for (const [k, v] of Object.entries(r)) if (!v) throw new Error(`${r.id}: no ${k}.`); }
fs.writeFileSync(out, `${JSON.stringify(rows, null, 2)}\n`); console.log(`${rows.length} lessons, ${rows.reduce((n, r) => n + r.content.split(/\s+/).length, 0)} words`);
