#!/usr/bin/env node
/**
 * npm run deploy: puts QueueSmart online from this laptop, for free.
 *
 *   1. starts MySQL in Docker and adds the demo data if it is empty (db:start)
 *   2. builds the website (Expo web export into dist/)
 *   3. starts the server, which serves both the API and the website on :4000
 *   4. opens a Cloudflare Quick Tunnel: a public https://….trycloudflare.com
 *      address for that server (no account needed; a new address each run)
 *   5. starts Expo for the phones behind a second tunnel, with the app pointed
 *      at the public API address, so Expo Go works from any network
 *
 * Flags:
 *   --build-only   only step 2 (npm run build:web)
 *   --no-phone     skip step 5 (website only)
 *   --lan          step 5 without the second tunnel: phones must share the laptop's Wi-Fi
 *
 * Ctrl+C stops everything except MySQL, which keeps running in Docker (and
 * keeps its data) until `npm run db:down` in server/.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SERVER = `${ROOT}server`;
const PORT = 4000;
const LOCAL = `http://localhost:${PORT}`;
const METRO_PORT = 8081;
const WINDOWS = process.platform === 'win32';
const args = new Set(process.argv.slice(2));

const children = [];

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', shell: WINDOWS, ...options });
  if (result.status !== 0) {
    throw new Error(`"${command} ${commandArgs.join(' ')}" failed (see above).`);
  }
}

function start(command, commandArgs, options = {}) {
  const child = spawn(command, commandArgs, { shell: WINDOWS, ...options });
  children.push(child);
  return child;
}

function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
  }
}

function prefix(stream, label) {
  stream.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) console.log(`[${label}] ${line}`);
    }
  });
}

function buildWeb() {
  console.log('\nBuilding the website into dist/ ...');
  // "/" makes the app call the API on the same address the page came from.
  run('npx', ['expo', 'export', '--platform', 'web', '--clear'], {
    cwd: ROOT,
    env: { ...process.env, EXPO_PUBLIC_API_URL: '/' },
  });
}

async function waitForServer(base = LOCAL, seconds = 30) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return;
    } catch {
      // not answering yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${base}/health did not answer within ${seconds} seconds.`);
}

function findCloudflared() {
  const candidates = ['cloudflared'];
  if (WINDOWS) {
    candidates.push(
      'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
      'C:\\Program Files\\cloudflared\\cloudflared.exe'
    );
  }
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (probe.status === 0) return candidate;
  }
  throw new Error(
    'cloudflared is not installed. Install it once with\n' +
      '  winget install --id Cloudflare.cloudflared\n' +
      '(Mac: brew install cloudflared), open a new terminal, and run this again.'
  );
}

// cloudflared prints the address it got on stderr, inside a box of text.
function openTunnel(cloudflared, target) {
  return new Promise((resolve, reject) => {
    const tunnel = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', target]);
    children.push(tunnel);
    const timer = setTimeout(() => reject(new Error('Cloudflare did not hand out an address within 60 seconds.')), 60_000);
    const look = (chunk) => {
      const match = chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    };
    tunnel.stdout.on('data', look);
    tunnel.stderr.on('data', look);
    tunnel.on('exit', (code) => reject(new Error(`cloudflared stopped (exit code ${code}).`)));
  });
}

async function main() {
  if (args.has('--build-only')) {
    buildWeb();
    return;
  }

  const cloudflared = findCloudflared();

  if (!existsSync(`${SERVER}/node_modules`)) {
    console.log('Installing the server packages first ...');
    run('npm', ['ci'], { cwd: SERVER });
  }

  console.log('Starting the database ...');
  run('npm', ['run', 'db:start'], { cwd: SERVER });

  buildWeb();

  console.log('\nStarting the server ...');
  const server = start('node', ['--env-file-if-exists=.env', 'src/index.js'], { cwd: SERVER });
  prefix(server.stdout, 'server');
  prefix(server.stderr, 'server');
  server.on('exit', (code) => {
    if (code) console.error(`[server] stopped with exit code ${code}.`);
  });
  await waitForServer();

  console.log('\nOpening the public tunnel ...');
  const publicUrl = await openTunnel(cloudflared, LOCAL);
  // A brand-new trycloudflare address takes a few seconds to reach DNS.
  console.log(`Waiting for ${publicUrl} to answer ...`);
  await waitForServer(publicUrl, 90);

  console.log('\n==========================================================');
  console.log(' QueueSmart is online');
  console.log(`   Website (anyone): ${publicUrl}`);
  console.log(`   On this laptop:   ${LOCAL}`);
  console.log('   Admin:   admin@queuesmart.test   / Admin#2026');
  console.log('   Patient: patient@queuesmart.test / Patient#2026');
  console.log('==========================================================\n');

  if (args.has('--no-phone')) {
    console.log('Website only (--no-phone). Ctrl+C stops the server and the tunnel.');
    return;
  }

  // Expo Go reaches the dev server (port 8081) through a second Cloudflare
  // tunnel. EXPO_PACKAGER_PROXY_URL makes Expo put that address in its QR code
  // and manifest. (Expo's own --tunnel uses ngrok, which kept timing out, and
  // cannot find a global @expo/ngrok on Windows.) --lan skips this: phones
  // must then share the laptop's Wi-Fi.
  const phoneEnv = { ...process.env, EXPO_PUBLIC_API_URL: publicUrl };
  if (!args.has('--lan')) {
    console.log('Opening a second tunnel for Expo Go ...');
    const metroUrl = await openTunnel(cloudflared, `http://localhost:${METRO_PORT}`);
    phoneEnv.EXPO_PACKAGER_PROXY_URL = metroUrl;
    console.log(`   Expo Go link (type it in if the QR code won't scan): ${metroUrl.replace('https://', 'exp://')}`);
  }

  console.log('\nStarting Expo for the phones: scan the QR code below with Expo Go.');
  console.log('The first open takes a minute while the app bundles.\n');
  const expo = start('npx', ['expo', 'start', '--clear', '--lan', '--port', String(METRO_PORT)], {
    cwd: ROOT,
    stdio: 'inherit',
    env: phoneEnv,
  });
  expo.on('exit', () => {
    stopAll();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(0);
});

main().catch((error) => {
  console.error(`\n${error.message}`);
  stopAll();
  process.exit(1);
});
