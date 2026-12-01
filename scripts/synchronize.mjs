import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const slug = 'valeriandecarvalho/valeriandecarvalho';
const bases = {
  github: `https://raw.githubusercontent.com/${slug}/output/`,
  gitlab: `https://gitlab.com/${slug}/-/raw/output/`,
};
const files = ['github-snake-dark.svg', 'github-snake-light.svg', 'gitlab-snake-dark.svg', 'gitlab-snake-light.svg'];
const relative = '/../output/';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function platform(root) {
  const url = git(root, 'remote', 'get-url', 'origin').trim().replace(/\.git$/, '');
  for (const host of ['github', 'gitlab']) {
    if ([`https://${host}.com/${slug}`, `git@${host}.com:${slug}`, `ssh://git@${host}.com/${slug}`].includes(url)) return host;
  }
  throw new Error('origin does not point to one of the two expected profile repositories.');
}
function branch(root) {
  const name = git(root, 'branch', '--show-current').trim();
  if (!['dev', 'main'].includes(name)) throw new Error('Select dev or main, not output.');
  return name;
}
function transform(text, base) {
  let count = 0;
  const occurrences = Object.fromEntries(files.map(file => [file, 0]));
  const prefixes = [relative, ...Object.values(bases)];
  const result = text.replace(/\b(src|srcset)="([^"\r\n]+)"/g, (match, attr, url) => {
    const prefix = prefixes.find(p => url.startsWith(p));
    if (!prefix) return match;
    const file = url.slice(prefix.length);
    if (!files.includes(file)) return match;
    count++;
    occurrences[file]++;
    return `${attr}="${base}${file}"`;
  });
  if (count !== 8 || Object.values(occurrences).some(n => n !== 2)) {
    throw new Error(`Expected two references to each of the four snakes (8 total); found ${JSON.stringify(occurrences)}. No adaptation written.`);
  }
  return result;
}
function tree(root) {
  return git(root, 'ls-tree', '-r', '-z', 'HEAD').split('\0').filter(Boolean).map(entry => {
    const tab = entry.indexOf('\t');
    return [entry.slice(tab + 1), entry.slice(0, tab)];
  });
}
function verify(root, other) {
  if (platform(root) === platform(other)) throw new Error('Expected one GitHub clone and one GitLab clone.');
  if (branch(root) !== branch(other)) throw new Error('Both clones must be on the same branch.');
  for (const repo of [root, other]) {
    if (git(repo, 'status', '--porcelain').trim()) throw new Error('Both working trees must be clean; commit changes first.');
    if (git(repo, 'rev-list', '--count', 'HEAD').trim() !== '1') throw new Error('Expected one commit per branch.');
    const host = platform(repo);
    const expected = `${branch(repo)} commit`;
    if (git(repo, 'log', '-1', '--format=%s').trim() !== expected) throw new Error(`Expected commit message: ${expected}`);
    const email = `${host}@valeriandecarvalho.com`;
    if (git(repo, 'log', '-1', '--format=%ae').trim() !== email || git(repo, 'log', '-1', '--format=%ce').trim() !== email) throw new Error(`Wrong author or committer email for ${host}.`);
    const readme = git(repo, 'show', 'HEAD:README.md');
    if (transform(readme, bases[host]) !== readme) throw new Error(`README URLs do not match ${host}. Run adapt and commit.`);
  }
  const a = new Map(tree(root).filter(([name]) => name !== 'README.md'));
  const b = new Map(tree(other).filter(([name]) => name !== 'README.md'));
  const different = [...new Set([...a.keys(), ...b.keys()])].filter(name => a.get(name) !== b.get(name));
  const canonical = repo => transform(git(repo, 'show', 'HEAD:README.md'), relative);
  if (canonical(root) !== canonical(other)) different.push('README.md (after normalizing snake URLs)');
  if (different.length) throw new Error(`Content differs:\n${different.join('\n')}`);
  console.log('OK: same committed content except the 8 platform-specific snake URLs; one commit per branch and correct identities.');
}
// Source branches: GitHub is authoritative; never write to GitHub or output.
function mirrorGit(cwd, args, sshCommand, input, raw = false) {
  const env = {...process.env};
  for (const k of Object.keys(env)) {
    if (/^GIT_/.test(k) || /^(GITHUB_TOKEN|GITHUB_WRITE_TOKEN|GITLAB_WRITE_TOKEN|GITLAB_SSH_PRIVATE_KEY_B64|SSH_AUTH_SOCK)$/.test(k)) delete env[k];
  }
  Object.assign(env, {GIT_TERMINAL_PROMPT:'0', GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null'});
  if (sshCommand) env.GIT_SSH_COMMAND = sshCommand;
  try {
    const output = execFileSync('git', ['-c','core.autocrlf=false', ...args], {cwd, env, input, encoding:'utf8', stdio:['pipe','pipe','pipe'], maxBuffer:16*1024*1024, timeout:120000});
    return raw ? output : output.trimEnd();
  } catch (e) {
    throw new Error('git '+args[0]+' failed: '+(e.status ?? e.code ?? 'unknown')+'; check access, branch rules or concurrent updates.');
  }
}
function mirror(root, name, dryRun = false) {
  if (process.platform !== 'linux') throw new Error('mirror is intended for the Linux GitHub Actions runner.');
  if (!['main','dev'].includes(name) || platform(root) !== 'github') throw new Error('Only GitHub main/dev can be mirrored.');
  const ref = 'refs/heads/'+name;
  const source = 'https://github.com/'+slug+'.git';
  const target = 'git@gitlab.com:'+slug+'.git';
  const local = (...args) => mirrorGit(root,args);
  const sha = local('rev-parse','HEAD');
  if (local('rev-parse','--is-shallow-repository') !== 'false' || local('rev-list','--count',sha) !== '1') throw new Error('Expected full checkout of a one-commit source branch.');
  const email = 'github@valeriandecarvalho.com';
  if (local('log','-1','--format=%s|%ae|%ce',sha) !== name+' commit|'+email+'|'+email) throw new Error('Unexpected GitHub commit identity or message.');
  const latest = () => local('ls-remote','--exit-code',source,ref).split(/\s+/)[0];
  if (latest() !== sha) { console.log('Source changed; skipping superseded run.'); return; }
  const encoded = process.env.GITLAB_SSH_PRIVATE_KEY_B64;
  if (!encoded) throw new Error('Missing GITLAB_SSH_PRIVATE_KEY_B64.');
  const key = Buffer.from(encoded,'base64');
  if (!key.toString('utf8').startsWith('-----BEGIN OPENSSH PRIVATE KEY-----')) throw new Error('Invalid SSH key.');
  const temp = mkdtempSync(path.join(tmpdir(),'profile-source-'));
  try {
    const keyFile = path.join(temp,'key'), known = path.join(temp,'known_hosts');
    writeFileSync(keyFile,key,{mode:0o600});
    writeFileSync(known,'gitlab.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAfuCHKVTjquxvt6CM6tdG4SLp1Btn/nOeHHE5UOzRdf\n',{mode:0o600});
    const quote = v => "'"+v.replace(/'/g,"'\\''")+"'";
    const ssh = ['ssh','-F','/dev/null','-i',quote(keyFile),'-o','IdentitiesOnly=yes','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','HostKeyAlgorithms=ssh-ed25519','-o','UserKnownHostsFile='+quote(known),'-o','GlobalKnownHostsFile=/dev/null'].join(' ');
    const bare = path.join(temp,'repo'); mkdirSync(bare);
    const run = (...args) => mirrorGit(bare,args);
    const remote = (...args) => mirrorGit(bare,args,ssh);
    run('init','--bare','-q');
    run('fetch','--no-tags',root,sha);
    run('read-tree',sha);
    const entry = run('ls-tree',sha,'README.md');
    const mode = entry.split(' ')[0];
    if (!['100644','100755'].includes(mode)) throw new Error('Unexpected README file mode.');
    // Read as a blob without trimming whitespace or changing line endings.
    const readme = mirrorGit(bare,['show',sha+':README.md'],undefined,undefined,true);
    if (transform(readme,bases.github) !== readme) throw new Error('Source README must use GitHub snake URLs.');
    const adapted = transform(readme,bases.gitlab);
    const blob = mirrorGit(bare,['hash-object','-w','--stdin'],undefined,adapted);
    run('update-index','--cacheinfo',mode+','+blob+',README.md');
    const tree = run('write-tree');
    const dest = remote('ls-remote',target,ref);
    const old = dest ? dest.split(/\s+/)[0] : '';
    if (old) {
      remote('fetch','--no-tags',target,ref);
      if (run('rev-parse','FETCH_HEAD') !== old) throw new Error('GitLab changed during fetch; retry.');
      const targetEmail = 'gitlab@valeriandecarvalho.com';
      if (run('rev-parse',old+'^{tree}') === tree && run('rev-list','--count',old) === '1' && run('log','-1','--format=%s|%ae|%ce',old) === name+' commit|'+targetEmail+'|'+targetEmail) {
        console.log('GitLab '+name+': already synchronized.'); return;
      }
    }
    if (latest() !== sha) { console.log('Source changed; skipping superseded run.'); return; }
    if (dryRun) { console.log('GitLab '+name+': dry-run; would publish tree '+tree); return; }
    const commit = run('-c','user.name=Valérian De Carvalho','-c','user.email=gitlab@valeriandecarvalho.com','commit-tree',tree,'-m',name+' commit');
    remote('push','--force-with-lease='+ref+':'+old,target,commit+':'+ref);
    if (remote('ls-remote','--exit-code',target,ref).split(/\s+/)[0] !== commit) throw new Error('GitLab ref changed after push; retry.');
    console.log('GitLab '+name+': published '+commit+' (one root commit).');
  } finally { key.fill(0); rmSync(temp,{recursive:true,force:true}); }
}

try {
  const root = git(process.cwd(), 'rev-parse', '--show-toplevel').trim();
  const command = process.argv[2];
  if (command === 'adapt') {
    const host = platform(root);
    branch(root);
    const file = path.join(root, 'README.md');
    const before = readFileSync(file, 'utf8');
    const after = transform(before, bases[host]);
    if (before !== after) writeFileSync(file, after, 'utf8');
    console.log(`OK: 8 snake references adapted to ${host}. No commit or push performed.`);
  } else if (command === 'verify' && process.argv[3]) {
    verify(root, path.resolve(process.cwd(), process.argv[3]));
  } else if (command === 'mirror' && process.argv[3] && (process.argv.length === 4 || (process.argv.length === 5 && process.argv[4] === '--dry-run'))) {
    mirror(root, process.argv[3], process.argv[4] === '--dry-run');
  } else {
    throw new Error('Usage: node scripts/synchronize.mjs adapt | verify <other-local-clone> | mirror <main|dev> [--dry-run]');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
