// Reads a register of .docs from the repository root and returns its text, or null when there is no register: outside
// any repository, missing, resolving outside the repository, or not a regular file, such as a directory or a named pipe.
import { closeSync, constants, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, sep } from 'node:path';
import { enterRepositoryRoot } from './hook-support.mjs';
import { openRegular } from './safe-fs.mjs';

export function readRegister(path) {
  const root = enterRepositoryRoot();
  if (!root) return null;
  try {
    const target = realpathSync(path);
    const inside = relative(realpathSync(root), target);
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return null;
    const fd = openRegular(target, constants.O_RDONLY);
    try { return readFileSync(fd, 'utf8'); } finally { closeSync(fd); }
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR', 'ELOOP'].includes(error.code) || error.message === 'not a regular file') {
      return null;
    }
    throw error;
  }
}
