// What a shell command creates, for the template seal's guard in check-write-scope.mjs, read from the command's words as
// protected-paths.mjs reads them: touch makes its operands, except the reference file or time one of its options names;
// mv, cp, install, and ln make their destination and, since only the file system tells whether it is a folder, the file
// of each operand's name inside it, where the destination among those operands only names a path nothing guards.
// It reads only the command's text.

import { baseName, destination, namesTarget, operands } from './protected-paths.mjs';

const COPIERS = new Set(['mv', 'cp', 'install', 'ln']);
const trimmed = (path) => path.replace(/[\\/]+$/, '');

// Whether a touch option takes the next word as its value: a reference file or a time, which touch only reads.
const takesTimeValue = (arg) => /^-[^-rdtA]*[rdtA]$/.test(arg) || /^--(?:reference|date|time)$/.test(arg);

// The paths the command `name` with `args` creates, as written.
export function createdBy(name, args) {
  const base = baseName(name);
  if (base === 'touch') return operands(args, takesTimeValue);
  const [into] = COPIERS.has(base) ? destination(args) : [];
  if (!into) return [];
  const leaves = operands(args, namesTarget).map((file) => trimmed(file).replace(/^.*[\\/]/, '')).filter((leaf) => leaf && leaf !== '.' && leaf !== '..');
  return [into, ...leaves.map((leaf) => `${trimmed(into)}/${leaf}`)];
}
