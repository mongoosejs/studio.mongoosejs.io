'use strict';

// Lints (and with --fix, re-indents) the Vue templates in src/**/*.html.
//
// Templates are compiled by Vue, not a browser, so this follows Vue's rules:
// any element may self-close (<div />), `<` inside {{ }} is not a tag, and
// there are no implied end tags: every open tag needs its own closing tag.
//
// Rules:
//   duplicate-attr  the same attribute twice on one tag (`:x` and `v-bind:x` count as the same)
//   closing-tag     a closing tag that doesn't match the open element, or one with nothing to close
//   unclosed-tag    an element still open at the end of the file
//   indent          2 spaces per level; wrapped attributes one level deeper than their tag,
//                   and a lone `>` or `/>` at the tag's own level
//
// Lines inside comments, attribute values, {{ }}, <pre>, <textarea>, <script> and <style>
// are left alone.
//
// Usage: node lint-html.js [--fix] <file or directory>...

const fs = require('fs');
const path = require('path');

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'
]);
const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'textarea']);
const INDENT = 2;

function isNameStart(ch) {
  return /[a-zA-Z]/.test(ch);
}

function isSpace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';
}

function normalizeAttrName(name) {
  if (name.startsWith('v-bind:')) {
    return ':' + name.slice('v-bind:'.length);
  }
  if (name.startsWith('v-on:')) {
    return '@' + name.slice('v-on:'.length);
  }
  return name;
}

// Scans a template once. Returns structural problems plus, for every line, the
// indentation that line should have (or null where indentation isn't checked).
function scan(source) {
  const problems = [];
  const stack = [];
  // State at the start of each line, filled in as newlines are crossed.
  const lineStates = [{ kind: 'text', depth: 0 }];
  let preDepth = 0;
  let i = 0;
  let line = 1;

  function report(rule, index, message) {
    const lineNumber = source.slice(0, index).split('\n').length;
    const column = index - source.lastIndexOf('\n', index - 1);
    problems.push({ rule, line: lineNumber, column, message });
  }

  // Advances to `end`, recording the state for each line started on the way.
  function advance(end, stateForNewLines) {
    while (i < end) {
      if (source[i] === '\n') {
        line++;
        lineStates[line - 1] = typeof stateForNewLines === 'function' ? stateForNewLines() : stateForNewLines;
      }
      i++;
    }
  }

  const skipped = { kind: 'skip' };
  const textState = () => (preDepth > 0 ? skipped : { kind: 'text', depth: stack.length });

  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      advance(end === -1 ? source.length : end + 3, skipped);
      continue;
    }
    if (source.startsWith('{{', i)) {
      const end = source.indexOf('}}', i + 2);
      advance(end === -1 ? source.length : end + 2, skipped);
      continue;
    }
    if (source.startsWith('<!', i)) {
      const end = source.indexOf('>', i);
      advance(end === -1 ? source.length : end + 1, skipped);
      continue;
    }
    if (source.startsWith('</', i) && isNameStart(source[i + 2] || '')) {
      const tagStart = i;
      let j = i + 2;
      while (j < source.length && !isSpace(source[j]) && source[j] !== '>') {
        j++;
      }
      const name = source.slice(i + 2, j).toLowerCase();
      const end = source.indexOf('>', j);
      // A closing tag wrapped across lines (`</span` then `>`) lines its `>` up with the element.
      const position = stack.map(element => element.name).lastIndexOf(name);
      const inClosingTag = preDepth > 0 ? skipped : { kind: 'tag', depth: position === -1 ? stack.length : position };
      advance(end === -1 ? source.length : end + 1, inClosingTag);
      closeTag(name, tagStart);
      continue;
    }
    if (source[i] === '<' && isNameStart(source[i + 1] || '')) {
      openTag();
      continue;
    }
    advance(i + 1, textState);
  }

  for (const element of stack.reverse()) {
    report('unclosed-tag', element.index, `<${element.name}> is never closed`);
  }

  function closeTag(name, index) {
    if (VOID_ELEMENTS.has(name)) {
      report('closing-tag', index, `<${name}> is a void element and has no closing tag; remove </${name}>`);
      return;
    }
    const position = stack.map(element => element.name).lastIndexOf(name);
    if (position === -1) {
      report('closing-tag', index, `</${name}> has no matching open <${name}>`);
      return;
    }
    if (position !== stack.length - 1) {
      const open = stack[stack.length - 1];
      report('closing-tag', index, `</${name}> closes <${name}> while <${open.name}> from line ${open.line} is still open`);
    }
    while (stack.length > position) {
      const element = stack.pop();
      if (element.name === 'pre') {
        preDepth--;
      }
    }
  }

  function openTag() {
    const tagStart = i;
    const tagLine = line;
    const tagDepth = stack.length;
    let j = i + 1;
    while (j < source.length && !isSpace(source[j]) && source[j] !== '>' && !source.startsWith('/>', j)) {
      j++;
    }
    const name = source.slice(i + 1, j).toLowerCase();
    const inTag = preDepth > 0 ? skipped : { kind: 'tag', depth: tagDepth };
    advance(j, inTag);

    const seen = new Map();
    let selfClosing = false;
    while (i < source.length) {
      if (isSpace(source[i])) {
        advance(i + 1, inTag);
        continue;
      }
      if (source[i] === '>') {
        advance(i + 1, inTag);
        break;
      }
      if (source.startsWith('/>', i)) {
        selfClosing = true;
        advance(i + 2, inTag);
        break;
      }
      // Attribute name.
      const nameStart = i;
      let k = i;
      while (k < source.length && !isSpace(source[k]) && source[k] !== '=' && source[k] !== '>' && !source.startsWith('/>', k)) {
        k++;
      }
      if (k === nameStart) {
        // A stray character such as a lone `/`; step over it.
        k++;
      }
      const attrName = source.slice(nameStart, k);
      const key = normalizeAttrName(attrName);
      if (seen.has(key)) {
        report('duplicate-attr', nameStart, `Duplicate attribute "${attrName}" (first on line ${seen.get(key)})`);
      } else {
        seen.set(key, line);
      }
      advance(k, inTag);
      // Optional value.
      let v = i;
      while (v < source.length && isSpace(source[v])) {
        v++;
      }
      if (source[v] !== '=') {
        continue;
      }
      advance(v + 1, inTag);
      while (i < source.length && isSpace(source[i])) {
        advance(i + 1, inTag);
      }
      const quote = source[i];
      if (quote === '"' || quote === '\'') {
        const end = source.indexOf(quote, i + 1);
        advance(end === -1 ? source.length : end + 1, skipped);
      } else {
        let u = i;
        while (u < source.length && !isSpace(source[u]) && source[u] !== '>') {
          u++;
        }
        advance(u, inTag);
      }
    }

    if (selfClosing || VOID_ELEMENTS.has(name)) {
      return;
    }
    stack.push({ name, line: tagLine, index: tagStart });
    if (name === 'pre') {
      preDepth++;
    }
    if (RAW_TEXT_ELEMENTS.has(name)) {
      // Contents are text up to the matching closing tag; their indentation isn't checked.
      const closeRegExp = new RegExp(`</${name}[\\s>]`, 'gi');
      closeRegExp.lastIndex = i;
      const match = closeRegExp.exec(source);
      advance(match ? match.index : source.length, skipped);
    }
  }

  // Expected indentation per line, from the state at the start of the line and what the line begins with.
  const lines = source.split('\n');
  const expected = lines.map((text, index) => {
    const state = lineStates[index] || skipped;
    const trimmed = text.trimStart();
    if (trimmed === '' || state.kind === 'skip') {
      return null;
    }
    if (state.kind === 'tag') {
      return trimmed.startsWith('>') || trimmed.startsWith('/>') ? state.depth * INDENT : (state.depth + 1) * INDENT;
    }
    if (trimmed.startsWith('</')) {
      return Math.max(state.depth - 1, 0) * INDENT;
    }
    return state.depth * INDENT;
  });

  return { problems, lines, expected };
}

