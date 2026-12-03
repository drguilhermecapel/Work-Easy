// Replays the offline AI rehearsals recorded in O20 (IA-03.1 and IA-08) from immutable commits.
// Run from apps/web with Node 22:
//   node scripts/replay-ai-offline-runs.mjs replay   [--out DIR]   clean worktrees, no network, frozen tolerance
//   node scripts/replay-ai-offline-runs.mjs recovery [--out DIR]   fresh clone + targeted rollback and roll-forward
//   node scripts/replay-ai-offline-runs.mjs freeze   [--out DIR]   rewrite the frozen run manifest (needs review)
// --claims PATH replaces the claims file, e.g. for a negative control with altered values.
// The acceptance basis is docs/operacao/replay/ai-offline-claims.json: values transcribed from the document at the
// commit that recorded them. Branch names, HEAD and "main" are never used as the basis of a comparison.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: WEB, encoding: 'utf8' }).trim();
const PREFIX = relative(ROOT, WEB).split('\\').join('/');
const MANIFEST_PATH = join(WEB, 'docs/operacao/replay/ai-offline-runs.manifest.json');
const CONTRACT = { node_major: 22, tz: 'America/Sao_Paulo', lang: 'C.UTF-8', network: 'none', repeats: 2 };
const ROLLBACK = {
  // Targeted rollback of the IA-03.1 lesson-topic hypothesis to the previous accepted state (context hypothesis).
  rejected: '0eef1de6a2a8ec04e249902342a1ef56b08ea245',
  restore: '04e58beb0b081ef8ce69ee7a2411a01081d74996',
  paths: ['scripts/diagnose-occupation-search.ts', 'scripts/occupation-search-validation.ts'],
};

const isAncestor = (a, b) => spawnSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: ROOT }).status === 0;
const sha256 = data => createHash('sha256').update(data).digest('hex');
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const [mode = 'replay', ...rest] = process.argv.slice(2);
const outIndex = rest.indexOf('--out');
const OUT = outIndex >= 0 ? rest[outIndex + 1] : mkdtempSync(join(tmpdir(), 'ai-replay-'));
mkdirSync(OUT, { recursive: true });
const claimsIndex = rest.indexOf('--claims');
const CLAIMS_PATH = claimsIndex >= 0 ? rest[claimsIndex + 1] : join(WEB, 'docs/operacao/replay/ai-offline-claims.json');
const claims = JSON.parse(readFileSync(CLAIMS_PATH, 'utf8'));
const tolerance = claims.tolerance.value;

const networkIsolation = spawnSync('unshare', ['-n', 'true']).status === 0;
function command(sample) {
  return sample === 'care'
    ? ['node', 'scripts/audit-care-summary-fidelity.mjs']
    : ['node', '--experimental-transform-types', 'scripts/diagnose-occupation-search.ts', sample];
}

// Static import closure: relative imports plus files read through new URL(..., import.meta.url).
function closure(webDir, entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(m?[jt]s)$/.test(file)) continue;
    const text = readFileSync(join(webDir, file), 'utf8');
    const refs = [...text.matchAll(/from '(\.[^']+)'/g), ...text.matchAll(/new URL\('(\.[^']+)', import\.meta\.url\)/g)];
    for (const [, ref] of refs) {
      let target = posix.normalize(posix.join(posix.dirname(file), ref));
      if (!existsSync(join(webDir, target)) && existsSync(join(webDir, `${target}.ts`))) target += '.ts';
      queue.push(target);
    }
  }
  return [...seen].sort();
}

function inputs(webDir, commit, sample) {
  return closure(webDir, command(sample).at(-1 - (sample === 'care' ? 0 : 1))).map(path => {
    const bytes = readFileSync(join(webDir, path));
    const blob = commit ? git(['rev-parse', `${commit}:${PREFIX}/${path}`]) : null;
    const checkedOut = execFileSync('git', ['hash-object', '--no-filters', join(webDir, path)], { encoding: 'utf8' }).trim();
    return { path, git_blob: blob, sha256: sha256(bytes), checkout_matches_object: blob ? blob === checkedOut : null };
  });
}

