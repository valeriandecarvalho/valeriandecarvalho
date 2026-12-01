import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const slug = 'valeriandecarvalho/valeriandecarvalho';
const hosts = ['github', 'gitlab'];
const ref = 'refs/heads/output';
const names = p => [`${p}-snake-light.svg`, `${p}-snake-dark.svg`];
const legacy = 'github-snake.svg';
// Public GitLab.com host key, pinned from https://docs.gitlab.com/user/gitlab_com/#ssh-known_hosts-entries
const gitlabHostKey = 'gitlab.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAfuCHKVTjquxvt6CM6tdG4SLp1Btn/nOeHHE5UOzRdf';
const maxAge = 20 * 3600 * 1000;
const marker = /<!-- profile-generated-at: ([^ ]+) -->/g;
const svgOK = s => typeof s === 'string' && Buffer.byteLength(s) >= 1000 && /^\s*(?:<\?xml[^?]*\?>\s*)?<svg\b/i.test(s) && /<\/svg>\s*$/i.test(s) && !/<script\b/i.test(s);
function stamp(s, date) { return s.replace(marker, '').replace(/<\/svg>\s*$/i, `<!-- profile-generated-at: ${date} --></svg>\n`); }
function timestamp(s) {
  const m = [...s.matchAll(marker)];
  if (m.length !== 1) return 0;
  const t = Date.parse(m[0][1]);
  return Number.isFinite(t) && t <= Date.now() + 300000 ? t : 0;
}
function git(cwd, args, auth) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_COUNT: '0' };
  for (const k of Object.keys(env)) if (/^GIT_(?:CONFIG_(?:KEY|VALUE)_\d+|DIR|WORK_TREE|INDEX_FILE|TRACE.*|CURL_VERBOSE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|AUTHOR_.*|COMMITTER_.*)$/.test(k)) delete env[k];
  if (auth?.token) {
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = `http.${auth.url}.extraHeader`;
    env.GIT_CONFIG_VALUE_0 = `Authorization: Basic ${Buffer.from(`${auth.user}:${auth.token}`).toString('base64')}`;
  }
  // Do not forward publishing secrets or inherited SSH overrides to git.
  for (const k of ['GITLAB_SSH_PRIVATE_KEY_B64','GITLAB_WRITE_TOKEN','GITHUB_WRITE_TOKEN','GITHUB_TOKEN','GIT_SSH','GIT_SSH_COMMAND','GIT_SSH_VARIANT','SSH_AUTH_SOCK']) delete env[k];
  let sshDir;
  try {
    if (auth?.sshKey) {
      sshDir = mkdtempSync(path.join(tmpdir(), 'profile-ssh-'));
      const key = path.join(sshDir, 'key');
      const known = path.join(sshDir, 'known_hosts');
      const config = path.join(sshDir, 'config');
      const decoded = Buffer.from(auth.sshKey, 'base64');
      if (!decoded.toString('utf8').startsWith('-----BEGIN OPENSSH PRIVATE KEY-----')) throw new Error('Invalid GitLab SSH key.');
      writeFileSync(key, decoded, {mode:0o600});
      writeFileSync(known, gitlabHostKey + '\n', {mode:0o600});
      writeFileSync(config, '', {mode:0o600});
      const quote = p => '"' + p.replace(/\\/g, '/') .replace(/"/g, '\\"') + '"';
      env.GIT_SSH_COMMAND = ['ssh', '-F', quote(config), '-i', quote(key), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'HostKeyAlgorithms=ssh-ed25519', '-o', 'UserKnownHostsFile=' + quote(known), '-o', 'GlobalKnownHostsFile=' + (process.platform === 'win32' ? 'NUL' : '/dev/null')].join(' ');
    }
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', ...args], {cwd, env, encoding:'utf8', maxBuffer: 8*1024*1024, timeout:120000});
    if (r.error || r.status !== 0) throw new Error(`git ${args[0]} failed (${r.error?.code || r.status}); check access, branch rules or concurrent writes.`);
    return r.stdout;
  } finally { if (sshDir) rmSync(sshDir,{recursive:true,force:true}); }
}
function snapshot(root, host, url) {
  const dir = path.join(root, host); mkdirSync(dir);
  git(dir, ['init', '-q']);
  git(dir, ['fetch', '--no-tags', '--depth=1', url, ref]);
  const sha = git(dir, ['rev-parse', 'FETCH_HEAD']).trim();
  const tree = git(dir, ['rev-parse', `${sha}^{tree}`]).trim();
  const date = Number(git(dir, ['show', '-s', '--format=%ct', sha]).trim()) * 1000;
  const entries = git(dir, ['ls-tree', '--name-only', sha]).trim().split('\n');
  const allowed = [...hosts.flatMap(names), legacy];
  if (entries.some(n => !allowed.includes(n))) throw new Error('Unexpected files on output; refusing replacement.');
  const pairs = {};
  for (const p of hosts) {
    try {
      const files = names(p).map(n => git(dir, ['show', `${sha}:${n}`]));
      if (!files.every(svgOK)) continue;
      const stamps = files.map(timestamp);
      pairs[p] = {files, generated: stamps[0] === stamps[1] ? stamps[0] : 0, date, host};
    } catch { /* Missing pair is not valid. */ }
  }
  return {dir, sha, tree, pairs, legacy: entries.includes(legacy)};
}
function choose(snapshots, p) {
  return Object.values(snapshots).map(s => s.pairs[p]).filter(Boolean).sort((a,b) => b.generated-a.generated || b.date-a.date || a.host.localeCompare(b.host))[0];
}
function generate(p, dir) {
  const env = {...process.env};
  // The generation process only needs GitHub's data token, not cross-host publishing tokens.
  delete env.GITLAB_WRITE_TOKEN; delete env.GITHUB_WRITE_TOKEN; delete env.GITLAB_SSH_PRIVATE_KEY_B64;
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./generate.mjs', import.meta.url)), dir, p], {env, stdio:'inherit', timeout:300000});
  if (r.error || r.status !== 0) throw new Error(`Generation failed for ${p}.`);
  return names(p).map(n => readFileSync(path.join(dir,n),'utf8'));
}
export function refresh({remotes, credentials = {}, dryRun = false, force = false, generatePair = generate}) {
  const root = mkdtempSync(path.join(tmpdir(), 'profile-output-'));
  const errors = []; const snapshots = {};
  try {
    for (const host of hosts) {
      try { snapshots[host] = snapshot(root,host,remotes[host]); }
      catch(e) { errors.push(`${host}: cannot read output: ${e.message}`); }
    }
    if (!Object.keys(snapshots).length) throw new Error('No readable output branch; refusing to publish.');
    const pairs = {};
    for (const p of hosts) {
      const old = choose(snapshots,p);
      if (force || !old?.generated || Date.now()-old.generated >= maxAge) {
        try {
          const generated = generatePair(p,path.join(root,`generated-${p}`));
          if (generated.length !== 2 || !generated.every(svgOK)) throw new Error('Invalid generated pair');
          const date = new Date().toISOString();
          pairs[p] = generated.map(s => stamp(s,date));
          console.log(`Generated ${p} light/dark.`);
        } catch(e) { errors.push(`${p}: generation failed; retaining last valid pair.`); if (old) pairs[p] = old.files; }
      } else { pairs[p] = old.files; console.log(`${p}: fresh pair; no generation needed.`); }
    }
    if (!hosts.every(p => pairs[p]?.every(svgOK))) throw new Error('A complete valid snapshot cannot be assembled. No push performed.');
    // Keep the legacy name until a separate, explicitly reviewed migration removes it.
    const keepLegacy = Object.values(snapshots).some(s => s.legacy);
    for (const host of hosts) {
      const s = snapshots[host]; if (!s) continue;
      try {
        for (const p of hosts) names(p).forEach((n,i) => writeFileSync(path.join(s.dir,n),pairs[p][i]));
        if (keepLegacy) writeFileSync(path.join(s.dir,legacy),pairs.github[0]);
        git(s.dir,['add','--',...hosts.flatMap(names),...(keepLegacy?[legacy]:[])]);
        const tree = git(s.dir,['write-tree']).trim();
        if (tree === s.tree) {console.log(`${host}: already up to date.`); continue;}
        if (dryRun) {console.log(`${host}: dry-run; would publish ${tree}.`); continue;}
        const auth = credentials[host];
        const pushUrl = auth?.pushUrl || remotes[host];
        if (!auth?.token && /^https:\/\//.test(pushUrl)) throw new Error('Missing publishing token.');
        if (auth?.pushUrl && !auth.sshKey) throw new Error('Missing GITLAB_SSH_PRIVATE_KEY_B64.');
        const identity = `${host}@valeriandecarvalho.com`;
        const commit = git(s.dir,['-c','user.name=Valérian De Carvalho','-c',`user.email=${identity}`,'commit-tree',tree,'-m','output commit']).trim();
        // Exact lease against the fetched SHA; no blind force push and no writes to other branches.
        git(s.dir,['push',`--force-with-lease=${ref}:${s.sha}`,pushUrl,`${commit}:${ref}`],auth);
        console.log(`${host}: published ${commit} (one root commit).`);
      } catch(e) {errors.push(`${host}: ${e.message}`);}
    }
  } finally {rmSync(root,{recursive:true,force:true});}
  if (errors.length) { for (const e of errors) console.error(e); return 1; }
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.some(a => !['--dry-run','--force'].includes(a))) throw new Error('Usage: node scripts/publish.mjs [--dry-run] [--force]');
    const remotes = Object.fromEntries(hosts.map(h => [h,`https://${h}.com/${slug}.git`]));
    process.exitCode = refresh({remotes, dryRun:args.includes('--dry-run'),force:args.includes('--force'),credentials:{github:{url:remotes.github,user:'x-access-token',token:process.env.GITHUB_WRITE_TOKEN || process.env.GITHUB_TOKEN},gitlab:{pushUrl:`git@gitlab.com:${slug}.git`,sshKey:process.env.GITLAB_SSH_PRIVATE_KEY_B64}}});
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
