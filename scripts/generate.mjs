import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';

const username = 'valeriandecarvalho';
const engine = 'generate-snake-animation@3.5.0';
const palettes = {
  light: 'color_snake=#1E5A47&color_dots=#E8F1E5,#D2E6C6,#A9D28E,#6FA85F,#1E5A47',
  dark: 'color_snake=#B9D99A&color_dots=#1B2521,#2F4A3C,#4F7A60,#78B178,#B9D99A',
};
function validate(file) {
  const svg = readFileSync(file, 'utf8');
  if (Buffer.byteLength(svg) < 1000 || !/^\s*(?:<\?xml[^?]*\?>\s*)?<svg\b/i.test(svg) || !/<\/svg>\s*$/i.test(svg) || /<script\b/i.test(svg)) {
    throw new Error(`Invalid generated SVG: ${path.basename(file)}`);
  }
}
function run(platform, stage) {
  const outputs = Object.entries(palettes).map(([theme, palette]) => `--output=${platform}-snake-${theme}.svg?${palette}`);
  // Bash is available in Git Bash and in the Linux CI images. Forward args without shell interpolation.
  const result = spawnSync('bash', ['-c', 'exec npx --yes "$@"', 'snake', engine, `--${platform}_user=${username}`, ...outputs], {
    cwd: stage, stdio: 'inherit', env: process.env, timeout: 240_000,
  });
  if (result.error || result.status !== 0) throw new Error(`Generation failed for ${platform}${result.error ? `: ${result.error.message}` : ''}.`);
  for (const theme of Object.keys(palettes)) validate(path.join(stage, `${platform}-snake-${theme}.svg`));
}
try {
  const [, , targetArg, selected = 'both'] = process.argv;
  if (!targetArg || !['both', 'github', 'gitlab'].includes(selected) || process.argv.length > 4) {
    throw new Error('Usage: node scripts/generate.mjs <new-output-directory> [both|github|gitlab]');
  }
  const target = path.resolve(targetArg);
  if (existsSync(target)) throw new Error('Output directory already exists. Choose a new directory; existing snapshots are never overwritten.');
  const platforms = selected === 'both' ? ['github', 'gitlab'] : [selected];
  if (platforms.includes('github') && !process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is required to fetch GitHub contributions.');
  mkdirSync(path.dirname(target), { recursive: true });
  // Stage on same filesystem so final directory rename is atomic.
  const stage = mkdtempSync(path.join(path.dirname(target), '.snake-stage-'));
  try {
    for (const platform of platforms) run(platform, stage);
    if (existsSync(target)) throw new Error('Output directory appeared during generation; refusing to overwrite it.');
    renameSync(stage, target);
    console.log(`OK: ${platforms.length * 2} validated SVGs generated in ${target}. No Git writes performed.`);
  } finally {
    if (existsSync(stage)) rmSync(stage, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
