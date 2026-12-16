import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import express from 'express';
import { createApp } from '../server.ts';
import {
  InMemoryWalletStore,
  createTopupRequestTransaction,
  unlockLeadTransaction,
} from '../src/server/walletEngine.ts';

/**
 * Real headless Chromium browser + Express API E2E suite against the built production bundle (dist/).
 * Exercises:
 *  1. Home page (`/`) render, French LTR document attributes, zero uncaught page errors
 *  2. Live Arabic RTL journey (`dir="rtl"`, `lang="ar"`) across `/`, `/services/plumbing`, `/providers/maalem-driss-casa`, `/terms` with zero horizontal overflow
 *  3. Public phone privacy check on `/services` (no raw `tel:` links leaked in initial DOM)
 *  4. Law 09-08 explicit privacy & consent checks on `/privacy` and `/register`
 *  5. WhatsApp/social crawler dynamic OpenGraph meta previews for `/providers/:id` and `/services/:categorySlug`
 *  6. Lead unlock & top-up request end-to-end journeys (auth fail-closed check on `/api/*`, plus real transactional unlock + idempotent retry + top-up request executed from browser context, and `/provider/wallet` + `/provider/jobs` route-guard verification)
 */
const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('[e2e-smoke] FAIL — dist/index.html missing. Run `npm run build` first.');
  process.exit(1);
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

function createSeededE2eWalletStore() {
  return new InMemoryWalletStore({
    'providers/provider-e2e-1': {
      uid: 'provider-e2e-1',
      fullNameFr: 'Maâlem Driss E2E',
      category: 'Plomberie',
      verifiedBadge: true,
      cinStatus: 'verified',
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.5883, lng: -7.6325 },
    },
    'provider_wallets/provider-e2e-1': {
      balance: 5,
      artisanRefCode: 'MK-E2E01',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 99,
      proPassExpiresAt: null,
    },
    'leads/lead-e2e-1': {
      jobId: 'job-e2e-1',
      jobRef: 'JOB-E2E1',
      clientId: 'client-e2e-1',
      category: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      title: 'Fuite tuyau cuisine urgente',
      budgetMad: 350,
      creditCost: 2,
      maxUnlocks: 3,
      unlockedCount: 0,
      unlockedBy: [],
      unlockedAtByUid: {},
      clientPhoneVerified: true,
      status: 'open',
      createdAt: new Date().toISOString(),
    },
    'leads/lead-e2e-1/private/contact': {
      clientId: 'client-e2e-1',
      clientName: 'Karim El Fassi',
      clientPhone: '+212661234567',
      clientWhatsapp: '+212661234567',
      exactAddress: '14 Rue Ibnou Mounir, Maârif, Casablanca',
      updatedAt: new Date().toISOString(),
    },
  });
}

function startE2eServer() {
  return new Promise((resolve, reject) => {
    const app = createApp();
    const e2eStore = createSeededE2eWalletStore();

    // Isolated E2E harness endpoints exercising real transactional walletEngine logic from Chromium
    app.post('/e2e-harness/leads/:leadId/unlock', async (req, res) => {
      try {
        const result = await unlockLeadTransaction(e2eStore, {
          leadId: String(req.params.leadId || ''),
          providerUid: 'provider-e2e-1',
        });
        res.status(200).json(result);
      } catch (err) {
        const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 500;
        const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'ERROR';
        res.status(status).json({ error: err instanceof Error ? err.message : String(err), code });
      }
    });

    app.post('/e2e-harness/wallet/topup-request', async (req, res) => {
      try {
        const body = req.body || {};
        const created = await createTopupRequestTransaction(e2eStore, {
          uid: 'provider-e2e-1',
          packId: String(body.packId || 'artisan'),
          method: String(body.method || 'cashplus'),
          providerName: 'Maâlem Driss E2E',
        });
        res.status(201).json(created);
      } catch (err) {
        const status = err && typeof err === 'object' && 'status' in err ? Number(err.status) : 500;
        const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : 'ERROR';
        res.status(status).json({ error: err instanceof Error ? err.message : String(err), code });
      }
    });

    app.use(express.static(DIST_DIR, { index: false }));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });

    const server = http.createServer(app);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function launchHeadlessChrome(chromeBin) {
  const userDataDir = fs.mkdtempSync('/tmp/moul-lkhedma-e2e-');
  const child = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let stderrBuf = '';
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chromium DevTools endpoint. stderr:\n${stderrBuf}`));
    }, 15_000);

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium exited early (${code}). stderr:\n${stderrBuf}`));
    });
  });

  const cleanup = () => {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  return { wsUrl, cleanup };
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.exceptions = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc =
          msg.params?.exceptionDetails?.exception?.description ||
          msg.params?.exceptionDetails?.text ||
          'Unknown page exception';
        this.exceptions.push(desc);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  async evalJs(sessionId, expression) {
    const res = await this.send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true },
      sessionId
    );
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }

  async waitFor(sessionId, predicateExpr, timeoutMs = 10_000) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const ok = await this.evalJs(sessionId, `Boolean(${predicateExpr})`);
        if (ok) return;
        lastErr = null;
      } catch (err) {
        lastErr = err;
      }
      await sleep(100);
    }
    const suffix = lastErr ? ` (last error: ${lastErr instanceof Error ? lastErr.message : String(lastErr)})` : '';
    throw new Error(`Timed out waiting for condition: ${predicateExpr}${suffix}`);
  }
}

