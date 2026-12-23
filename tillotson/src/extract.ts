/** Turns an uploaded file into editable text in the browser. Nothing is stored until someone saves it. */
export async function extractText(f: File): Promise<string> {
  if (f.size > 40 * 1024 * 1024) throw new Error('That file is over 40 MB. Split it or export just the text.');
  const ext = f.name.split('.').pop()?.toLowerCase(); let text = '';
  if (ext === 'md' || ext === 'txt') text = await f.text();
  else if (ext === 'docx') { const m = await import('mammoth'); const html = (await m.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value; text = htmlToMd(html); }
  else if (ext === 'pdf') {
    const p = await import('pdfjs-dist'); p.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default; const doc = await p.getDocument({ data: await f.arrayBuffer() }).promise; const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) { const c = await (await doc.getPage(i)).getTextContent(); let s = ''; for (const it of c.items) if ('str' in it) s += it.str + (it.hasEOL ? '\n' : ''); pages.push(`# Page ${i}\n\n${s.trim()}`); }
    if (pages.join('').replace(/# Page \d+/g, '').trim().length < 40) throw new Error('No text found in that PDF. It may be scanned pages. Export it from the original as text or Word.'); text = pages.join('\n\n');
  } else throw new Error('Use a PDF, Word (.docx), Markdown or text file.');
  text = text.trim(); if (!text) throw new Error('That file has no text in it.'); if (text.length > 400_000) throw new Error('That document is too long for one entry. Split it into parts.'); return text;
}
function htmlToMd(html: string): string {
  const d = new DOMParser().parseFromString(html, 'text/html'); const inl = (n: Node): string => [...n.childNodes].map((c) => (c.nodeType === 3 ? c.textContent ?? '' : c instanceof HTMLElement ? (/^(STRONG|B)$/.test(c.tagName) && c.textContent?.trim() ? `**${inl(c).trim()}** ` : c.tagName === 'BR' ? '\n' : inl(c)) : '')).join('');
  const out: string[] = []; for (const e of d.body.children) { const h = e.tagName.match(/^H([1-6])$/); if (h) out.push(`${'#'.repeat(Math.min(4, Number(h[1])))} ${e.textContent?.trim()}`); else if (/^(UL|OL)$/.test(e.tagName)) out.push([...e.querySelectorAll('li')].map((l, i) => `${e.tagName === 'OL' ? `${i + 1}.` : '-'} ${inl(l).trim()}`).join('\n')); else if (e.tagName === 'TABLE') { const r = [...e.querySelectorAll('tr')].map((t) => `| ${[...t.children].map((c) => c.textContent?.trim().replace(/\s+/g, ' ').replace(/\|/g, '/')).join(' | ')} |`); if (r[0]) r.splice(1, 0, `|${' --- |'.repeat(r[0].split('|').length - 2)}`); out.push(r.join('\n')); } else out.push(inl(e).trim()); }
  return out.filter(Boolean).join('\n\n');
}
