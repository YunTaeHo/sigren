import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const world = fs.readFileSync(new URL('./src/World.jsx', import.meta.url), 'utf8');
const styles = fs.readFileSync(new URL('./src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBodies(selector, cssText = styles) {
  const bodies = [];
  const blockPattern = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = blockPattern.exec(cssText))) {
    const selectors = match[1].split(',').map(part => part.trim().replace(/\s+/g, ' '));
    if (selectors.includes(selector)) bodies.push(match[2]);
  }
  assert.ok(bodies.length > 0, `Missing CSS rule for ${selector}`);
  return bodies;
}

function lastDeclaration(selector, property, cssText = styles) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?:^|;)\\s*${escaped}\\s*:\\s*([^;]+)`, 'gi');
  let last = null;
  for (const body of ruleBodies(selector, cssText)) {
    let match;
    while ((match = pattern.exec(body))) last = match[1].trim();
  }
  return last;
}

function openingTagEnd(source, start) {
  let depth = 0;
  let quote = null;
  for (let index = start; index < source.length; index += 1) {
    const ch = source[index];
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    else if (ch === '>' && depth === 0) return index;
  }
  return -1;
}

function openingTags(source, tagName) {
  const tags = [];
  const pattern = new RegExp(`<${tagName}\\b`, 'g');
  let match;
  while ((match = pattern.exec(source))) {
    const end = openingTagEnd(source, match.index + match[0].length);
    assert.ok(end > match.index, `Unclosed <${tagName}> tag at index ${match.index}`);
    tags.push(source.slice(match.index, end + 1));
    pattern.lastIndex = end + 1;
  }
  return tags;
}

function allButtonBlocks(source, classPattern) {
  const blocks = [];
  const pattern = /<button\b/g;
  let match;
  while ((match = pattern.exec(source))) {
    const tagEnd = openingTagEnd(source, match.index + match[0].length);
    assert.ok(tagEnd > match.index, `Unclosed <button> tag at index ${match.index}`);
    const tag = source.slice(match.index, tagEnd + 1);
    pattern.lastIndex = tagEnd + 1;
    if (!classPattern.test(tag)) continue;
    const end = source.indexOf('</button>', tagEnd + 1);
    assert.ok(end > tagEnd, `Unclosed button: ${tag}`);
    blocks.push({ tag, body: source.slice(tagEnd + 1, end) });
  }
  assert.ok(blocks.length > 0, `Missing button matching ${classPattern}`);
  return blocks;
}

test('3D 마을 클릭 가능 이름표는 키보드로 누를 수 있는 button 요소로 렌더링한다', () => {
  const labelStart = world.indexOf('function Label(');
  assert.ok(labelStart >= 0, 'Missing Label component in World.jsx');
  const labelEnd = world.indexOf('\n}', labelStart);
  assert.ok(labelEnd > labelStart, 'Unclosed Label component in World.jsx');
  const labelSource = world.slice(labelStart, labelEnd + 2);
  for (const tag of openingTags(labelSource, 'span')) {
    assert.doesNotMatch(tag, /\bonClick=/);
  }
  const labelButtons = allButtonBlocks(labelSource, /\bclassName="map-label-btn"/);
  assert.equal(labelButtons.length, 1);
  assert.match(labelButtons[0].tag, /\btype="button"/);
  assert.match(labelButtons[0].tag, /\bstopPropagation\(\)/);
  assert.match(labelButtons[0].tag, /\bonClick\(\)/);
  assert.match(labelSource, /:\s*<span>\{children\}<\/span>;/);
  assert.match(world, /event\.key==='Enter'&&event\.target\?\.closest\?\.\('button,a,summary,\[role="button"\]'\)\)return;/);
  const labelPattern = /<Label\b/g;
  let match;
  let clickableCount = 0;
  while ((match = labelPattern.exec(world))) {
    const tagEnd = openingTagEnd(world, match.index + match[0].length);
    assert.ok(tagEnd > match.index, `Unclosed <Label> tag at index ${match.index}`);
    const tag = world.slice(match.index, tagEnd + 1);
    if (!/\bonClick=/.test(tag)) continue;
    clickableCount += 1;
    const bodyEnd = world.indexOf('</Label>', tagEnd + 1);
    assert.ok(bodyEnd > tagEnd, `Unclosed clickable <Label>: ${tag}`);
    assert.doesNotMatch(world.slice(tagEnd + 1, bodyEnd), /<(?:button|a|div)\b/);
  }
  assert.ok(clickableCount > 0, 'Expected clickable <Label> usages in World.jsx');
});

test('3D 마을 이름표 버튼은 기본 모양과 키보드 포커스 표시를 유지한다', () => {
  const selector = '.map-label.click button.map-label-btn';
  assert.equal(lastDeclaration(selector, 'display'), 'inline');
  assert.equal(lastDeclaration(selector, 'margin'), '0');
  assert.equal(lastDeclaration(selector, 'padding'), '0');
  assert.equal(lastDeclaration(selector, 'border'), '0');
  assert.equal(lastDeclaration(selector, 'background'), 'none');
  assert.equal(lastDeclaration(selector, 'color'), 'inherit');
  assert.equal(lastDeclaration(selector, 'font'), 'inherit');
  assert.equal(lastDeclaration(selector, 'line-height'), 'inherit');
  assert.equal(lastDeclaration(selector, 'cursor'), 'pointer');
  assert.match(lastDeclaration(`${selector}:focus-visible`, 'outline') || '', /^2px\s+solid\b/);
  assert.equal(lastDeclaration(`${selector}:focus-visible`, 'outline-offset'), '2px');
});