function execute(webDir, sample, env = {}) {
  const [bin, ...args] = command(sample);
  const childEnv = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: mkdtempSync(join(tmpdir(), 'home-')), TZ: CONTRACT.tz, LANG: CONTRACT.lang, ...env };
  const runner = networkIsolation ? ['unshare', ['-n', bin, ...args]] : [bin, args];
  const result = spawnSync(runner[0], runner[1], { cwd: webDir, env: childEnv, encoding: 'utf8', maxBuffer: 1 << 28 });
  rmSync(childEnv.HOME, { recursive: true, force: true });
  if (result.status !== 0) throw new Error(`${sample} saiu com ${result.status}: ${result.stderr}`);
  return result.stdout;
}

function metrics(sample, stdout) {
  if (sample !== 'care') {
    const { cases, ...summary } = JSON.parse(stdout);
    return { summary, cases };
  }
  const rows = [...stdout.matchAll(/│\s*\d+\s*│\s*'([^']+)'\s*│\s*'([^']+)'\s*│\s*'([^']+)'\s*│/g)].map(([, caso, review, verdict]) => ({ caso, review, verdict }));
  const summary = {};
  for (const { review, verdict } of rows) summary[`${review}/${verdict}`] = { count: (summary[`${review}/${verdict}`]?.count ?? 0) + 1 };
  return { summary, cases: rows };
}

function withWorktree(commit, fn) {
  const dir = mkdtempSync(join(tmpdir(), `wt-${commit.slice(0, 7)}-`));
  git(['worktree', 'add', '--detach', '--force', dir, commit]);
  try {
    return fn(join(dir, PREFIX), dir);
  } finally {
    git(['worktree', 'remove', '--force', dir]);
  }
}

function runAt(webDir, commit, sample, repoDir) {
  const outputs = Array.from({ length: CONTRACT.repeats }, () => execute(webDir, sample));
  const utc = execute(webDir, sample, { TZ: 'UTC' });
  const dirty = git(['status', '--porcelain'], repoDir);
  const { summary, cases } = metrics(sample, outputs[0]);
  return {
    id: `${commit.slice(0, 7)}:${sample}`,
    commit,
    tree: git(['rev-parse', `${commit}:${PREFIX}`]),
    sample,
    command: command(sample),
    inputs: inputs(webDir, commit, sample),
    stdout_sha256: sha256(outputs[0]),
    stdout_bytes: Buffer.byteLength(outputs[0]),
    deterministic: outputs.every(output => output === outputs[0]),
    tz_utc_same_output: utc === outputs[0],
    worktree_clean_after_run: dirty === '',
    summary,
    cases_sha256: sha256(JSON.stringify(cases)),
    cases,
  };
}

function plan() {
  const runs = new Map();
  for (const claim of claims.claims) for (const sample of claim.samples) runs.set(`${claim.commit}:${sample}`, { commit: claim.commit, sample });
  return [...runs.values()];
}

function evaluateClaims(runs) {
  return claims.claims.map(claim => {
    const doc = git(['show', `${claim.commit}:${claims.document}`]);
    const anchor_found = doc.includes(claim.anchor);
    const observed = {};
    for (const metric of Object.keys(claim.expected)) {
      observed[metric] = claim.samples.reduce((total, sample) => {
        const run = runs.find(item => item.commit === claim.commit && item.sample === sample);
        const value = run?.summary?.[claim.key]?.[metric];
        return value === undefined || total === null ? null : total + value;
      }, 0);
    }
    const deltas = Object.fromEntries(Object.entries(claim.expected).map(([metric, value]) => [metric, observed[metric] === null ? null : observed[metric] - value]));
    const pass = anchor_found && Object.values(deltas).every(delta => delta !== null && Math.abs(delta) <= tolerance);
    return { id: claim.id, commit: claim.commit, anchor_found, expected: claim.expected, observed, deltas, pass };
  });
}

