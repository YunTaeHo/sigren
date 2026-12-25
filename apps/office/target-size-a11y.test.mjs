import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rawCss = fs.readFileSync(new URL('./src/styles.css', import.meta.url), 'utf8');
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

function matchingBodiesIn(source, selector) {
  const bodies = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = blockRe.exec(source))) {
    const selectors = m[1].split(',').map(s => s.trim().replace(/\s+/g, ' '));
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  assert.ok(bodies.length > 0, `Missing CSS rule for ${selector}`);
  return bodies;
}

function matchingBodies(selector) {
  return matchingBodiesIn(css, selector);
}

function lastDecl(bodies, prop) {
  const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const declRe = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+)`, 'gi');
  let last = null;
  for (const body of bodies) {
    let m;
    while ((m = declRe.exec(body))) {
      last = m[1].replace(/\s*!important\s*$/i, '').trim();
    }
  }
  return last;
}

function parsePx(val) {
  if (!val) return 0;
  const m = val.match(/^(\d+(?:\.\d+)?)px$/i);
  return m ? Number(m[1]) : 0;
}

test('설정 팝업(.settings-pop)은 좁은 화면에서 뷰포트 너비를 넘지 않도록 클램핑한다', () => {
  const pop = matchingBodies('.settings-pop');
  const rightPx = parsePx(lastDecl(pop, 'right'));
  const maxWidth = lastDecl(pop, 'max-width') || '';
  const width = lastDecl(pop, 'width') || '';
  const calcMatch = maxWidth.match(/^calc\(\s*100vw\s*-\s*(\d+(?:\.\d+)?)px\s*\)$/i)
    || width.match(/^min\([^,]+,\s*calc\(\s*100vw\s*-\s*(\d+(?:\.\d+)?)px\s*\)\s*\)$/i);
  assert.ok(
    calcMatch && Number(calcMatch[1]) >= rightPx * 2,
    `.settings-pop should clamp width with at least ${rightPx * 2}px viewport margin (max-width=${maxWidth}, width=${width})`
  );
});
