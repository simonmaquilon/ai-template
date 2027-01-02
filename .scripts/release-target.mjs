// What each finding of release-command.mjs publishes, for the release hook, resolved against the tags and commits of
// the folder it runs in: { kind, name, sha } where name is the tag or release, or null for the tags a push takes
// without naming them, and sha is the full id of the commit its CI must have passed, or null when git cannot give it.
// The commit is that of the tag when it exists here; otherwise what the command names as its source or target, when that
// exists here; otherwise HEAD. A <source>:refs/tags/<tag> refspec publishes its source, so that one comes first.

import { randomUUID } from 'node:crypto';
import { git } from './hook-support.mjs';

const TAGS = 'refs/tags/';

// That folder may be in another repository, whose configuration git follows there and can name programs, and the hook runs
// before the user allows anything, so none may start to fetch an object the repository lacks, which then stays unresolved.
// A git that does not know GIT_NO_LAZY_FETCH may use only a protocol made up here, as check-state.mjs of prompt-plan says.
const ENV = { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: randomUUID() };
const revParse = (dir, ...args) => git(['-C', dir, '-c', 'core.fsmonitor=false', '-c', 'fetch.bundleURI=', 'rev-parse', ...args], undefined, ENV)?.trim() ?? null;

// The commit of the first of these names that stands here. Where git lacks that commit, no other one answers for it.
const commitOf = (dir, ...names) => {
  const name = names.find((one) => one && revParse(dir, '--verify', '-q', one));
  return name ? revParse(dir, '--verify', '-q', `${name}^{commit}`) : null;
};

// The tag a refspec publishes and its commit, or null when it publishes no tag.
function specTarget(dir, { src, dst, tag }) {
  if (tag !== undefined) return { name: tag, sha: commitOf(dir, `${TAGS}${tag}`, 'HEAD') };
  if (src.startsWith(TAGS)) return { name: src.slice(TAGS.length), sha: commitOf(dir, src, 'HEAD') };
  if (dst?.startsWith(TAGS)) return { name: dst.slice(TAGS.length), sha: commitOf(dir, src, dst, 'HEAD') };
  // A source git completes to a tag, as v1 or tags/v1 does, publishes that tag.
  const full = src ? revParse(dir, '--symbolic-full-name', src) : null;
  return full?.startsWith(TAGS) ? { name: full.slice(TAGS.length), sha: commitOf(dir, full) } : null;
}

export function releaseTargets(findings) {
  return findings.flatMap((finding) => {
    const { dir } = finding;
    if (finding.kind === 'release') {
      const sha = commitOf(dir, `${TAGS}${finding.tag}`, finding.target, 'HEAD');
      return [{ kind: 'release', name: finding.tag, sha }];
    }
    const targets = finding.specs.map((spec) => specTarget(dir, spec)).filter(Boolean);
    if (finding.all) targets.unshift({ name: null, sha: commitOf(dir, 'HEAD') });
    return targets.map((target) => ({ kind: 'push', ...target }));
  });
}
