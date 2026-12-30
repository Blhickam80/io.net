import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from '../src/ui.tsx';
import seed from '../worker/content/seed.json';

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);
describe('lesson text', () => {
  it('shows no stray tags in any lesson', () => { for (const l of seed.paths.flatMap((p) => p.lessons)) expect(html(l.body), l.id).not.toMatch(/&lt;\/?[a-z]/i); });
  it('reads a line break and no other tag', () => {
    expect(html('| A |\n|---|\n| **One<br>two** three |')).toContain('<td><strong>One<br/>two</strong> three</td>'); expect(html('<img src=x onerror=alert(1)>')).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });
});
