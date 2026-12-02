import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { ROOT, run, startRepo } from './support.mjs';

// run-checks.mjs reports the prompt-plan skill tests as skipped in a local run that has no uncommitted change in the prompt
// or prompt-plan skill, those tests, the helpers they share, the shared support module, or .scripts/safe-fs.mjs, which the
// skill's check-state.mjs imports. The tests that read other files, such as AGENTS.md or the readme documents, are named
// plan-rules-*.test.mjs, run with the hook tests, and never take part in that decision. Each case starts a throwaway
// repository that holds a committed copy of the launcher, changes one path, and reads whether the launcher skipped that
// step; the other steps of the run are not read.
const STEP = 'prompt-plan skill tests';
const PASSING = "import test from 'node:test';\ntest('passes', () => {});\n";
const FILES = {
  '.scripts/tests/other.test.mjs': PASSING,
  '.scripts/tests/support.mjs': 'export const a = 1;\n',
  '.scripts/tests/prompt-plan-one.test.mjs': PASSING,
  '.scripts/tests/prompt-plan-red-fixture.mjs': 'export const a = 1;\n',
  '.scripts/tests/prompt-plan-cache-plan.mjs': 'export const a = 1;\n',
  '.scripts/tests/plan-rules-closing-questions.test.mjs': PASSING,
  '.scripts/tests/notes.md': 'notes\n',
  '.scripts/safe-fs.mjs': 'export const a = 1;\n',
  '.scripts/plan-stop-questions.mjs': 'export const a = 1;\n',
  '.agents/skills/prompt-plan/SKILL.md': 'skill\n',
  '.agents/skills/prompt/references/implementation-prompts.md': 'prompts\n',
  '.agents/skills/other/SKILL.md': 'skill\n',
  '.agents/skills/commit/SKILL.md': 'skill\n',
  '.agents/instructions/07-interface.md': 'instructions\n',
  'AGENTS.md': 'agents\n',
  '.readme/90-agent-skills.md': 'readme\n',
};

function skipped(repo) {
  // CI=true would always run the step, and a test runner's own variable would make a nested node --test act as its child.
  const env = { ...process.env, CI: 'false' };
  delete env.NODE_TEST_CONTEXT;
  const { stdout } = run(process.execPath, ['.scripts/run-checks.mjs'], { cwd: repo.dir, env });
  const line = stdout.split('\n').find((row) => new RegExp(`^(?:SKIP|BLOCKED|PASS|FAIL) ${STEP}`).test(row));
  assert.ok(line, `the step is reported:\n${stdout}`);
  return line.startsWith('SKIP ');
}

const change = {
  'a modified test': (repo) => repo.write('.scripts/tests/prompt-plan-one.test.mjs', `${PASSING}// changed\n`),
  'a new test': (repo) => repo.write('.scripts/tests/prompt-plan-two.test.mjs', PASSING),
  'a modified helper': (repo) => repo.write('.scripts/tests/prompt-plan-red-fixture.mjs', 'export const a = 2;\n'),
  'a new helper': (repo) => repo.write('.scripts/tests/prompt-plan-new-fixture.mjs', 'export const a = 1;\n'),
  'a new test whose name has a space': (repo) => repo.write('.scripts/tests/prompt-plan-a b.test.mjs', PASSING),
  'a deleted helper': (repo) => repo.git('rm', '-q', '--', '.scripts/tests/prompt-plan-cache-plan.mjs'),
  'the shared support module': (repo) => repo.write('.scripts/tests/support.mjs', 'export const a = 2;\n'),
  'a file of the skill': (repo) => repo.write('.agents/skills/prompt-plan/SKILL.md', 'changed\n'),
  'a file of the prompt skill': (repo) => repo.write('.agents/skills/prompt/references/implementation-prompts.md', 'changed\n'),
  'the safe file system module': (repo) => repo.write('.scripts/safe-fs.mjs', 'export const a = 2;\n'),
};

