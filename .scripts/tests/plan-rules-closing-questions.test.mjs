// The rules that make every report of prompt-plan end with the questions of what it leaves open for the user, in every session:
// the Closing questions of SKILL.md, the questions of execution.md, the ℹ️ report of the dry run, and the readme that says it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { finalQuestions } from '../plan-stop-questions.mjs';
import { ROOT } from './support.mjs';

const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const skill = () => read('.agents', 'skills', 'prompt-plan', 'SKILL.md');
const reference = (name) => read('.agents', 'skills', 'prompt-plan', 'references', name);
const rules = (text) => text.split('\n').filter((line) => line.startsWith('- '));
const paragraphs = (text) => text.split(/\n\s*\n/).map((block) => block.replace(/\s+/g, ' '));
const carries = (text, ...patterns) => rules(text).some((line) => patterns.every((pattern) => pattern.test(line)));
const paragraphCarries = (text, ...patterns) => paragraphs(text).some((block) => patterns.every((pattern) => pattern.test(block)));
const section = (text, title) => text.split(/^## /m).find((block) => block.startsWith(`${title}\n`)) ?? '';

test('the question to execute the plan is asked as the Closing questions rule asks, and no rule leaves it to the prompt skill step 5', () => {
  assert.ok(carries(skill(), /^- Before presenting the report that delivers a new plan/, /as the Closing questions rule below asks/));
  assert.doesNotMatch(skill(), /as the prompt skill's step 5 asks a question/);
});

test('a blocking line makes the report say why it blocks and end by asking what each one needs under its own ID, never asking nothing', () => {
  assert.doesNotMatch(skill(), /ask nothing/);
  assert.ok(carries(skill(), /⚠️ that blocks/, /says why each of those lines blocks/, /instead of the question to execute/, /under its own ID/, /as the Closing questions rule below asks/));
  assert.ok(carries(skill(), /how to go on with a ❌, a 🚫, or a ⚠️ that blocks/, /leaving the plan as it is/, /execute only when the user asks in a later message/));
});

test('every later report on a plan with a fragment to execute and no execution running ends with the question to execute or the questions that still block', () => {
  assert.ok(carries(skill(), /^- Every later report on a plan with a fragment still to execute/, /while no execution of it runs/, /ends the same way/, /with the question to execute when no such line blocks it/));
  assert.ok(carries(skill(), /^- Every later report/, /the report of the turn that records the last answer that blocked it included/, /the questions of the lines that still block/));
});

test('the Closing questions rule asks them in every session, a deferral or acceptance neither drops nor answers them, and they fall back to the chat', () => {
  assert.equal(rules(skill()).filter((line) => line.startsWith('- Closing questions:')).length, 1);
  assert.ok(carries(skill(), /^- Closing questions:/, /are this skill's own and are asked in every session/, /neither drops nor answers them, and never chooses to execute/));
  assert.ok(carries(skill(), /^- Closing questions:/, /an instruction not to ask/, /acceptance of the recommended options/, /for the prompt skill's run, for the plan's preparation, or for an execution/));
  assert.ok(carries(skill(), /^- Closing questions:/, /in one round through the question mechanism named in the prompt skill's Client bindings/, /the recommended one, when it has one, first/));
  assert.ok(carries(skill(), /^- Closing questions:/, /when the session offers none, or it refuses the call/, /ask them in the chat as the last lines of the answer/, /one list item per question/, /a session that cannot receive a reply writes them there too and ends/));
});

test('no report on a plan ends with something open for the user and no question for it, deferred questions included, and one that leaves nothing asks nothing', () => {
  assert.ok(carries(section(skill(), 'Report'), /^- No report on a plan/, /ends with something open for the user and no question for it/, /decide, supply, accept, or authorize/, /as the Closing questions rule of Execution sets/));
  assert.ok(carries(section(skill(), 'Report'), /^- No report on a plan/, /reports instead of asking earlier/, /Precedence and Retention and limits do under a deferral/, /acted on from where that rule left the work/, /a report that leaves the user nothing and no line open asks nothing/));
});

test('each fragment not done at the end of an execution carries its own ID and question, and the pending ones are asked to run now or later unless a failed or blocked one stops it', () => {
  const execution = reference('execution.md');
  assert.ok(carries(execution, /^- Name each fragment that is not `done`/, /in a ⏳ line with its own ID and question/, /how to go on with a `failed` or `blocked` fragment/));
  assert.ok(carries(execution, /^- Name each fragment that is not `done`/, /unless such a fragment stops the execution/, /whether to run the `pending` ones now or leave them for later/, /with running them as the recommended option unless the user asked to stop/));
  assert.doesNotMatch(execution, /one that names the `pending` ones/);
});

test('the steps the change still needs go in one line under one ID and the one question the closing report requires, whose options are the steps the user can authorize and no requirement forbids', () => {
  const execution = reference('execution.md');
  const step = /^- The steps the change still needs to take effect go in one ⏳ line that lists each with what it waits on/;
  assert.equal(rules(execution).filter((line) => line.startsWith('- The ⏳ lines for the steps')).length, 0);
  assert.equal(rules(execution).filter((line) => line.startsWith('- Each ⏳ line for a step')).length, 0);
  assert.ok(carries(execution, step, /under one ID and one question, the one the improved prompt's closing report requires: it says, with the same plain yes or no as the report's opening sentence, whether the work is done and what is left/));
  assert.ok(carries(execution, step, /its options are the steps the user can authorize and no requirement of the prompt forbids, such as a commit, a push, or a deploy, with leaving them for later as the last one/));
  assert.ok(carries(execution, step, /a step that waits on a ⚠️ risk, on another person, or on fragments still to execute says what it waits on and is no option, the risk and the fragments carrying their own question/));
  assert.ok(carries(execution, step, /a step a requirement of the prompt forbids names that requirement and is no option, the open decisions that question would offer are asked under their own ID instead, and with no option left its question offers leaving them as they are, recommended, or another instruction from the user\.$/));
  assert.doesNotMatch(execution, /it is not asked/);
});

test('a line of fragments not done stays open and is never marked answered, and the final response repeats its question when the answer leaves them so', () => {
  const pending = /^- Name each fragment that is not `done`/;
  assert.ok(carries(reference('execution.md'), pending, /with running them as the recommended option unless the user asked to stop; such a line stays open while its fragments are not `done` and is never marked answered, and when the user's answer leaves them so, the final response repeats its question, which lets the turn end with them open\.$/));
});

test('a refused stop asks about the rest in the final response when the tool reads its questions there', () => {
  assert.ok(carries(reference('execution.md'), /^- When a tool of the session refuses a stop/, /ask about the rest, in the final response when that tool reads its questions there, and end only in one of the two ways above\.$/));
});

test('a line the dry run cannot run is reported as ℹ️ with the fragment and check line that measure it, and as 🚫 only when no fragment measures it', () => {
  const workspace = reference('plan-workspace.md');
  assert.doesNotMatch(workspace.replace(/\s+/g, ' '), /is 🚫 not measured|and 🚫 naming the lines that could not run/);
  assert.ok(paragraphCarries(workspace, /is not measured, reported as ℹ️ naming the fragment and the check line that measure it when that fragment executes/, /\]\(warning-triage\.md\) reports a deferred measurement/, /or as 🚫 with its reason when no fragment's execution measures it/));
  assert.ok(paragraphCarries(workspace, /and ℹ️ or 🚫, as above, naming the lines that could not run, each on its own line/));
});

test('the readme says the closing questions are the skill own, asked in every session, never choose to execute, and pending fragments carry theirs', () => {
  const readme = read('.readme', '90-agent-skills.md');
  assert.doesNotMatch(readme, /no pregunta, dice por qué frena cada ⚠️/);
  assert.ok(paragraphCarries(readme, /Estas preguntas de cierre son de la skill y se hacen en toda sesión/, /nunca elige ejecutar/, /en el chat como últimas líneas de la respuesta/));
  assert.ok(paragraphCarries(readme, /Ningún informe termina con algo abierto para el usuario y sin su pregunta/, /los fragmentos `pending` que quedan llevan la pregunta de si correrlos ahora/));
  assert.match(readme.replace(/\s+/g, ' '), /una comprobación que el ensayo no puede correr y que un fragmento mide al ejecutarse cuenta como ℹ️/i);
});

test('an answer that chooses to execute is the user request after the report of the later-reports rule, not an execution inside it', () => {
  assert.ok(carries(skill(), /^- Every later report on a plan with a fragment still to execute/, /and otherwise with the questions of the lines that still block; an answer that chooses to execute is the user's request after that report\.$/));
});

test('the chat fallback of the closing questions applies when the session offers none or refuses the call, as list items whose first line ends with the question mark and options indented under it', () => {
  const closing = /^- Closing questions:/;
  assert.ok(carries(skill(), closing, /for the prompt skill's run, for the plan's preparation, or for an execution neither drops nor answers them/));
  assert.ok(carries(skill(), closing, /when the session offers none, or it refuses the call, ask them in the chat as the last lines of the answer/));
  assert.ok(carries(skill(), closing, /one list item per question, whose first line starts with its ID when it has one and ends with the question mark, with its options and the recommended one marked on lines indented under it/));
});

test('the closing questions of an execution go in the final response where a receipts hook records no answer, and a subagent returns them as Handoff lines', () => {
  assert.ok(carries(skill(), /^- Closing questions:/, /Where a hook of the project keeps receipts and records no answer given through that mechanism/, /an execution's closing questions go in the final response instead, in that format, where that hook reads them/));
  assert.ok(carries(skill(), /^- Closing questions:/, /A subagent never asks them: it returns each as a `Handoff` line/, /\]\(references\/execution\.md\) sets, and the coordinator asks it\.$/));
});

test('the stop hook reads a chat question whose first line ends with the question mark and options indented under it, and none when the options share that line', () => {
  const stop = (last_assistant_message) => finalQuestions({ hook_event_name: 'Stop', last_assistant_message }, false);
  const question = '- [P-01] Should I run fragment 02 now or leave it pending?';
  assert.deepEqual(stop(`Report.\n\n${question}\n  - Run it now (recommended)\n  - Leave it pending`).map(({ id }) => id), ['P-01']);
  assert.deepEqual(stop(`Report.\n\n${question} Run it now (recommended) or leave it pending`), []);
});

test('the readme carries the preparation or execution deferral, the final response for receipts hooks, the Handoff line, and the prompt requirement that forbids a step', () => {
  const readme = read('.readme', '90-agent-skills.md');
  assert.ok(paragraphCarries(readme, /que el usuario dio para la corrida de `prompt`, la preparación del plan o una ejecución no las omite ni las contesta/, /van en la respuesta final, donde ese hook las lee/));
  assert.ok(paragraphCarries(readme, /entrega cada una como línea `Handoff`/, /y la coordinadora pregunta/, /que ningún requisito del prompt prohíbe/, /son las opciones de una sola pregunta con un identificador/, /sin marca de contestada/));
});

test('the report lists the steps the change still needs in one ⏳ line, each with what it waits on, and the readme says it', () => {
  const flat = (text) => text.replace(/\s+/g, ' ');
  assert.ok(carries(section(skill(), 'Report'), /^- After each execution that runs the fragment that holds the final run/, /Its ⏳ lines include one that lists each step the change still needs to take effect that was not taken/, /each with what it waits on/));
  assert.doesNotMatch(flat(skill()), /include one for each step/);
  assert.ok(flat(read('.readme', '90-agent-skills.md')).includes('lista en una sola línea ⏳ cada paso que le falta para surtir efecto'));
});
