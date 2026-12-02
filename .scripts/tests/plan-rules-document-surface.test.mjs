// The rules that tie the reference material of a change to the statements it makes false or the behavior it leaves undescribed:
// the surface enumeration of implementation-prompts.md, the check of plan-workspace.md, and the readme that says it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT } from './support.mjs';

const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const implementation = () => read('.agents', 'skills', 'prompt', 'references', 'implementation-prompts.md');
const workspace = () => read('.agents', 'skills', 'prompt-plan', 'references', 'plan-workspace.md');
const rules = (text) => text.split('\n').filter((line) => line.startsWith('- '));
const carries = (text, ...patterns) => rules(text).some((line) => patterns.every((pattern) => pattern.test(line)));
const section = (text, title) => text.split(/^## /m).find((block) => block.startsWith(`${title}\n`)) ?? '';
const flatten = (text) => text.replace(/\s+/g, ' ').trim();

// The one rule line that starts with the given text.
const ruleStarting = (text, prefix) => {
  const found = rules(text).filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `exactly one rule starts with "${prefix}"`);
  return found[0];
};
// Every clause is asserted as a literal substring of the line, so a failure names the clause that is missing.
const holds = (line, ...clauses) => {
  for (const clause of clauses) assert.ok(line.includes(clause), `the rule holds: ${clause}`);
};
const enumerationRule = () => ruleStarting(implementation(), '- In that enumeration, an item of reference material');
const checkRule = () => ruleStarting(workspace(), '- A check demands only what its criterion states');

test('an item of reference material applies only when the change makes a statement in it false or leaves behavior it documents undescribed, and its line quotes that statement or names that behavior', () => {
  holds(enumerationRule(),
    'applies only when the change makes a statement in it false, or adds or alters behavior that it documents and would leave undescribed',
    'its line quotes each statement the change makes false, as its file holds it, or names that behavior');
});

test('reference material the change only reads is discarded with that reason', () => {
  holds(enumerationRule(),
    'reference material the change only reads, as a rule it follows or as context for it, is discarded with that reason');
});

test('an item the target project rules forbid editing is discarded naming that rule, its false statement is a pending risk naming its owner, and the criterion covers only what the change may edit', () => {
  holds(enumerationRule(),
    "An item the target project's rules forbid editing, such as a file another source owns, is discarded naming that rule",
    'is reported as a pending risk that names its owner',
    'a criterion that no statement is left false covers only the reference material the change may edit');
});

test('a check demands only what its criterion states and never fails a file for being unchanged or for any other condition the criterion does not require', () => {
  holds(checkRule(),
    'A check demands only what its criterion states: it never fails a file for being unchanged, or for any other condition, that the criterion does not require.');
});

test('a check of the criterion that no statement is left false judges statements, never whether a file differs from a base', () => {
  holds(checkRule(),
    "judges statements, never whether a file differs from a base: the statements the criterion names and, when the prompt requires the prompt skill's enumeration of the surface, the statements its applies items name.");
});

test('the fragment that builds the enumeration saves one evidence line per statement, and the check of a prompt that requires the enumeration fails while that evidence is missing', () => {
  holds(checkRule(),
    "The fragment that builds that enumeration saves, with `node check/evidence.mjs` under a name the check reads through `lib`'s `latestEvidence`, one line per such statement with its file and its text as the file holds it, or no line when no applies item quotes one, and the check of a prompt that requires the enumeration fails while that evidence is missing.");
});

test('a statement passes when its file no longer holds its text after redact, or when a saved review names it as still true with who reviewed it and what shows it, and a statement with neither fails', () => {
  holds(checkRule(),
    "A statement passes when its file, read at the path the change leaves it and holding nothing once deleted, no longer holds that text, both compared after `lib`'s `redact`, which the saved evidence went through, and with each run of white space read as one space, or when the latest review saved the same way, which lists every statement it found still true, names it, with who reviewed it, someone that did not write the change when the session offers one, and the file and line or the command output that shows it; a statement with neither fails.");
});

test('the check reads no applies item that names a behavior and no discarded item, and a statement false in a file the project forbids editing stays a pending risk outside this criterion', () => {
  holds(checkRule(),
    "The check reads no applies item that names a behavior instead of a statement, and no discarded item: a statement the change makes false in an item the project's rules forbid editing stays the pending risk the prompt skill's enumeration rule reports, outside this criterion.");
});