const unrelated = {
  'the root AGENTS.md': (repo) => repo.write('AGENTS.md', 'changed\n'),
  'the agent skills readme': (repo) => repo.write('.readme/90-agent-skills.md', 'changed\n'),
  'the plan stop questions script': (repo) => repo.write('.scripts/plan-stop-questions.mjs', 'export const a = 2;\n'),
  'another skill': (repo) => repo.write('.agents/skills/commit/SKILL.md', 'changed\n'),
  'an instruction module': (repo) => repo.write('.agents/instructions/07-interface.md', 'changed\n'),
  'a plan rules test': (repo) => repo.write('.scripts/tests/plan-rules-closing-questions.test.mjs', `${PASSING}// changed\n`),
  'a new backup of the shared support module': (repo) => repo.write('.scripts/tests/support.mjs.bak', 'export const a = 1;\n'),
  'a new leftover of a helper': (repo) => repo.write('.scripts/tests/prompt-plan-x.mjs.orig', 'export const a = 1;\n'),
};

for (const [name, edit] of Object.entries(change)) {
  test(`a local run does not skip the prompt-plan skill tests when ${name} has an uncommitted change`, (t) => {
    const repo = startRepo(t, FILES);
    assert.equal(skipped(repo), true, 'a clean tree skips them');
    edit(repo);
    assert.equal(skipped(repo), false);
  });
}

for (const [name, edit] of Object.entries(unrelated)) {
  test(`a local run still skips the prompt-plan skill tests when only ${name} has an uncommitted change`, (t) => {
    const repo = startRepo(t, FILES);
    assert.equal(skipped(repo), true, 'a clean tree skips them');
    edit(repo);
    assert.equal(skipped(repo), true);
  });
}

test('a local run skips the prompt-plan skill tests when only other paths have uncommitted changes', (t) => {
  const repo = startRepo(t, FILES);
  repo.write('.scripts/tests/other.test.mjs', `${PASSING}// changed\n`);
  repo.write('.scripts/tests/notes.md', 'changed\n');
  repo.write('.scripts/tests/prompt-plan-notes.md', 'new\n');
  repo.write('.scripts/tests/other-fixture.mjs', 'export const a = 1;\n');
  repo.write('.scripts/other.mjs', 'export const a = 1;\n');
  repo.write('.agents/skills/other/SKILL.md', 'changed\n');
  assert.equal(skipped(repo), true);
});

// The skip decision above only watches what the slow step depends on, so a test named prompt-plan-*.mjs that reads
// elsewhere would go stale without a local run noticing. The guard below checks those forms statically, not every possible read.
const TESTS = join(ROOT, '.scripts', 'tests');
const inside = (base, path) => !relative(base, path).startsWith('..') && !isAbsolute(relative(base, path));
const triggers = (target) => [join(TESTS, 'support.mjs'), join(ROOT, '.scripts', 'safe-fs.mjs')].includes(target)
  || ['prompt-plan', 'prompt'].some((skill) => inside(join(ROOT, '.agents', 'skills', skill), target))
  || (dirname(target) === TESTS && /^prompt-plan-.*\.mjs$/.test(basename(target)));