function lintSource(source) {
  const { problems, lines, expected } = scan(source);
  const structural = problems.length > 0;
  lines.forEach((text, index) => {
    if (expected[index] === null) {
      return;
    }
    const actual = text.length - text.trimStart().length;
    if (/\t/.test(text.slice(0, actual)) || actual !== expected[index]) {
      problems.push({
        rule: 'indent',
        line: index + 1,
        column: 1,
        message: `Expected indentation of ${expected[index]} spaces but found ${actual}`
      });
    }
  });
  problems.sort((a, b) => a.line - b.line || a.column - b.column);

  // Re-indenting a file whose structure is broken would only move the damage around.
  let fixed = null;
  if (!structural) {
    fixed = lines
      .map((text, index) => (expected[index] === null ? text : ' '.repeat(expected[index]) + text.trimStart()))
      .join('\n');
  }
  return { problems, fixed };
}

function collectFiles(target, files) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(target)) {
      if (entry !== 'node_modules') {
        collectFiles(path.join(target, entry), files);
      }
    }
  } else if (target.endsWith('.html')) {
    files.push(target);
  }
  return files;
}

function main(argv) {
  const fix = argv.includes('--fix');
  const targets = argv.filter(arg => arg !== '--fix');
  if (targets.length === 0) {
    console.error('Usage: node lint-html.js [--fix] <file or directory>...');
    return 2;
  }
  const files = targets.flatMap(target => collectFiles(target, []));
  let errorCount = 0;
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    let { problems, fixed } = lintSource(source);
    if (fix && fixed !== null && fixed !== source) {
      fs.writeFileSync(file, fixed);
      ({ problems } = lintSource(fixed));
    }
    for (const problem of problems) {
      console.log(`${file}:${problem.line}:${problem.column}: ${problem.message} (${problem.rule})`);
    }
    errorCount += problems.length;
  }
  if (errorCount > 0) {
    console.log(`\n${errorCount} problem${errorCount === 1 ? '' : 's'} in ${files.length} files`);
    return 1;
  }
  return 0;
}

module.exports = { lintSource };

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
