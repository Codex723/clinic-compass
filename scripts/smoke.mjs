// Smoke test: boot the production build, fetch /, and check the core
// promises are actually in the served HTML. Run after `npm run build`.
// No backend env is needed on purpose — the bundled demo fallback must keep
// the core loop alive with zero configuration, and this proves it boots.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

if (!existsSync(new URL('../.next/BUILD_ID', import.meta.url))) {
  console.error('smoke: no production build found. Run `npm run build` first.');
  process.exit(1);
}

const port = Number(process.env.SMOKE_PORT || 3100 + (process.pid % 400));
const base = `http://127.0.0.1:${port}`;
const server = spawn('./node_modules/.bin/next', ['start', '-p', String(port), '-H', '127.0.0.1'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '' },
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));

const stop = () => {
  try { process.kill(-server.pid, 'SIGTERM'); } catch { try { server.kill('SIGTERM'); } catch {} }
};
process.on('SIGINT', () => { stop(); process.exit(130); });

async function waitForServer(deadlineMs = 60_000) {
  const end = Date.now() + deadlineMs;
  while (Date.now() < end) {
    if (server.exitCode !== null) throw new Error(`server exited early (${server.exitCode})\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { signal: AbortSignal.timeout(3_000) });
      if (res.ok) return res;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not answer within ${deadlineMs}ms\n${serverLog}`);
}

try {
  const res = await waitForServer();
  const html = await res.text();
  const required = ['Clinic Compass', 'Demo data', 'Not for emergencies'];
  const missing = required.filter((s) => !html.includes(s));
  if (missing.length) throw new Error(`missing from served HTML: ${missing.join(', ')}`);
  if (!res.headers.get('content-security-policy')) throw new Error('missing Content-Security-Policy header');
  if (!res.headers.get('x-content-type-options')) throw new Error('missing X-Content-Type-Options header');

  const manifest = await fetch(base + '/manifest.webmanifest', { signal: AbortSignal.timeout(5_000) });
  if (!manifest.ok) throw new Error(`manifest returned ${manifest.status}`);

  console.log(`smoke: OK — / 200 with ${required.join(' / ')}, security headers, manifest (${html.length} bytes HTML)`);
} catch (error) {
  console.error('smoke: FAIL —', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  stop();
}
