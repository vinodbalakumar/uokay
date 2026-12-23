#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import net from 'node:net';

const routes = ['/', '/about/', '/contact/', '/help/', '/download/', '/account-deletion/'];
const viewports = [320, 375, 768, 1280];
const requiredNavigation = ['/about', '/help', '/contact', '/download'];
const args = process.argv.slice(2);
const valueAfter = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const baseUrl = valueAfter('--base-url', 'http://127.0.0.1:4174').replace(/\/$/, '');
const jsonOut = valueAfter('--json-out', null);
const requireEdge = args.includes('--require-edge');
const edgePath = process.env.EDGE_PATH || [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
].find(candidate => candidate && fs.existsSync(candidate));

function finish(result) {
  const json = `${JSON.stringify(result, null, 2)}\n`;
  if (jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true });
    fs.writeFileSync(jsonOut, json);
  }
  process.stdout.write(json);
}

if (!edgePath || !fs.existsSync(edgePath)) {
  finish({ status: 'skipped', reason: 'Microsoft Edge was not found; set EDGE_PATH to msedge.exe.', baseUrl, checks: [] });
  process.exit(requireEdge ? 2 : 0);
}

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

const checks = [];
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'uokay-edge-responsive-'));
let edge;
let socket;
let nextId = 0;
const pending = new Map();

try {
  const response = await fetch(baseUrl);
  if (!response.ok) throw new Error(`Preview server returned HTTP ${response.status} at ${baseUrl}`);

  const port = await availablePort();
  edge = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run',
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--remote-allow-origins=*', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });

  let version;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; }
    catch { await delay(250); }
  }
  if (!version) throw new Error('Edge DevTools endpoint did not start within 15 seconds.');

  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject, timer } = pending.get(message.id);
    clearTimeout(timer);
    pending.delete(message.id);
    message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  for (const width of viewports) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    for (const route of routes) {
      const navigation = await send('Page.navigate', { url: `${baseUrl}${route}` });
      let ready = false;
      for (let attempt = 0; attempt < 60; attempt += 1) {
        const state = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
        if (state.result.value === 'complete') { ready = true; break; }
        await delay(100);
      }
      const evaluated = await send('Runtime.evaluate', {
        expression: `(() => {
          const nav = document.querySelector('nav[aria-label="Main navigation"]');
          return {
            width: innerWidth,
            clientWidth: document.documentElement.clientWidth,
            documentWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
            heading: document.querySelector('h1')?.innerText?.trim() || '',
            hasMain: !!document.querySelector('main'),
            navigation: [...(nav?.querySelectorAll('a[href]') || [])].map(link => new URL(link.href).pathname),
            availabilityNotice: document.body.innerText.includes('Mobile app in development'),
          };
        })()`,
        returnByValue: true,
      });
      const metrics = evaluated.result.value;
      const assertions = {
        loaded: ready && !navigation.errorText,
        noHorizontalOverflow: metrics.documentWidth <= metrics.clientWidth && metrics.bodyWidth <= metrics.clientWidth,
        pageContent: !!metrics.heading && metrics.hasMain,
        primaryNavigation: requiredNavigation.every(item => metrics.navigation.includes(item)),
        truthfulDownloadAvailability: route !== '/download/' || metrics.availabilityNotice,
      };
      checks.push({ route, viewport: width, status: Object.values(assertions).every(Boolean) ? 'passed' : 'failed', assertions, metrics });
    }
  }
} catch (error) {
  checks.push({ status: 'failed', error: error.message });
} finally {
  for (const item of pending.values()) clearTimeout(item.timer);
  try { socket?.close(); } catch {}
  if (edge && !edge.killed) {
    edge.kill();
    await delay(500);
  }
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

const failed = checks.filter(check => check.status === 'failed').length;
const tested = checks.filter(check => check.assertions).length;
finish({ status: failed ? 'failed' : 'passed', baseUrl, browser: 'Microsoft Edge headless', total: tested, passed: tested - failed, failed, checks });
process.exit(failed ? 1 : 0);
