import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const BASE_REF = 'origin/developer';
const MIGRATION_DIR = 'src/database/migrations';
const SCRIPT_NAME = 'check-migrations-additive.mjs';
const EXCERPT_MAX_LENGTH = 160;

const STATEMENT_RULES = [
  { rule: 'DROP TABLE', pattern: /\bDROP\s+TABLE\b/gi },
  { rule: 'DROP COLUMN', pattern: /\bDROP\s+COLUMN\b/gi },
  { rule: 'RENAME', pattern: /\bRENAME\b/gi },
  { rule: 'ALTER COLUMN TYPE', pattern: /\bALTER\s+COLUMN\b[^;]*?\bTYPE\b/gi },
  { rule: 'TRUNCATE', pattern: /\bTRUNCATE\b/gi },
];

const DELETE_WITHOUT_WHERE = /\bDELETE\s+FROM\b[^;]*/gi;
const ALLOW_DESTRUCTIVE = /(^|\n)[ \t]*\/\/[^\n]*\ballow-destructive:[ \t]*\S/;
const DOWN_METHOD = /\b(?:public\s+|private\s+|protected\s+)?async\s+down\s*\(|\bdown\s*\(/g;
const DOWN_SQL_BINDING = /\b(?:const|let|var)\s+DOWN_SQL\s*=/g;

/**
 * Destructive statements in a migration's up() SQL.
 * `down()` and a `DOWN_SQL` binding are ignored.
 * A line `// allow-destructive: <reason>` exempts the file.
 * @param {string} source
 * @returns {{ rule: string, excerpt: string }[]}
 */
export function findDestructiveStatements(source) {
  if (typeof source !== 'string' || source.length === 0) {
    return [];
  }
  if (ALLOW_DESTRUCTIVE.test(source)) {
    return [];
  }
  const upRegion = stripSqlComments(stripJsComments(removeDownRegions(source)));
  return scanDestructiveSql(upRegion);
}

function scanDestructiveSql(sql) {
  const hits = [];
  for (const statementRule of STATEMENT_RULES) {
    statementRule.pattern.lastIndex = 0;
    let match = statementRule.pattern.exec(sql);
    while (match !== null) {
      hits.push({ rule: statementRule.rule, excerpt: excerptOf(match[0]) });
      match = statementRule.pattern.exec(sql);
    }
  }
  DELETE_WITHOUT_WHERE.lastIndex = 0;
  let deleteMatch = DELETE_WITHOUT_WHERE.exec(sql);
  while (deleteMatch !== null) {
    if (!/\bWHERE\b/i.test(deleteMatch[0])) {
      hits.push({ rule: 'DELETE FROM without WHERE', excerpt: excerptOf(deleteMatch[0]) });
    }
    deleteMatch = DELETE_WITHOUT_WHERE.exec(sql);
  }
  return hits;
}

function excerptOf(text) {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= EXCERPT_MAX_LENGTH) {
    return collapsed;
  }
  return collapsed.slice(0, EXCERPT_MAX_LENGTH);
}

function removeDownRegions(source) {
  let text = source;
  let guard = 0;
  while (guard < 20) {
    const range = findDownMethodRange(text);
    if (range === null) {
      break;
    }
    text = text.slice(0, range.start) + text.slice(range.end);
    guard += 1;
  }
  return removeDownSqlBindings(text);
}

function findDownMethodRange(source) {
  DOWN_METHOD.lastIndex = 0;
  let match = DOWN_METHOD.exec(source);
  while (match !== null) {
    if (!isInsideString(source, match.index)) {
      const brace = source.indexOf('{', match.index);
      if (brace >= 0) {
        const close = findMatchingBrace(source, brace);
        if (close >= 0) {
          return { start: match.index, end: close + 1 };
        }
      }
    }
    match = DOWN_METHOD.exec(source);
  }
  return null;
}

function removeDownSqlBindings(source) {
  let text = source;
  let guard = 0;
  while (guard < 20) {
    DOWN_SQL_BINDING.lastIndex = 0;
    let match = DOWN_SQL_BINDING.exec(text);
    let removed = false;
    while (match !== null) {
      if (!isInsideString(text, match.index)) {
        const valueEnd = endOfAssignedValue(text, match.index + match[0].length);
        text = text.slice(0, match.index) + text.slice(valueEnd);
        removed = true;
        break;
      }
      match = DOWN_SQL_BINDING.exec(text);
    }
    if (!removed) {
      break;
    }
    guard += 1;
  }
  return text;
}

function endOfAssignedValue(source, index) {
  let i = index;
  while (i < source.length && /\s/.test(source[i])) {
    i += 1;
  }
  if (source[i] === "'" || source[i] === '"' || source[i] === '`') {
    i = endOfQuoted(source, i);
  } else {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      if (c === "'" || c === '"' || c === '`') {
        i = endOfQuoted(source, i);
        continue;
      }
      if (c === '(' || c === '{' || c === '[') {
        depth += 1;
      } else if (c === ')' || c === '}' || c === ']') {
        depth = Math.max(0, depth - 1);
      } else if (c === ';' && depth === 0) {
        break;
      }
      i += 1;
    }
  }
  if (source[i] === ';') {
    i += 1;
  }
  return i;
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let i = openIndex;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "'" || c === '"' || c === '`') {
      i = endOfQuoted(source, i);
      continue;
    }
    if (c === '/' && next === '/') {
      const newline = source.indexOf('\n', i);
      i = newline === -1 ? source.length : newline + 1;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (c === '{') {
      depth += 1;
    } else if (c === '}') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

function isInsideString(source, index) {
  let i = 0;
  while (i < index) {
    const c = source[i];
    if (c === "'" || c === '"' || c === '`') {
      const end = endOfQuoted(source, i);
      if (index < end) {
        return true;
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return false;
}

function endOfQuoted(source, start) {
  const quote = source[start];
  let i = start + 1;
  while (i < source.length) {
    if (source[i] === '\\') {
      i += 2;
      continue;
    }
    if (source[i] === quote) {
      return i + 1;
    }
    i += 1;
  }
  return source.length;
}

function stripJsComments(source) {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "'" || c === '"' || c === '`') {
      const end = endOfQuoted(source, i);
      out += source.slice(i, end);
      i = end;
      continue;
    }
    if (c === '/' && next === '/') {
      const newline = source.indexOf('\n', i);
      i = newline === -1 ? source.length : newline;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

function stripSqlComments(source) {
  const withoutLine = source.replace(/(^|\s)--[^\n]*/g, '$1');
  return withoutLine.replace(/\/\*[\s\S]*?\*\//g, '');
}

function listChangedMigrationFiles() {
  const output = execFileSync(
    'git',
    [
      'diff',
      '--name-only',
      '--diff-filter=ACMR',
      `${BASE_REF}...HEAD`,
      '--',
      MIGRATION_DIR,
    ],
    { encoding: 'utf8' },
  );
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.endsWith('.ts') || line.endsWith('.js') || line.endsWith('.mjs'));
}

function main() {
  let files;
  try {
    files = listChangedMigrationFiles();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Could not diff migrations against ${BASE_REF}: ${message}\n`);
    process.exit(1);
  }

  let failed = false;
  for (const file of files) {
    let source;
    try {
      source = readFileSync(file, 'utf8');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`${file}: unreadable (${message})\n`);
      failed = true;
      continue;
    }
    for (const hit of findDestructiveStatements(source)) {
      process.stderr.write(`${file}: ${hit.rule}\n`);
      failed = true;
    }
  }
  if (failed) {
    process.exit(1);
  }
}

const entry = process.argv[1];
if (typeof entry === 'string' && path.basename(entry) === SCRIPT_NAME) {
  main();
}