// Imports: import/export ... from '…' and import '…' at column 0, and import('…') with a literal, none inside a string, template or comment;
// names: a literal, in any quote, that is or starts with one, wherever it is.
const importSpecifier = /^(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"]+)\1|^import\s*(['"])([^'"]+)\3|\bimport\(\s*(['"])([^'"]+)\5\s*\)/gm;
const namedPath = /(['"`])(?:\.readme|\.docs|AGENTS\.md|instructions)\1|(['"`])(?:\.readme\/|\.docs\/|\.agents\/instructions)/g;
const literal = /\/\/.*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
// What a source imports from outside the files that trigger the step, or names of the repository's documents and instructions.
function outsideReads(source) {
  const at = (match) => `line ${source.slice(0, match.index).split('\n').length}`;
  const inLiteral = (match) => [...source.matchAll(literal)].some((token) => token.index < match.index && match.index < token.index + token[0].length);
  const imports = [...source.matchAll(importSpecifier)].filter((match) => !inLiteral(match)).map((match) => [match, match[2] ?? match[4] ?? match[6]]);
  return [...imports.filter(([, specifier]) => specifier.startsWith('.') && !triggers(resolve(TESTS, specifier)))
    .map(([match, specifier]) => `${at(match)} imports ${specifier}`),
  ...[...source.matchAll(namedPath)].map((match) => `${at(match)} names ${match[0]}`)];
}

test('outsideReads flags an import outside the files that trigger the step and a named document or instruction, and nothing else', () => {
  const flagged = {
    'a default import in single quotes': "import x from './plan-stop-fixture.mjs';",
    'a named import over several lines': "import {\n  a,\n  b,\n} from '../plan-stop-questions.mjs';",
    'a default import after a closed template literal': "const s = `\nx\n`;\nimport x from './plan-stop-fixture.mjs';",
    'a side effect import': "import './plan-stop-fixture.mjs';", 'a side effect import in double quotes': 'import "../plan-stop-questions.mjs";',
    'a re-export of everything': "export * from '../plan-stop-questions.mjs';", 'a re-export of names in double quotes': 'export { a } from "../plan-stop-questions.mjs";',
    'a dynamic import in single quotes': "const m = await import('../../.agents/skills/commit/x.mjs');", 'a dynamic import in double quotes': 'const m = await import("../../.agents/skills/commit/x.mjs");',
    'a script of another skill': "import { x } from '../../.agents/skills/commit/x.mjs';", 'a script outside the tests folder that does not trigger the step': "import { x } from '../other.mjs';",
    'the readme folder in single quotes': "join(ROOT, '.readme', 'x.md');", 'the docs folder in double quotes': 'join(ROOT, ".docs", "x.md");',
    'AGENTS.md in backticks': 'readFileSync(`AGENTS.md`);', 'the instructions folder': "join(ROOT, '.agents', 'instructions');",
    'a path under the readme folder': "readFileSync('.readme/90-agent-skills.md');", 'a path under the docs folder in double quotes': 'readFileSync(".docs/product.md");',
    'a path under the instructions folder in backticks': 'readFileSync(`.agents/instructions/02-change-workflow.md`);',
  };
  for (const [name, source] of Object.entries(flagged)) assert.equal(outsideReads(source).length, 1, `flags ${name}`);
  const allowed = {
    'the shared support module': "import { ROOT } from './support.mjs';", 'a helper named prompt-plan-*.mjs': "import { plan } from './prompt-plan-cache-plan.mjs';",
    'a script of the skill': "import { check } from '../../.agents/skills/prompt-plan/scripts/node/check-state.mjs';", 'a file of the prompt skill': "import { x } from '../../.agents/skills/prompt/x.mjs';", 'the safe file system module': "import { x } from '../safe-fs.mjs';",
    'a node: module': "import { readFileSync } from 'node:fs';",
    'a dynamic import that is not a literal': 'const m = await import(pathToFileURL(file));',
    'an import inside a quoted string': "const s = \"import { x } from './lib.mjs';\\n\";",
    'an import at column 0 inside a multi-line template literal': "const s = `\nimport { x } from './lib.mjs';\n`;",
  };
  for (const [name, source] of Object.entries(allowed)) assert.deepEqual(outsideReads(source), [], `does not flag ${name}`);
});

test('a prompt-plan test of the slow step imports nothing outside the files that trigger the step and names no document or instruction of the repository', () => {
  const problems = readdirSync(TESTS).filter((file) => file.startsWith('prompt-plan-') && file.endsWith('.mjs'))
    .flatMap((name) => outsideReads(readFileSync(join(TESTS, name), 'utf8')).map((read) => `${name} ${read}`));
  assert.deepEqual(problems, [], `${problems.join('; ')}: a test that reads outside the skill is named plan-rules-*.test.mjs, `
    + 'not prompt-plan-*, so that the slow step does not depend on files its skip decision never watches');
});
