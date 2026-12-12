#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const ALLOWED_KEYS = new Set([
  'id',
  'question_text',
  'option_a',
  'option_b',
  'option_c',
  'option_d',
  'option_e',
  'option_f',
  'correct_option',
  'explanation',
  'tag',
  'image_url',
  'image',
  'format',
]);

function textId(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return 'q' + (h >>> 0).toString(36);
}

const errors = [];
function fail(msg) {
  errors.push(msg);
}

function loadScriptFile(relPath, ctx) {
  const fullPath = path.join(ROOT, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  try {
    const script = new vm.Script(src, { filename: relPath });
    if (ctx) script.runInContext(ctx);
  } catch (err) {
    fail(`${relPath}: JS syntax/eval error: ${err.message}`);
  }
  return src;
}

// 1. Validate JS syntax & extract data arrays
const ctx = vm.createContext({
  window: {},
  document: {},
  location: { origin: '', pathname: '', search: '', hash: '' },
  history: { replaceState() {} },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  URLSearchParams,
  console,
  setTimeout,
  clearTimeout,
});

loadScriptFile('account.js', null);
new vm.Script(fs.readFileSync(path.join(ROOT, 'account.js'), 'utf8'), { filename: 'account.js' });

loadScriptFile('definitions.js', ctx);
loadScriptFile('questions.js', ctx);
loadScriptFile('cpg_questions.js', ctx);

// Validate inline <script> blocks in index.html
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
let match;
let inlineCount = 0;
while ((match = scriptRegex.exec(indexHtml)) !== null) {
  const attrs = match[1];
  const body = match[2];
  if (/\bsrc\s*=/.test(attrs) || !body.trim()) continue;
  inlineCount++;
  try {
    new vm.Script(body, { filename: `index.html#inline-${inlineCount}` });
  } catch (err) {
    fail(`index.html (inline script #${inlineCount}): syntax error: ${err.message}`);
  }
}
if (inlineCount === 0) fail('index.html: expected at least one inline <script> block');

const qMain = vm.runInContext('typeof qMain !== "undefined" ? qMain : null', ctx);
const cpgBank = vm.runInContext('typeof cpgBank !== "undefined" ? cpgBank : null', ctx);
const definitionsBank = vm.runInContext('typeof definitionsBank !== "undefined" ? definitionsBank : null', ctx);

if (!Array.isArray(qMain)) fail('questions.js: qMain is not an array');
if (!Array.isArray(cpgBank)) fail('cpg_questions.js: cpgBank is not an array');
if (!Array.isArray(definitionsBank)) fail('definitions.js: definitionsBank is not an array');

// 2. Validate BANK_COUNTS in index.html
const countsMatch = indexHtml.match(/window\.BANK_COUNTS\s*=\s*\{\s*main:\s*(\d+)\s*,\s*cpg:\s*(\d+)\s*\}/);
if (!countsMatch) {
  fail('index.html: missing window.BANK_COUNTS = { main: <n>, cpg: <n> }');
} else {
  const mainDeclared = Number(countsMatch[1]);
  const cpgDeclared = Number(countsMatch[2]);
  if (Array.isArray(qMain) && mainDeclared !== qMain.length) {
    fail(`index.html: BANK_COUNTS.main (${mainDeclared}) does not match qMain.length (${qMain.length})`);
  }
  if (Array.isArray(cpgBank) && cpgDeclared !== cpgBank.length) {
    fail(`index.html: BANK_COUNTS.cpg (${cpgDeclared}) does not match cpgBank.length (${cpgBank.length})`);
  }
}

// 3. Validate question schemas & cross-bank ID uniqueness
const globalIds = new Map();

function validateBank(name, arr, prefix) {
  if (!Array.isArray(arr)) return;
  arr.forEach((q, idx) => {
    const loc = `${name}[${idx}]`;
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      fail(`${loc}: question entry must be an object`);
      return;
    }

    for (const k of Object.keys(q)) {
      if (!ALLOWED_KEYS.has(k)) {
        fail(`${loc}: unexpected key "${k}"`);
      }
    }

    if (q.format !== undefined && q.format !== 'K') {
      fail(`${loc}: unexpected format value "${q.format}"`);
    }

    const qt = typeof q.question_text === 'string' ? q.question_text.trim() : '';
    if (!qt) fail(`${loc}: empty or non-string question_text`);

    const exp = typeof q.explanation === 'string' ? q.explanation.trim() : '';
    if (!exp) fail(`${loc}: empty or non-string explanation`);

    const id = q.id !== undefined ? q.id : prefix + textId(qt);
    if (!id || (typeof id !== 'string' && typeof id !== 'number')) {
      fail(`${loc}: invalid id "${id}"`);
    } else if (globalIds.has(id)) {
      fail(`${loc}: duplicate id "${id}" (already used by ${globalIds.get(id)})`);
    } else {
      globalIds.set(id, loc);
    }

    const opts = LETTERS
      .map(k => ({ k, t: q['option_' + k.toLowerCase()] }))
      .filter(o => o.t !== undefined && o.t !== null && o.t !== '');

    if (opts.length < 2) {
      fail(`${loc}: fewer than 2 options (${opts.length})`);
    }
    for (let i = 0; i < opts.length; i++) {
      if (opts[i].k !== LETTERS[i]) {
        fail(`${loc}: non-contiguous options (${opts.map(o => o.k).join(',')})`);
        break;
      }
    }

    const optTexts = opts.map(o => String(o.t).trim());
    if (new Set(optTexts).size !== optTexts.length) {
      fail(`${loc}: duplicate option texts`);
    }

    if (!LETTERS.includes(q.correct_option)) {
      fail(`${loc}: invalid correct_option "${q.correct_option}"`);
    } else if (!opts.some(o => o.k === q.correct_option)) {
      fail(`${loc}: correct_option "${q.correct_option}" does not match any populated option`);
    }

    const img = q.image_url || q.image;
    if (img !== undefined) {
      if (typeof img !== 'string' || !img.trim()) {
        fail(`${loc}: invalid image path`);
      } else {
        const imgPath = path.resolve(ROOT, img);
        if (!imgPath.startsWith(ROOT + path.sep) || !fs.existsSync(imgPath)) {
          fail(`${loc}: missing image file "${img}"`);
        }
      }
    }
  });
}

validateBank('qMain', qMain, '');
validateBank('cpgBank', cpgBank, 'cpg-');

// 4. Validate definitionsBank
if (Array.isArray(definitionsBank)) {
  definitionsBank.forEach((d, idx) => {
    if (!d || typeof d.term !== 'string' || !d.term.trim()) {
      fail(`definitionsBank[${idx}]: missing term`);
    }
    if (!d || typeof d.definition !== 'string' || !d.definition.trim()) {
      fail(`definitionsBank[${idx}]: missing definition`);
    }
  });
}

if (errors.length > 0) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  errors.slice(0, 50).forEach(e => console.error('  -', e));
  process.exit(1);
}

console.log(
  `Validation passed: ${qMain.length} main questions, ${cpgBank.length} CPG questions, ${definitionsBank.length} definitions, 0 errors.`
);