test('correcting a check that demanded more than its criterion follows the rule above, and a check brought back to what its criterion states does not count as more permissive', () => {
  const line = checkRule();
  holds(line,
    "Correcting a check that demanded more than its criterion follows the rule above for a script shown not to measure what a criterion states, and a check brought back to what its criterion states does not count as more permissive wherever this skill forbids that.");
  assert.ok(carries(workspace(), /^- `check\/`:/, /never make the check more permissive/));
});

test('the readme section ends its paragraph with the rule that a check demands only what its criterion states, after the sentence that ports the checks to a project without Node', () => {
  const flat = flatten(section(read('.readme', '90-agent-skills.md'), 'Planes de cambio con `prompt-plan`'));
  const sentences = [
    'Una comprobación exige solo lo que dice su criterio: nunca da por fallido un archivo por no haber cambiado, ni por ninguna otra condición, que el criterio no exija.',
    'La de un criterio de que ninguna frase de la documentación queda falsa juzga frases, nunca si un archivo difiere de una base: las que nombra el criterio y, cuando el prompt exige la enumeración de la superficie del cambio que define la skill `prompt`, las que citan sus elementos marcados como aplicables.',
    'El fragmento que construye la enumeración guarda como evidencia una línea por frase, con su archivo y su texto tal como el archivo lo tiene, o ninguna si ningún elemento aplicable cita una, y sin esa evidencia la comprobación de un prompt que exige la enumeración falla.',
    'Una frase pasa si su archivo, leído en la ruta donde lo deja el cambio y sin texto alguno si lo borró, ya no tiene ese texto, comparados ambos con el mismo enmascarado de secretos que aplica la evidencia y con cada tramo de espacios en blanco leído como un solo espacio, o si la última revisión guardada del mismo modo, que lista todas las frases que halló ciertas, la deja como cierta, con quién la revisó, alguien que no escribió el cambio cuando la sesión lo ofrece, y el archivo y la línea o la salida del comando que lo muestra; una frase sin ninguna de las dos falla.',
    'La comprobación no lee los elementos que nombran un comportamiento en vez de una frase ni los descartados: la frase que el cambio vuelve falsa en un documento que las reglas del proyecto prohíben editar queda como riesgo pendiente, fuera de ese criterio.',
  ];
  for (const sentence of sentences) assert.ok(flat.includes(sentence), `the section holds: ${sentence}`);
  assert.ok(flat.includes(sentences.join(' ')), 'the five sentences follow one another as one block');
  const paragraph = section(read('.readme', '90-agent-skills.md'), 'Planes de cambio con `prompt-plan`')
    .split(/\n\s*\n/).map(flatten).find((block) => block.includes(sentences[0]));
  assert.ok(paragraph, 'a paragraph of the section holds the block');
  assert.ok(paragraph.endsWith(sentences[4]), 'the paragraph ends with the last sentence of the block');
  const ports = flat.indexOf('En un proyecto que no puede ejecutar Node los porta');
  assert.ok(ports >= 0, 'the section says what a project that cannot run Node does');
  assert.ok(ports < flat.indexOf('Una comprobación exige solo'), 'the Node sentence comes before the rule');
});

test('the surface enumeration still keeps only the categories the target project has, and the workspace still has one check/ rule', () => {
  const at = (lines, prefix) => lines.findIndex((line) => line.startsWith(prefix));
  const implementationLines = rules(implementation());
  const workspaceLines = rules(workspace());
  assert.ok(carries(implementation(), /^- When a broad draft adds or changes a capability/, /require the enumeration\.$/));
  assert.ok(carries(implementation(), /^- Build that enumeration from categories that survive any stack/, /Keep only the categories the target project actually has\.$/));
  assert.ok(carries(implementation(), /^- The enumeration belongs to broad drafts only\./, /It is a scale rule, not a default for every draft\.$/));
  assert.equal(at(implementationLines, '- In that enumeration, an item of reference material'), at(implementationLines, '- Build that enumeration') + 1);
  assert.equal(at(implementationLines, '- The enumeration belongs to broad drafts only.'), at(implementationLines, '- In that enumeration, an item of reference material') + 1);
  assert.equal(workspaceLines.filter((line) => line.startsWith('- `check/`:')).length, 1);
  assert.ok(carries(workspace(), /^- `check\/`:/, /and stop every server and browser they start\.$/));
  assert.equal(at(workspaceLines, '- A check demands only what its criterion states'), at(workspaceLines, '- `check/`:') + 1);
  assert.equal(at(workspaceLines, '- In build fragments, use'), at(workspaceLines, '- A check demands only what its criterion states') + 1);
});
