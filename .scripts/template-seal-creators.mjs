// What a shell command creates, for the template seal's guard in check-write-scope.mjs, read from the command's words as
// protected-paths.mjs reads them: touch makes its operands, except the reference file or time one of its options names;
// mv, cp, install, and ln make their destination and, since only the file system tells whether it is a folder, the file
// of each operand's name inside it, where the destination among those operands only names a path nothing guards. The
// destination and the operands are those of either reading of the command, GNU's or BSD's (shell-option-values.mjs); in the
// PowerShell reading cp and mv are Copy-Item and Move-Item, as the cmdlets of Windows, and the programs of the system
// elsewhere, so what the cmdlet, GNU, and BSD readings find counts together. It reads only the command's text.

import { baseName } from './protected-paths.mjs';
import { commandOperands, copied, destinations } from './shell-option-values.mjs';

const COPIERS = new Set(['mv', 'cp', 'install', 'ln']);
const trimmed = (path) => path.replace(/[\\/]+$/, '');

// The paths the command `name` with `args` creates, as written. In the PowerShell reading, `powershell`, cp and mv are the
// aliases of Copy-Item and Move-Item, whose parameters are whole words, or the programs, so both readings count.
export function createdBy(name, args, powershell = false) {
  const base = baseName(name);
  if (base === 'touch') return commandOperands(base, args);
  if (!COPIERS.has(base)) return [];
  const leaves = copied(args).map((file) => trimmed(file).replace(/^.*[\\/]/, '')).filter((leaf) => leaf && leaf !== '.' && leaf !== '..');
  const cmdlets = powershell && (base === 'cp' || base === 'mv') ? [false, true] : [false];
  return cmdlets.flatMap((cmdlet) => destinations(args, cmdlet, base)).flatMap((into) => [into, ...leaves.map((leaf) => `${trimmed(into)}/${leaf}`)]);
}
