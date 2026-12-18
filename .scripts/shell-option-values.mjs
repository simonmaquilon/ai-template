// Which words of a shell command are its operands once the value of each option is set aside, for protected-paths.mjs and
// template-seal-creators.mjs, which share it. The value of an option is read, never written: a reference file, a time, a
// script, or the content a cmdlet puts into another file. It reads only the command's text.

// The non-option arguments, those after -- included, less the word after each option that `takes` one. It walks the words
// from left to right and skips a value without judging it, so a value that starts with a dash, as the -1 hour of
// -d '-1 hour' or the second -r of -r -r, is no option and hides nothing after it. A lone - is an operand, never an option,
// so it ends the options like any operand. `mode` says where they come. 'bsd', as BSD and macOS read a command: only
// before the first operand, and from there every word is an operand, a dash included. GNU also takes an option after an
// operand, so 'gnu' reads them at any position, as GNU cp does its -t, and a dash-leading word that is no option `takes`
// knows is a flag that hides nothing after it. 'powershell' reads them at any position too, as a cmdlet takes its
// parameters: a dash-leading word after a parameter `takes` does not know is that parameter's value, which hides nothing
// after it, and any other word after it is still an operand.
export function operands(args, takes = () => false, mode = 'bsd') {
  const found = [];
  let unknown = false;
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at];
    if (word === '--') return [...found, ...args.slice(at + 1)];
    if (word === '-' || !word.startsWith('-') || (mode === 'bsd' && found.length > 0)) {
      found.push(word);
      unknown = false;
    } else if (unknown) unknown = false;
    else if (takes(word)) at += 1;
    else unknown = mode === 'powershell';
  }
  return found;
}

// The options of each command, named as baseName names it, that take the next word as such a value. A short option takes
// it when the last letter of its group does, as in -nf, and a value glued to the letter, or after an = of a long option,
// stays in its own word.
const short = (letters) => `-[^-${letters}]*[${letters}]`;
const COMMANDS = new Map([
  ['touch', new RegExp(`^(?:${short('rdtA')}|--(?:reference|date|time))$`)],
  ['truncate', new RegExp(`^(?:${short('rs')}|--(?:reference|size))$`)],
  ['chown', /^--(?:reference|from)$/],
  ...['chmod', 'chgrp'].map((name) => [name, /^--reference$/]),
]);
// The PowerShell cmdlets that write, whose parameters are not case sensitive and come at any position.
const CMDLETS = new Map([
  ...['set-content', 'sc', 'add-content', 'ac'].map((name) => [name, /^-value$/i]),
  ...['new-item', 'ni'].map((name) => [name, /^-(?:value|target)$/i]),
  ['out-file', /^-inputobject$/i],
]);

// The operands of the command `base` with `args`, less the value of each option the tables above name for it.
export function commandOperands(base, args) {
  const table = CMDLETS.get(base) ?? COMMANDS.get(base);
  return operands(args, (word) => table?.test(word) ?? false, CMDLETS.has(base) ? 'powershell' : 'bsd');
}

// What an in-place sed rewrites is the union of two readings of its words, which agree on -e, -f, --expression and --file
// taking the next word, and on the first operand being the script when no -e or -f gave one. GNU reads -i and -I as taking
// none but a suffix glued to the letter, with options at any position. BSD and macOS take the next word of a lone -i or -I
// as its suffix, even when it starts with a dash, and read options only before the first operand.
function sedReading(args, bsd) {
  const found = [];
  let place = false;
  let script = false;
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at];
    if (word === '--') {
      found.push(...args.slice(at + 1));
      break;
    }
    if (word === '-' || !word.startsWith('-') || (bsd && found.length > 0)) found.push(word);
    else if (word.startsWith('--')) {
      place ||= /^--in-place(?:=|$)/.test(word);
      script ||= /^--(?:expression|file)(?:=|$)/.test(word);
      if (/^--(?:expression|file)$/.test(word)) at += 1;
    } else {
      const letters = [...word.slice(1)];
      const index = letters.findIndex((letter) => 'efiI'.includes(letter));
      const edit = 'ef'.includes(letters[index]);
      script ||= index !== -1 && edit;
      place ||= index !== -1 && !edit;
      if (index === letters.length - 1 && (edit || bsd)) at += 1;
    }
  }
  return { place, files: script ? found : found.slice(1) };
}

// The files a sed with -i, -I, or --in-place rewrites, counted by either reading, none when neither finds that option.
export function sedFiles(args) {
  const readings = [sedReading(args, false), sedReading(args, true)];
  return readings.some(({ place }) => place) ? [...new Set(readings.flatMap(({ files }) => files))] : [];
}

