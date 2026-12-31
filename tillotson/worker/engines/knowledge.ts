/** Knowledge retrieval. Only approved documents are ever returned, and each kind is requested separately. */
export type DocKind = 'training' | 'homeowner_behavior' | 'rubric' | 'product' | 'policy';
export interface Passage { heading: string; body: string; title: string; documentId: string }

export function chunk(body: string, max = 1400): { heading: string; body: string }[] {
  const out: { heading: string; body: string }[] = []; let heading = '';
  for (const part of body.split(/\n(?=#{1,4} )/)) {
    const m = part.match(/^#{1,4} (.+)\n?/); if (m) heading = m[1].trim();
    let buf = ''; for (const para of (m ? part.slice(m[0].length) : part).split(/\n{2,}/)) {
      for (const piece of para.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) ?? []) {
        if (buf.length + piece.length > max && buf) { out.push({ heading, body: buf.trim() }); buf = ''; }
        buf += piece + '\n\n';
      }
    }
    if (buf.trim()) out.push({ heading, body: buf.trim() });
  }
  return out;
}

const STOP = new Set('the a an and or of to in is it for on with that this i you we my your do does how what why when are be if can should would about from at as our me they them their not no'.split(' '));
export function toMatch(q: string): string {
  const w = [...new Set(q.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])].filter((x) => !STOP.has(x)).slice(0, 14);
  return w.map((x) => `"${x}"`).join(' OR ');
}

export async function search(db: D1Database, query: string, kinds: DocKind[], limit = 6): Promise<Passage[]> {
  const match = toMatch(query); if (!match) return [];
  const r = await db.prepare(`SELECT c.heading, c.body, c.document_id AS documentId, d.title FROM doc_chunks c JOIN documents d ON d.id = c.document_id
    WHERE doc_chunks MATCH ?1 AND d.status = 'approved' AND d.kind IN (${kinds.map((_, i) => `?${i + 3}`).join(',')}) ORDER BY bm25(doc_chunks, 3.0, 1.0) LIMIT ?2`).bind(match, limit, ...kinds).all<Passage>();
  return r.results;
}
export async function approvedText(db: D1Database, kind: DocKind, max = 6000): Promise<string> {
  const r = await db.prepare(`SELECT title, body FROM documents WHERE kind = ? AND status = 'approved' ORDER BY updated_at DESC`).bind(kind).all<{ title: string; body: string }>();
  return r.results.map((d) => `## ${d.title}\n${d.body}`).join('\n\n').slice(0, max);
}
export async function reindex(db: D1Database, id: string, body: string): Promise<void> {
  const rows = chunk(body);
  const ins = rows.map((c, i) => db.prepare('INSERT INTO doc_chunks (heading, body, document_id, seq) VALUES (?,?,?,?)').bind(c.heading, c.body, id, i));
  await db.prepare('DELETE FROM doc_chunks WHERE document_id = ?').bind(id).run();
  for (let i = 0; i < ins.length; i += 40) await db.batch(ins.slice(i, i + 40));
}
export const forPrompt = (p: Passage[]) => p.map((x, i) => `[${i + 1}] ${x.title}${x.heading ? ` > ${x.heading}` : ''}\n${x.body}`).join('\n\n');
