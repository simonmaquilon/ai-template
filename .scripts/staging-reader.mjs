// Walks every simple command a script runs, for the staging hooks. Within a
// script it substitutes the variables the script assigns, PowerShell names
// ignoring case, and skips shell keywords, environment assignments, and
// wrappers such as env, sudo, or timeout with their options; after xargs it
// reports the git command xargs runs. It then descends into what the command runs beyond
// its text through hidden-commands.mjs: eval, a shell's -c or file script, a
// here-document fed to a shell, a sourced or path-run file, make targets, and
// git aliases; a PowerShell $name = <command> runs its command too. Shells,
// wrappers, xargs, and make count under any folder and any spelling the disk
// reads as their name (baseName); the shell's own words, such as exec, eval, or
// then, only as written. A wrapper, xargs, or make written with a path is also
// read as a file, since it may be a script of the project that shares the name.
// visit({ name, args, fed, xargs, cwd, shell, env, targets, powershell, batch }) returns true to stop, env holding
// the assignments in front of the command, targets the files its > and >> redirections write, powershell the
// reading of the script it came from, batch whether that script is a .bat or .cmd file, which cmd runs, and walk
// returns whether it stopped; a redirection with no command of its own, and an xargs that runs no git, are visited with an empty name;
// nesting deeper than MAX_DEPTH, or more than MAX_LOADS different loads, throws. shell.dir, first cwd, is the folder
// the command's shell is in, which a visitor that follows cd sets: what a child process runs (a shell, make, a git
// alias, a script run by path) gets its own copy, so its cd ends with it, while eval, source, ., and a .ps1 file that
// PowerShell runs by path share the caller's. A shell loads each file once, whatever its child processes read; a file
// or make target a child runs is read once in the walk. A visitor keeps in shell only dir, since a load is reused by it.
// A script may also be an argument list, read as one command.

import { aliasScripts, filePath, fileScripts, makeScripts, shellScripts } from './hidden-commands.mjs';
import { baseName } from './hook-support.mjs';
import { commands } from './shell-commands.mjs';

export const GIT = /^(?:.*[\\/])?git(?:\.exe)?$/i;
const SHELLS = new Set(['sh', 'bash', 'zsh', 'ksh', 'dash', 'pwsh', 'powershell']);
const KEYWORDS = new Set(['!', '{', '}', 'if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until']);
// The programs that run the command after them; exec does too, but only the shell knows it.
const WRAPPERS = new Set(['command', 'env', 'nice', 'nohup', 'stdbuf', 'sudo', 'time', 'timeout']);
// The options of a wrapper that take the next word as their value; -u and -g, as for sudo and env, by default.
const OPTION_VALUES = { timeout: /^(?:-[sk]|--signal|--kill-after)$/, nice: /^(?:-n|--adjustment)$/, stdbuf: /^(?:-[ioe]|--(?:input|output|error))$/ };
const GLOBAL_VALUES = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env', '--attr-source']);
const MAX_DEPTH = 8;
const MAX_LOADS = 1000;

// Where a git command's subcommand starts after its global options, the values
// of its -c options, and every global option as [name, value] or [name].
export function gitSubcommand(args) {
  let index = 0;
  const globals = [];
  const options = [];
  while (args[index]?.startsWith('-')) {
    if (args[index] === '-c') globals.push(args[index + 1] ?? '');
    options.push(GLOBAL_VALUES.has(args[index]) ? [args[index], args[index + 1] ?? ''] : [args[index]]);
    index += GLOBAL_VALUES.has(args[index]) ? 2 : 1;
  }
  return { index, globals, options };
}

// Variables a command assigns without running anything, as [name, value] pairs.
function assignments(words) {
  const posix = ['export', 'local', 'declare'].includes(words[0]) ? words.slice(1) : words;
  if (posix.length > 0 && posix.every((word) => /^\w+=/.test(word))) return posix.map((word) => word.split(/=(.*)/s).slice(0, 2));
  const ps = /^\$(\w+)(?:=(.*))?$/s.exec(words[0] ?? '');
  if (ps && (ps[2] !== undefined ? words.length === 1 : words[1] === '=')) return [[ps[1], ps[2] ?? words.slice(2).join(' ')]];
  return null;
}