function environment() {
  return {
    node: process.version,
    node_major_ok: Number(process.versions.node.split('.')[0]) === CONTRACT.node_major,
    platform: `${process.platform}-${process.arch}`,
    kernel: spawnSync('uname', ['-r'], { encoding: 'utf8' }).stdout.trim(),
    network_isolation: networkIsolation ? 'unshare -n (sem interfaces além de loopback)' : 'indisponível',
    contract: CONTRACT,
    tolerance: claims.tolerance,
  };
}

// Differences between the frozen manifest and a new replay, run by run.
function compareManifest(runs) {
  if (!existsSync(MANIFEST_PATH)) return { frozen: false, differences: [] };
  const frozen = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const differences = [];
  for (const run of runs) {
    const ref = frozen.runs.find(item => item.commit === run.commit && item.sample === run.sample);
    if (!ref) { differences.push({ run: run.id, field: 'run', frozen: null, observed: 'novo' }); continue; }
    for (const field of ['tree', 'stdout_sha256', 'cases_sha256']) if (ref[field] !== run[field]) differences.push({ run: run.id, field, frozen: ref[field], observed: run[field] });
    const key = item => `${item.path}:${item.git_blob}:${item.sha256}`;
    if (ref.inputs.map(key).join() !== run.inputs.map(key).join()) differences.push({ run: run.id, field: 'inputs', frozen: ref.inputs.map(key), observed: run.inputs.map(key) });
  }
  return { frozen: true, frozen_at: frozen.frozen_at, differences };
}

// What changed between the recording commit and the current checkout for the same sample.
function drift(runs) {
  const head = git(['rev-parse', 'HEAD']);
  const status = git(['status', '--porcelain', '--', PREFIX]);
  const latest = new Map();
  for (const run of runs) {
    const previous = latest.get(run.sample);
    if (!previous || isAncestor(previous.commit, run.commit)) latest.set(run.sample, run);
  }
  const current = new Map();
  withWorktree(head, (webDir, repoDir) => { for (const sample of latest.keys()) current.set(sample, runAt(webDir, head, sample, repoDir)); });
  return {
    head,
    uncommitted_in_web: status ? status.split('\n').length : 0,
    samples: [...latest.values()].map(base => {
      const now = current.get(base.sample);
      const changedInputs = now.inputs.filter(input => base.inputs.find(item => item.path === input.path)?.git_blob !== input.git_blob).map(input => input.path);
      const metricDiffs = [];
      for (const [key, value] of Object.entries(base.summary)) {
        if (typeof value !== 'object') { if (now.summary[key] !== value) metricDiffs.push({ key, base: value, head: now.summary[key] }); continue; }
        for (const [metric, number] of Object.entries(value)) if (now.summary[key]?.[metric] !== number) metricDiffs.push({ key: `${key}.${metric}`, base: number, head: now.summary[key]?.[metric] });
      }
      const newKeys = Object.keys(now.summary).filter(key => !(key in base.summary));
      return { sample: base.sample, base_commit: base.commit, changed_inputs: changedInputs, new_result_keys: newKeys, metric_differences: metricDiffs, head_stdout_sha256: now.stdout_sha256, head_deterministic: now.deterministic };
    }),
  };
}

function writeJson(name, data) {
  const path = join(OUT, name);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  return path;
}

function replay() {
  const byCommit = new Map();
  for (const item of plan()) byCommit.set(item.commit, [...(byCommit.get(item.commit) ?? []), item.sample]);
  const runs = [];
  for (const [commit, samples] of byCommit) withWorktree(commit, (webDir, repoDir) => { for (const sample of samples) runs.push(runAt(webDir, commit, sample, repoDir)); });
  return { runs, claims: evaluateClaims(runs) };
}

const strip = run => { const { cases, ...rest } = run; return rest; };

