/* OpenCode (opencode.ai) as a Coach provider.
 *
 * `opencode run` is the non-interactive mode: the prompt rides as the one positional
 * argument and the reply lands on stdout, so a job is a question and an answer with no
 * session kept. The model flag is optional — with none set, the CLI answers with the
 * model its own config has as the default, which is what an owner who already runs
 * OpenCode locally expects.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from './spawn.js';

/**
 * The command a job runs. POSIX is easy — `opencode` on PATH. Windows cannot launch the
 * npm shim the way a shell does: spawn() has no shell here by design, and Node refuses
 * to exec a .cmd directly. The npm package ships a real opencode.exe beside the shim,
 * and the curl installer puts one in ~/.opencode/bin — resolve those once and run the
 * binary, so the job never needs a shell to find its CLI.
 */
const WIN_CANDIDATES = () => [
  process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', 'opencode-ai', 'bin', 'opencode.exe'),
  process.env.USERPROFILE && join(process.env.USERPROFILE, '.opencode', 'bin', 'opencode.exe')
].filter(Boolean);

let resolvedCli = null;
function cli() {
  if (resolvedCli) return resolvedCli;
  if (process.platform === 'win32') {
    const hit = WIN_CANDIDATES().find(c => existsSync(c));
    resolvedCli = hit || 'opencode';   // absent: check() reports the spawn error honestly
  } else {
    resolvedCli = 'opencode';
  }
  return resolvedCli;
}

/**
 * The exact argv every OpenCode job runs with, before the prompt.
 *
 * Exported so the shape is asserted by value rather than trusted: `run` is the one
 * subcommand that answers without opening the TUI, and `--model` is the only knob a
 * job should carry — everything else (theme, plugins, MCP servers) is the owner's own
 * OpenCode config speaking, which is the point of this provider.
 */
export function argvFor(model) {
  const argv = ['run'];
  if (model) argv.push('--model', model);
  return argv;
}

export default {
  id: 'opencode',
  spawns: true,
  cli: 'opencode',

  async check(cfg, env) {
    const bin = cli();
    const r = await run(bin, ['--version'], { env, timeoutMs: 20000 });
    if (r.spawnError) return { ok: false, error: `the ${bin} CLI is not installed in this image` };
    if (r.timedOut) return { ok: false, error: `the ${bin} CLI did not respond` };
    if (r.code !== 0) return { ok: false, error: (r.stderr || '').trim().slice(0, 300) || `${bin} --version exited ${r.code}` };
    return { ok: true, version: (r.stdout || '').trim() };
  },

  async invoke({ prompt, jobDir, env, model, timeoutMs }) {
    // The prompt is an argv element, never a shell string (spawn.js: no shell, ever), and
    // stdin is left empty: unlike Codex's `-`, OpenCode takes the message as an argument,
    // and piping it too would make the CLI read a second, empty message.
    //
    // The host's own opencode.json is not an input a job may inherit — it is exactly the
    // admin-invisible channel Codex gets --ignore-user-config against: it can carry plugins,
    // MCP servers, permission rules and a different default model, and an owner running
    // OpenCode V2 on this machine would see every job refuse to start. There is no
    // --ignore-config flag, so the job gets its own XDG_CONFIG_HOME holding a minimal
    // opencode.json, which is where the CLI resolves config from. The login is unaffected:
    // credentials ride in the auth store (XDG_DATA_HOME), not the config file.
    const configDir = join(jobDir, 'opencode-config');
    mkdirSync(join(configDir, 'opencode'), { recursive: true });
    writeFileSync(join(configDir, 'opencode', 'opencode.json'), '{}');
    const jobEnv = { ...env, XDG_CONFIG_HOME: configDir };
    const r = await run(cli(), [...argvFor(model), prompt], { cwd: jobDir, env: jobEnv, timeoutMs });
    return { ...r, text: (r.stdout || '').trim() };
  }
};