// Whether an option names the folder cp and its kin put their files in as the next word: -t, alone or last in a group such
// as -rt, with no option that takes a value before it, or --target-directory.
const namesTarget = (arg) => /^(?:-[^-mogSt]*t|--target-directory)$/.test(arg);
// The folder glued to that -t, as in -tout or -rt.scripts, or undefined, when no flag before the t is -m, -o, -g, or -S, which
// take the rest of the word, as in -mtx. It reads the word once, so that one of t's and a line break costs its length only.
const gluedTarget = (arg) => {
  const at = arg.indexOf('t');
  const flags = arg.slice(1, at);
  return arg.startsWith('-') && at > 0 && at < arg.length - 1 && /^[A-Za-z]*$/.test(flags) && !/[mogS]/.test(flags) ? arg.slice(at + 1) : undefined;
};
// The options of cp, mv, install, and ln that take the next word, as GNU reads them, for the folder, mode, owner, group,
// or backup suffix: the last letter of a group takes it. -T takes none, so the word after it is an operand.
const COPY_VALUE = new RegExp(`^(?:${short('mogSt')}|--(?:mode|owner|group|suffix|target-directory))$`);
const gnuOperands = (args) => operands(args, (word) => COPY_VALUE.test(word), 'gnu');
// The options that take the next word in the reading with no -t, by command: -B, -D, -f, -g, -h, -l, -M, -m, -N, -o, and -T
// of install, as BSD and macOS read it; and, out of caution, as if they took one too, -m, -o, -g, and -S of ln and -m, -o,
// and -g of cp and mv, whose -S takes none; and the long forms of all. In a group the first takes the rest of the word.
const BSD_LETTERS = { install: 'BDfghlMmNoT', ln: 'mogS' };

// The folder that -t, --target-directory, or -Destination names for cp and its kin, and where its option stands, as
// [folder, at], or [] when none does. GNU reads it with the options at any position before -- and the value of each other
// option set aside, and a folder glued to the t counts only when no other option names it. A cmdlet, `cmdlet`, whose
// parameters are no groups of flags, has only -Dest, -Destination, or either with :folder, in any case.
function targetOf(args, cmdlet) {
  let glued = [];
  for (let at = 0; at < args.length && args[at] !== '--'; at += 1) {
    const arg = args[at];
    if (cmdlet) {
      const named = /^-dest(?:ination)?(?::([\s\S]+))?$/i.exec(arg);
      if (named) return [named[1] ?? args[at + 1], at];
      continue;
    }
    if (arg.startsWith('--target-directory=')) return [arg.slice(19), at];
    if (namesTarget(arg)) return [args[at + 1], at];
    const folder = gluedTarget(arg);
    if (folder && glued.length === 0) glued = [folder, at];
    if (COPY_VALUE.test(arg)) at += 1;
  }
  return glued;
}

// Where cp and its kin put their files, as each reading takes it, whichever the system applies. With a -t, glued or not,
// --target-directory, or -Destination folder, GNU takes it as the only destination, and every operand as a source. BSD and
// macOS have no -t, and end their options at the first operand, the first word that is no option and no value of the
// options of `base`, above. A target option before it is an option for them, with no destination, unless the option before
// it takes a value and has none yet, which takes the target word, or a letter of the word itself that takes one comes
// before its t, as the B of -Bt does, which keeps it. Then the last word is the destination too, as it is after the first
// operand, where a target option is a file, and both count: install -D -t out x and install -Bt out x count x. Without a
// folder, GNU: the last operand, at any position, as in cp x a.md -v; BSD and macOS: the last word. A cmdlet has only GNU's.
export function destinations(args, cmdlet = false, base = '') {
  const [into, at] = targetOf(args, cmdlet);
  const bsd = cmdlet ? undefined : operands(args).at(-1);
  if (!into) return [...new Set([cmdlet ? operands(args, undefined, 'powershell').at(-1) : gnuOperands(args).at(-1), bsd].filter(Boolean))];
  const letters = BSD_LETTERS[base] ?? 'mog';
  const takes = new RegExp(`^(?:${short(letters)}|--(?:mode|owner|group|suffix))$`);
  const bare = operands([...args.slice(0, at), 'x'], (word) => takes.test(word)).length === 1 && !new RegExp(`^-[^-t]*[${letters}]`).test(args[at]);
  return [...new Set([into, bare ? undefined : bsd].filter(Boolean))];
}

// The operands of cp, mv, install, and ln as either reading takes them: the files they copy, and the destination among them.
export const copied = (args) => [...new Set([...gnuOperands(args), ...operands(args)])];