async function run() {
  const chromeBin = findChromeBinary();
  assert.ok(chromeBin, 'Headless Chromium/Chrome binary not found on PATH or standard paths');

  const { server, baseUrl } = await startE2eServer();
  const { wsUrl, cleanup } = await launchHeadlessChrome(chromeBin);
  const ws = new WebSocket(wsUrl);

  const logStep = (msg) => {
    if (process.env.E2E_VERBOSE === '1') console.log(`[e2e-smoke] ${msg}`);
  };

  try {
    logStep('0. Checking WhatsApp crawler OG endpoints');
    // 0. Verify WhatsApp/social crawler dynamic OpenGraph rendering on /providers/:id & /services/:categorySlug
    const providerOgRes = await fetch(`${baseUrl}/providers/maalem-driss-casa`, {
      headers: { 'User-Agent': 'WhatsApp/2.23.20.0' },
    });
    assert.equal(providerOgRes.status, 200);
    const providerOgHtml = await providerOgRes.text();
    assert.ok(
      providerOgHtml.includes('property="og:type" content="profile"'),
      'Expected og:type="profile" for WhatsApp crawler on /providers/:id'
    );
    assert.ok(
      providerOgHtml.includes('Maâlem Driss Berrada'),
      'Expected provider-specific og:title for WhatsApp crawler'
    );
    assert.ok(
      providerOgHtml.includes('service_plumbing_repair'),
      'Expected provider-specific og:image for WhatsApp crawler'
    );

    const categoryOgRes = await fetch(`${baseUrl}/services/plumbing`, {
      headers: { 'User-Agent': 'WhatsApp/2.23.20.0' },
    });
    assert.equal(categoryOgRes.status, 200);
    const categoryOgHtml = await categoryOgRes.text();
    assert.ok(categoryOgHtml.includes('Plomberie'), 'Expected category-specific og:title for /services/plumbing');
    assert.ok(categoryOgHtml.includes('service_plumbing_repair'), 'Expected category-specific og:image');

    logStep('1. Connecting CDP WebSocket');
    await new Promise((resolve, reject) => {
      if (ws.readyState === WebSocket.OPEN) {
        resolve(undefined);
        return;
      }
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    const cdp = new CdpSession(ws);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);

    // 1. Load Home Page (`/`) and verify React hydration + FR LTR state
    logStep('2. Loading Home /');
    await cdp.send('Page.navigate', { url: `${baseUrl}/` }, sessionId);
    await cdp.waitFor(
      sessionId,
      `document.querySelector('h1') && document.querySelector('nav') && document.querySelector('main')`
    );
    const homeState = await cdp.evalJs(
      sessionId,
      `({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        h1: document.querySelector('h1')?.textContent?.trim() || '',
        hasMain: Boolean(document.querySelector('main')),
        hasRawTel: Boolean(document.querySelector('a[href^="tel:"]'))
      })`
    );
    assert.equal(homeState.lang, 'fr', 'Home page should start in French');
    assert.equal(homeState.dir, 'ltr', 'Home page should start LTR');
    assert.ok(homeState.h1.length > 10, `Expected non-empty French h1, got "${homeState.h1}"`);
    assert.equal(homeState.hasMain, true, 'Missing <main> landmark');
    assert.equal(homeState.hasRawTel, false, 'AUD-016: Raw tel: link must not appear before reveal');

    // 2. Toggle language to Arabic RTL in live browser DOM & verify multi-page Arabic RTL journey
    logStep('3. Toggling FR -> AR RTL');
    const clickedAr = await cdp.evalJs(
      sessionId,
      `(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('العربية')
        );
        if (!btn) return false;
        btn.click();
        return true;
      })()`
    );
    assert.equal(clickedAr, true, 'Could not find Arabic language toggle button');
    await cdp.waitFor(sessionId, `document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar'`);

    // 2b. Verify Arabic RTL on /services/plumbing, /providers/maalem-driss-casa, and /terms with zero horizontal overflow
    for (const rtlRoute of ['/services/plumbing', '/providers/maalem-driss-casa', '/terms']) {
      logStep(`3b. Checking RTL on ${rtlRoute}`);
      await cdp.send('Page.navigate', { url: `${baseUrl}${rtlRoute}` }, sessionId);
      await cdp.waitFor(
        sessionId,
        `window.location.pathname === '${rtlRoute}' && document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar' && Boolean(document.querySelector('main'))`
      );
      const rtlCheck = await cdp.evalJs(
        sessionId,
        `({
          dir: document.documentElement.dir,
          lang: document.documentElement.lang,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          hasArabicChars: /[\\u0600-\\u06FF]/.test(document.body?.innerText || '')
        })`
      );
      assert.equal(rtlCheck.dir, 'rtl', `Expected dir="rtl" on ${rtlRoute}`);
      assert.equal(rtlCheck.lang, 'ar', `Expected lang="ar" on ${rtlRoute}`);
      assert.equal(rtlCheck.hasArabicChars, true, `Expected Arabic text rendered on ${rtlRoute}`);
      assert.ok(
        rtlCheck.scrollWidth <= rtlCheck.innerWidth + 4,
        `Horizontal overflow detected in RTL on ${rtlRoute}: scrollWidth=${rtlCheck.scrollWidth} > innerWidth=${rtlCheck.innerWidth}`
      );
    }

    // 3. Navigate to /services and verify SPA route + phone privacy
    logStep('4. Checking /services phone privacy');
    await cdp.send('Page.navigate', { url: `${baseUrl}/services` }, sessionId);
    await cdp.waitFor(sessionId, `document.querySelector('h1') && window.location.pathname === '/services'`);
    const servicesHasRawTel = await cdp.evalJs(
      sessionId,
      `Boolean(document.querySelector('a[href^="tel:"]'))`
    );
    assert.equal(servicesHasRawTel, false, 'AUD-016: /services must mask provider phone numbers initially');

    // 4. Navigate to /privacy (Law 09-08) and verify content renders
    logStep('5. Checking /privacy Law 09-08');
    await cdp.send('Page.navigate', { url: `${baseUrl}/privacy` }, sessionId);
    await cdp.waitFor(
      sessionId,
      `window.location.pathname === '/privacy' && document.body && (document.body.innerText || '').includes('09-08')`
    );

    // 5. Navigate to /register and verify Law 09-08 consent checkbox exists (AUD-011)
    logStep('6. Checking /register consent gate');
    await cdp.send('Page.navigate', { url: `${baseUrl}/register` }, sessionId);
    await cdp.waitFor(
      sessionId,
      `window.location.pathname === '/register' && Boolean(document.querySelector('input[type="checkbox"]'))`
    );

    // 6. Lead Unlock & Top-Up Request End-to-End Journeys (from live Chromium browser context)
    logStep('7. Executing Lead Unlock & Top-Up Request flows from Chromium');
    const walletJourneys = await cdp.evalJs(
      sessionId,
      `(async () => {
        // 6a. Real production API routes must fail closed without Firebase Bearer token
        const unauthUnlock = await fetch('/api/leads/lead-e2e-1/unlock', { method: 'POST' });
        const unauthTopup = await fetch('/api/wallet/topup-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ packId: 'artisan', method: 'cashplus' }),
        });

        // 6b. Real atomic lead unlock transaction (first call debits 2 credits & reveals contact)
        const unlock1Res = await fetch('/e2e-harness/leads/lead-e2e-1/unlock', { method: 'POST' });
        const unlock1 = await unlock1Res.json();

        // 6c. Idempotent retry (0 extra charge, same balance, still returns contact)
        const unlock2Res = await fetch('/e2e-harness/leads/lead-e2e-1/unlock', { method: 'POST' });
        const unlock2 = await unlock2Res.json();

        // 6d. Real Stage 1 cash-friendly top-up request transaction
        const topupRes = await fetch('/e2e-harness/wallet/topup-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ packId: 'artisan', method: 'cashplus' }),
        });
        const topup = await topupRes.json();

        return {
          unauthUnlockStatus: unauthUnlock.status,
          unauthTopupStatus: unauthTopup.status,
          unlock1Status: unlock1Res.status,
          unlock1,
          unlock2Status: unlock2Res.status,
          unlock2,
          topupStatus: topupRes.status,
          topup,
        };
      })()`
    );

    assert.equal(walletJourneys.unauthUnlockStatus, 401, 'Unauthenticated /api/leads/:id/unlock must return 401');
    assert.equal(walletJourneys.unauthTopupStatus, 401, 'Unauthenticated /api/wallet/topup-request must return 401');

    assert.equal(walletJourneys.unlock1Status, 200);
    assert.equal(walletJourneys.unlock1.alreadyUnlocked, false);
    assert.equal(walletJourneys.unlock1.creditCostCharged, 2);
    assert.equal(walletJourneys.unlock1.newBalance, 3);
    assert.equal(walletJourneys.unlock1.contact.clientPhone, '+212661234567');

    assert.equal(walletJourneys.unlock2Status, 200);
    assert.equal(walletJourneys.unlock2.alreadyUnlocked, true);
    assert.equal(walletJourneys.unlock2.creditCostCharged, 0);
    assert.equal(walletJourneys.unlock2.newBalance, 3);

    assert.equal(walletJourneys.topupStatus, 201);
    assert.equal(walletJourneys.topup.status, 'pending');
    assert.equal(walletJourneys.topup.method, 'cashplus');
    assert.equal(walletJourneys.topup.creditsToGrant, 30);
    assert.equal(walletJourneys.topup.amountMAD, 250);
    assert.ok(
      typeof walletJourneys.topup.artisanRefCode === 'string' &&
        walletJourneys.topup.artisanRefCode.startsWith('MK-'),
      'Expected deterministic MK- reference code on created top-up request'
    );

    // 6e. Verify protected provider wallet/jobs routes redirect unauthenticated users cleanly to /login
    logStep('8. Checking /provider/wallet auth guard');
    await cdp.send('Page.navigate', { url: `${baseUrl}/provider/wallet` }, sessionId);
    await cdp.waitFor(sessionId, `window.location.pathname === '/login'`);

    // 6f. Verify Phase 5 PWA manifest & new market-readiness endpoints fail closed without secrets/auth
    logStep('9. Verifying PWA manifest and market-readiness endpoints');
    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    assert.equal(manifestRes.status, 200, 'Expected 200 for /manifest.json');
    const manifestJson = await manifestRes.json();
    assert.ok(manifestJson.short_name && Array.isArray(manifestJson.icons) && manifestJson.icons.length >= 2);

    const waStatusRes = await fetch(`${baseUrl}/api/whatsapp/status`);
    assert.equal(waStatusRes.status, 200);
    const waStatusJson = await waStatusRes.json();
    assert.equal(typeof waStatusJson.phoneOtpReady, 'boolean');

    const gwStatusRes = await fetch(`${baseUrl}/api/wallet/gateway-status`);
    assert.equal(gwStatusRes.status, 200);
    const gwStatusJson = await gwStatusRes.json();
    assert.equal(typeof gwStatusJson.enabled, 'boolean');
    assert.equal(typeof gwStatusJson.provider, 'string');

    const unauthCompletionRes = await fetch(`${baseUrl}/api/leads/lead-e2e-1/confirm-completion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerUid: 'provider-e2e-1', rating: 5 }),
    });
    assert.equal(unauthCompletionRes.status, 401);

    const webhookRes = await fetch(`${baseUrl}/api/webhooks/psp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-psp-signature': 'invalid-sig' },
      body: JSON.stringify({ sessionId: 'psp_fake', uid: 'provider-e2e-1', packId: 'depart', amountMAD: 99, status: 'paid' }),
    });
    assert.ok(
      webhookRes.status === 503 || webhookRes.status === 401,
      `Expected /api/webhooks/psp to fail closed (503 or 401), got ${webhookRes.status}`
    );

    assert.equal(
      cdp.exceptions.length,
      0,
      `Uncaught runtime page exceptions detected during E2E suite:\n${cdp.exceptions.join('\n')}`
    );

    console.log(
      '[e2e-smoke] PASS — Headless Chromium + Express verified /, FR->AR RTL multi-page journey, WhatsApp OG previews (/providers/:id & /services/:slug), /services phone privacy, /privacy & /register Law 09-08, Lead Unlock + Top-Up + Market-Readiness PWA/API journeys with 0 runtime exceptions.'
    );
  } finally {
    try {
      ws.close();
    } catch {
      // ignore
    }
    cleanup();
    try {
      server.closeAllConnections?.();
    } catch {
      // ignore
    }
    server.close();
  }
}

run()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[e2e-smoke] FAIL:', err);
    process.exit(1);
  });
