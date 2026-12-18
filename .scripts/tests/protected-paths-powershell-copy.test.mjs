import assert from 'node:assert/strict';
import test from 'node:test';
import { shellWrites } from '../protected-paths.mjs';
import { PROTECTED, before, project, reason } from './protected-paths-fixture.mjs';

// cp is the alias of Copy-Item only on Windows: where the PowerShell tool runs elsewhere, cp is the program of the system, so
// with the PowerShell tool the writes of cp are those of the cmdlet reading, GNU's, and BSD's together. The cmdlet reading
// alone loses a -t folder, which GNU reads and Copy-Item has no such parameter for. .scripts is protected with its contents.
const NATIVE = ['cp -t .scripts a', 'cp -rt .scripts a', 'cp --target-directory=.scripts a', 'cp --target-directory .scripts a'];
// What the cmdlet reading finds stays: its -Destination, and a lowercase parameter that GNU reads as the flags -p -a -t h.
const CMDLET = ['cp -Destination .scripts a', 'cp -path a .scripts/x.mjs'];
const MESSAGE = new RegExp('^AGENTS\\.md: this command writes ".scripts", which the project protects '
  + '\\(permissions\\.deny or sandbox\\.filesystem\\.denyWrite in \\.claude/settings\\.json or \\.claude/settings\\.local\\.json\\); changing it needs the user\'s explicit authorization\\.$');

const run = (command, repo) => shellWrites(command, { readings: [true], cwd: repo.dir, root: repo.dir, paths: PROTECTED });

for (const command of [...NATIVE, ...CMDLET]) {
  test(`PowerShell: "${command}" writes the protected path, whether cp is Copy-Item or the program of the system`, (t) => {
    assert.equal(run(command, project(t)), '.scripts', command);
  });
  test(`claude: the PowerShell tool stops "${command}"`, (t) => {
    assert.match(reason('claude', before('claude', project(t), command, { tool_name: 'PowerShell' }), command), MESSAGE, command);
  });
}
