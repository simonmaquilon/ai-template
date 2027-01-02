// Tells whether a file is a program that this system runs by itself, so that no shell reads its bytes when it runs by its
// path, for hidden-commands.mjs. Its signature is not enough: a file that the system refuses as no program goes to sh when
// a shell, env, xargs, or make starts it, and sh runs its lines. So each format is checked up to where that refusal is no
// longer possible, for the processor of this process alone, and any doubt, such as a field outside the file, is a no.

const CPUS = { linux: { x64: 62, arm64: 183 }, darwin: { x64: 0x01000007, arm64: 0x0100000c }, win32: { x64: 0x8664, arm64: 0xaa64 } };
const CPU = CPUS[process.platform]?.[process.arch];
// The kernels read the table of a program's parts up to one page, 4096 bytes at least.
const PAGE = 4096;
// The start of a 64-bit little-endian ELF executable, with the padding that an emulator's registration also compares.
const ELF = /^\x7fELF\x02\x01\x01[^]\0{8}[\x02\x03]\0$/;
// Linux also refuses as no program one whose loader, or that itself when it names none, holds a broken property note, so
// only a loader in the folders of the system counts.
const LOADER = /^\/lib(?:64)?\/ld[\w.-]{1,99}\0$/;

const FORMATS = {
  linux(bytes) {
    if (!ELF.test(bytes.toString('latin1', 0, 18)) || bytes.readUInt16LE(18) !== CPU || bytes.readUInt16LE(54) !== 56) return false;
    const table = Number(bytes.readBigUInt64LE(32));
    const size = 56 * bytes.readUInt16LE(56);
    if (size > PAGE || table + size > bytes.length) return false;
    for (let at = table; at < table + size; at += 56) {
      if (bytes.readUInt32LE(at) !== 3) continue;
      const [start, length] = [Number(bytes.readBigUInt64LE(at + 8)), Number(bytes.readBigUInt64LE(at + 32))];
      return start + length <= bytes.length && LOADER.test(bytes.toString('latin1', start, start + length));
    }
    return false;
  },
  darwin(bytes) {
    // The processor of the 64-bit executable at an offset, or null.
    const cpu = (at) => (bytes.readUInt32LE(at) === 0xfeedfacf && bytes.readUInt32LE(at + 12) === 2 ? bytes.readUInt32LE(at + 4) : null);
    if (bytes.readUInt32BE(0) !== 0xcafebabe) return cpu(0) === CPU;
    const count = bytes.readUInt32BE(4);
    if (8 + 20 * count > PAGE) return false;
    // Every program of a universal file, since the system may choose another one than this process's.
    const cpus = Array.from({ length: count }, (_, i) => cpu(bytes.readUInt32BE(16 + 20 * i)));
    return cpus.includes(CPU) && !cpus.includes(null);
  },
  win32(bytes) {
    // A NUL in the first line, without which a shell may take the file for a script.
    if (!/^MZ[^\n]\0$/.test(bytes.toString('latin1', 0, 4))) return false;
    const header = bytes.readUInt32LE(60);
    return bytes.readUInt32LE(header) === 0x4550 && bytes.readUInt16LE(header + 4) === CPU && (bytes.readUInt16LE(header + 22) & 0x2002) === 2;
  },
};

export function isNativeProgram(bytes) {
  try {
    return FORMATS[process.platform]?.(bytes) ?? false;
  } catch {
    return false;
  }
}
