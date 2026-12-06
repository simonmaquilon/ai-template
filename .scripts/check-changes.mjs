#!/usr/bin/env node
// Reports violations of the change register schema (10-documents.md, 11-pending-work.md), without copying row
// contents: a state other than entregado or descartado, a malformed or duplicate ID, and the TODO row beside real
// changes. A file that is missing, outside the repository, or not a regular file is no register.
import { readBlocks } from './markdown/blocks.mjs';
import { cells, escapeText, splitCode } from './markdown/inline.mjs';
import { readRegister } from './register-file.mjs';

const path = '.docs/changes.md';
const text = readRegister(path);
if (text === null) process.exit(0);

const blocks = readBlocks(text);
const states = new Set(['entregado', 'descartado']);
const value = (cell) => splitCode(cell.trim(), (content) => content.trim()).trim();
const seen = new Set(), placeholders = [], findings = [];
let real = false;
for (const table of blocks.tables) {
  const start = table.rows[0];
  const header = cells(blocks.texts[start]).map(value);
  const idColumn = header.indexOf('ID'), stateColumn = header.indexOf('Estado');
  if (idColumn < 0 || stateColumn < 0) continue;
  for (const line of table.rows.slice(2)) {
    const row = cells(blocks.texts[line]);
    const id = value(row[idColumn] ?? ''), state = value(row[stateColumn] ?? '');
    if (id === 'TODO') { placeholders.push(line); continue; }
    if (!id) continue;
    real = true;
    if (!states.has(state)) findings.push([line, 'state is invalid', '10-documents.md']);
    if (!/^[A-Z]+-\d+[A-Z]?$/.test(id)) findings.push([line, 'ID is malformed', '11-pending-work.md']);
    if (seen.has(id)) findings.push([line, 'duplicate ID', '11-pending-work.md']);
    seen.add(id);
  }
}
if (real) for (const line of placeholders) findings.push([line, 'TODO coexists with a change', '10-documents.md']);
// Array.prototype.sort is stable, so findings on one line keep their order of detection.
for (const [line, message, rule] of findings.sort((a, b) => a[0] - b[0])) {
  console.log(`${escapeText(path)}:${line + 1}: ${message} (${rule}; .docs/changes.md schema)`);
}