if (mode === 'freeze') {
  const { runs, claims: results } = replay();
  if (!results.every(result => result.pass)) throw new Error('Há afirmações sem confirmação; o manifesto não foi congelado.');
  const manifest = { schema: 'workeasy.ai-offline-runs/1', frozen_at: new Date().toISOString(), claims_sha256: sha256(readFileSync(CLAIMS_PATH)), environment: environment(), runs: runs.map(strip) };
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifesto congelado com ${runs.length} execuções em ${relative(WEB, MANIFEST_PATH)}.`);
} else if (mode === 'replay') {
  const { runs, claims: results } = replay();
  const report = { schema: 'workeasy.ai-offline-replay/1', started_from: git(['rev-parse', 'HEAD']), claims_sha256: sha256(readFileSync(CLAIMS_PATH)), environment: environment(), claims: results, manifest: compareManifest(runs), drift: drift(runs), runs: runs.map(strip) };
  writeJson('replay-cases.json', runs.map(({ id, cases }) => ({ id, cases })));
  const path = writeJson('replay-report.json', report);
  const failed = results.filter(result => !result.pass);
  console.log(`Afirmações: ${results.length - failed.length}/${results.length} confirmadas com tolerância ${tolerance}. Execuções: ${runs.length}; determinísticas: ${runs.filter(run => run.deterministic).length}; TZ=UTC idêntico: ${runs.filter(run => run.tz_utc_same_output).length}; worktree limpa: ${runs.filter(run => run.worktree_clean_after_run).length}.`);
  console.log(`Manifesto congelado: ${report.manifest.frozen ? `${report.manifest.differences.length} diferença(s)` : 'ausente'}. Relatório: ${path}`);
  for (const sample of report.drift.samples) console.log(`Deriva ${sample.sample} (${sample.base_commit.slice(0, 7)} → HEAD): entradas alteradas ${sample.changed_inputs.length}, métricas alteradas ${sample.metric_differences.length}, novas chaves ${sample.new_result_keys.length}.`);
  if (failed.length || report.manifest.differences.length) process.exitCode = 1;
} else if (mode === 'recovery') {
  if (!existsSync(MANIFEST_PATH)) throw new Error('Congele o manifesto antes do ensaio de recuperação.');
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  // 1. Recovery from the remote object store only, using the identifiers in the manifest.
  const origin = git(['remote', 'get-url', 'origin']);
  const clone = mkdtempSync(join(tmpdir(), 'recovery-clone-'));
  execFileSync('git', ['clone', '--quiet', '--no-checkout', '--filter=blob:none', origin, clone], { stdio: 'inherit' });
  const restored = manifest.runs.map(ref => {
    const dir = mkdtempSync(join(tmpdir(), `restore-${ref.commit.slice(0, 7)}-`));
    execFileSync('sh', ['-c', `git -C "${clone}" archive "${ref.commit}" "${PREFIX}" | tar -x -C "${dir}"`]);
    const webDir = join(dir, PREFIX);
    const identity = ref.inputs.every(input => sha256(readFileSync(join(webDir, input.path))) === input.sha256);
    const tree = git(['rev-parse', `${ref.commit}:${PREFIX}`], clone);
    const stdout = execute(webDir, ref.sample);
    rmSync(dir, { recursive: true, force: true });
    return { id: ref.id, tree_matches: tree === ref.tree, inputs_match: identity, stdout_matches: sha256(stdout) === ref.stdout_sha256 };
  });
  rmSync(clone, { recursive: true, force: true });
  // 2. Targeted rollback of a rejected hypothesis and roll-forward, on a worktree of the current commit.
  const head = git(['rev-parse', 'HEAD']);
  const rollback = withWorktree(head, (webDir, repoDir) => {
    const blobs = commit => ROLLBACK.paths.map(path => git(['rev-parse', `${commit}:${PREFIX}/${path}`]));
    const working = () => ROLLBACK.paths.map(path => execFileSync('git', ['hash-object', '--no-filters', join(webDir, path)], { encoding: 'utf8' }).trim());
    const headBlobs = blobs(head);
    git(['checkout', ROLLBACK.restore, '--', ...ROLLBACK.paths.map(path => `${PREFIX}/${path}`)], repoDir);
    const rolledBack = working();
    const samples = ['initial', 'qa', 'validation', 'intent', 'context'];
    const outputs = Object.fromEntries(samples.map(sample => [sample, metrics(sample, execute(webDir, sample)).summary]));
    const sum = (key, metric) => samples.reduce((total, sample) => total + outputs[sample][key][metric], 0);
    const refDigests = Object.fromEntries(samples.map(sample => [sample, manifest.runs.find(run => run.commit === ROLLBACK.restore && run.sample === sample)?.stdout_sha256]));
    const digestsAfterRollback = Object.fromEntries(samples.map(sample => [sample, sha256(execute(webDir, sample))]));
    const care = sha256(execute(webDir, 'care'));
    const careRef = manifest.runs.find(run => run.sample === 'care').stdout_sha256;
    const catalogBlob = execFileSync('git', ['hash-object', '--no-filters', join(webDir, 'catalog/areas.json')], { encoding: 'utf8' }).trim();
    git(['checkout', head, '--', ...ROLLBACK.paths.map(path => `${PREFIX}/${path}`)], repoDir);
    const rolledForward = working();
    const lessons = metrics('lessons', execute(webDir, 'lessons')).summary;
    return {
      head,
      rejected_commit: ROLLBACK.rejected,
      restored_from: ROLLBACK.restore,
      paths: ROLLBACK.paths,
      rollback_blobs_match_restore: rolledBack.join() === blobs(ROLLBACK.restore).join(),
      rollback_stdout_matches_frozen: samples.every(sample => digestsAfterRollback[sample] === refDigests[sample]),
      rollback_metrics: { focused_first_three: sum('web_with_focused_lexical_fallback', 'matched_first_three'), focused_ambiguous_with_results: sum('web_with_focused_lexical_fallback', 'ambiguous_with_results'), focused_determinate_empty: sum('web_with_focused_lexical_fallback', 'determinate_empty'), lesson_key_absent: samples.every(sample => !('web_with_lesson_topic_fallback' in outputs[sample])) },
      controls_preserved: { catalog_blob_unchanged: catalogBlob === git(['rev-parse', `${head}:${PREFIX}/catalog/areas.json`]), care_audit_stdout_matches_frozen: care === careRef },
      roll_forward_blobs_match_head: rolledForward.join() === headBlobs.join(),
      roll_forward_lessons: { first_three: lessons.web_with_lesson_topic_fallback.matched_first_three, ambiguous_with_results: lessons.web_with_lesson_topic_fallback.ambiguous_with_results },
      worktree_clean_after: git(['status', '--porcelain'], repoDir) === '',
    };
  });
  const report = { schema: 'workeasy.ai-offline-recovery/1', environment: environment(), origin_host: new URL(origin.replace(/^git@([^:]+):/, 'https://$1/')).host, restored, rollback };
  const path = writeJson('recovery-report.json', report);
  console.log(`Recuperação a partir do remoto: ${restored.filter(item => item.tree_matches && item.inputs_match && item.stdout_matches).length}/${restored.length} execuções idênticas ao manifesto.`);
  console.log(`Rollback: blobs ${rollback.rollback_blobs_match_restore ? 'idênticos' : 'divergentes'}; saídas ${rollback.rollback_stdout_matches_frozen ? 'idênticas' : 'divergentes'}; foco ${rollback.rollback_metrics.focused_first_three}/70, ambíguas ${rollback.rollback_metrics.focused_ambiguous_with_results}/38. Retorno: ${rollback.roll_forward_blobs_match_head ? 'idêntico ao HEAD' : 'divergente'}, aulas ${rollback.roll_forward_lessons.first_three}/10. Relatório: ${path}`);
  const ok = restored.every(item => item.tree_matches && item.inputs_match && item.stdout_matches) && rollback.rollback_blobs_match_restore && rollback.rollback_stdout_matches_frozen && rollback.roll_forward_blobs_match_head && Object.values(rollback.controls_preserved).every(Boolean) && rollback.worktree_clean_after;
  if (!ok) process.exitCode = 1;
} else {
  throw new Error('Use replay, recovery ou freeze.');
}