export function walk(script, options, depth = 0, seen = new Set()) {
  const { powershell = false, batch = false, cwd, shell = { dir: cwd, read: new Set(), past: 0, loads: new Map() }, visit } = options;
  if (depth > MAX_DEPTH) throw new Error('nested too deep');
  const copy = () => ({ ...shell, read: new Set(shell.read) });
  const nested = (scripts, sameShell = false, at = depth + 1) => scripts.some(({ script: inner, powershell: innerPowershell, batch: innerBatch = false }) =>
    walk(inner, { powershell: innerPowershell, batch: batch || innerBatch, cwd, shell: sameShell ? shell : copy(), visit }, at, seen));
  // Loads a file into this shell, once. What it runs and how it leaves the shell depend only on the folder and on the
  // loads before it, which shell.past numbers, so from the same ones it is walked once and its result is reused:
  // otherwise scripts that load each other from child shells would multiply the work. A file read before in the walk was
  // not nested too deep, so walking it again counts the depth from the start; shell.read ends the cycles.
  const load = (name, args) => {
    const path = filePath(name, args, cwd);
    if (path === null || shell.read.has(path)) return false;
    const from = JSON.stringify([path, batch, shell.dir, shell.past]);
    const known = shell.loads.get(from);
    if (known) {
      Object.assign(shell, known, { read: new Set(known.read) });
      return false;
    }
    if (shell.loads.size === MAX_LOADS) throw new Error('too many loads');
    shell.loads.set(from, null);
    shell.past = shell.loads.size;
    const at = seen.has(path) ? 0 : depth + 1;
    seen.add(path);
    if (nested(fileScripts(name, args, cwd, shell.read), true, at)) return true;
    shell.loads.set(from, copy());
    return false;
  };
  const variables = new Map();
  const key = (name) => (powershell ? name.toLowerCase() : name);
  const list = Array.isArray(script) ? [{ words: script.map(String), bodies: [], fed: false, targets: [] }] : commands(script, { powershell });
  return list.some(({ words, bodies, fed, targets }) => {
    const expanded = words.map((word) => word.replace(/\$\{?(\w+)\}?/g, (text, name) => variables.get(key(name)) ?? text));
    const assigned = assignments(expanded);
    for (const [name, value] of assigned ?? []) variables.set(key(name), value);
    // A PowerShell $name = <command> also runs that command.
    if (assigned) return expanded[1] === '=' && expanded.length > 2 && run(expanded.slice(2), bodies, fed, true, targets);
    return run(expanded, bodies, fed, false, targets);
  });

  // value marks the right-hand side of an assignment, which may be a plain
  // value, such as a path, rather than a command naming a file to run.
  function run(expanded, bodies, fed, value, targets) {
    let i = 0;
    let base;
    const env = [];
    const context = { cwd, shell, targets, powershell, batch };
    while (i < expanded.length) {
      if (/^\w+=/.test(expanded[i])) env.push(expanded[i++]);
      else if (KEYWORDS.has(expanded[i])) i++;
      else {
        base = baseName(expanded[i]);
        if (base !== 'xargs' && !WRAPPERS.has(base) && expanded[i] !== 'exec') break;
        if (!value && nested(fileScripts(expanded[i], [], cwd, seen))) return true;
        i++;
        if (base === 'xargs') {
          const git = expanded.findIndex((word, k) => k >= i && GIT.test(word));
          const [name, args] = git === -1 ? ['', []] : [expanded[git], expanded.slice(git + 1)];
          return visit({ name, args, fed: true, xargs: true, ...context });
        }
        const takes = OPTION_VALUES[base] ?? /^-[ug]$/;
        for (; expanded[i]?.startsWith('-'); ) i += takes.test(expanded[i]) ? 2 : 1;
        // timeout also takes its duration before the command.
        if (base === 'timeout') i++;
      }
    }
    const [name, ...args] = expanded.slice(i);
    if (name === undefined) return targets.length > 0 && visit({ name: '', args: [], fed, xargs: false, env, ...context });
    if (visit({ name, args, fed, xargs: false, env, ...context })) return true;
    if (name === 'eval') return nested([{ script: args.join(' '), powershell }], true);
    if (['source', '.'].includes(name) || (powershell && /\.ps1$/i.test(name))) return !value && load(name, args);
    let hidden;
    if (GIT.test(name)) {
      const { index, globals } = gitSubcommand(args);
      hidden = aliasScripts(globals, args[index], args.slice(index + 1), cwd);
    } else if (SHELLS.has(base)) {
      hidden = shellScripts(name, args, bodies, cwd, seen);
    } else {
      hidden = value ? [] : [...(base === 'make' ? makeScripts(args, cwd, seen) : []), ...fileScripts(name, args, cwd, seen)];
    }
    return nested(hidden);
  }
}
