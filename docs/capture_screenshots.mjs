import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = 'C:\\Users\\maula\\Documents\\Personal Files\\programming\\personal\\gencar-cloudflare\\docs\\screenshots';
const PROD = 'https://gencar.my.id';
const STAGING = 'https://gencar-v2-staging.smamalik33.workers.dev';
const PORT = 9223;
const USER_DATA = path.join(OUT_DIR, '_chrome_profile');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.rmSync(USER_DATA, { recursive: true, force: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    return res?.result?.value;
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile,
    });
  }
  async goto(url, waitMs = 2800) {
    await this.send('Page.navigate', { url });
    await sleep(waitMs);
    await this.dismissTours();
  }
  async dismissTours() {
    await this.eval(`(() => {
      try {
        for (const k of ['gencar_tour_member_v1', 'gencar_tour_admin_v1', 'gencar_tour_member', 'gencar_tour_admin']) {
          localStorage.setItem(k, '1');
        }
        document.querySelectorAll('.driver-popover-close-btn').forEach(b => b.click());
        document.querySelectorAll('.driver-overlay, .driver-popover, .driver-active-element').forEach(el => {
          if (el.classList.contains('driver-overlay') || el.classList.contains('driver-popover')) el.remove();
        });
      } catch {}
    })()`);
    await sleep(300);
  }
  async shot(filename) {
    await this.dismissTours();
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    const full = path.join(OUT_DIR, filename);
    fs.writeFileSync(full, Buffer.from(data, 'base64'));
    const sizeKB = Math.round(fs.statSync(full).size / 1024);
    console.log(`[SHOT] ${filename} (${sizeKB} KB)`);
  }
  async clickButtonByText(text, exact = false) {
    const ok = await this.eval(`(() => {
      const target = ${JSON.stringify(text.toLowerCase())};
      const exact = ${exact};
      const btns = Array.from(document.querySelectorAll('button, a, [role="tab"]'));
      const found = btns.find(b => {
        const t = (b.innerText || b.textContent || '').trim().toLowerCase();
        return exact ? t === target : (t === target || t.includes(target));
      });
      if (found) { found.click(); return true; }
      return false;
    })()`);
    await sleep(1800);
    await this.dismissTours();
    return ok;
  }
  async login(baseUrl, email, password) {
    await this.goto(`${baseUrl}/login`, 2200);
    await this.eval(`(() => {
      const setVal = (el, val) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const emailEl = document.querySelector('input[type="email"], input[name="email"]');
      const passEl = document.querySelector('input[type="password"]');
      if (emailEl) setVal(emailEl, ${JSON.stringify(email)});
      if (passEl) setVal(passEl, ${JSON.stringify(password)});
      const btn = document.querySelector('button[type="submit"]');
      if (btn) btn.click();
    })()`);
    await sleep(3500);
    await this.dismissTours();
    const loc = await this.eval('window.location.href');
    console.log(`[LOGIN] ${email} -> ${loc}`);
  }
  async logout() {
    await this.eval(`(() => {
      localStorage.clear();
      sessionStorage.clear();
    })()`);
    await this.send('Network.clearBrowserCookies');
  }
}

async function main() {
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${USER_DATA}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(300);
  }
  if (!wsUrl) throw new Error('Chrome CDP failed to start');

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });

  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.setViewport(1440, 900, false);

  try {
    // 1. PUBLIC PAGES (Production gencar.my.id)
    await cdp.goto(`${PROD}/`, 3000);
    await cdp.shot('01_public_home.png');

    await cdp.goto(`${PROD}/kegiatan`, 2500);
    await cdp.shot('02_public_kegiatan.png');

    await cdp.goto(`${PROD}/galeri`, 2500);
    await cdp.shot('03_public_galeri.png');

    // 2. AUTH & REGISTER (Staging)
    await cdp.goto(`${STAGING}/login`, 2200);
    await cdp.shot('04_login.png');

    await cdp.goto(`${STAGING}/daftar`, 2200);
    await cdp.shot('05_register.png');

    // 3. MEMBER PORTAL (Staging)
    await cdp.setViewport(1280, 820, false);
    await cdp.login(STAGING, 'member@staging.gencar.id', 'Staging123!');
    await cdp.shot('06_member_beranda.png');

    // Mobile responsive view of Member Beranda
    await cdp.setViewport(390, 844, true);
    await sleep(800);
    await cdp.shot('07_member_mobile.png');
    await cdp.setViewport(1280, 820, false);
    await sleep(600);

    await cdp.clickButtonByText('Komunitas');
    await cdp.shot('08_member_komunitas.png');

    await cdp.clickButtonByText('Loker');
    await cdp.shot('09_member_loker.png');

    await cdp.clickButtonByText('Lapak Warga');
    await cdp.shot('10_member_lapak.png');

    await cdp.clickButtonByText('Profil', true);
    await cdp.shot('11_member_profil.png');

    await cdp.clickButtonByText('Statistik', true);
    await cdp.shot('12_member_statistik.png');

    // 4. ADMIN DASHBOARD (Staging - Admin Daerah)
    await cdp.logout();
    await cdp.setViewport(1440, 900, false);
    await cdp.login(STAGING, 'admin@staging.gencar.id', 'Staging123!');
    await cdp.shot('13_admin_anggota.png');

    await cdp.clickButtonByText('Kegiatan', true);
    await cdp.shot('14_admin_kegiatan.png');

    await cdp.clickButtonByText('Pengumuman', true);
    await cdp.shot('15_admin_pengumuman.png');

    await cdp.clickButtonByText('Komunitas', true);
    await cdp.shot('16_admin_komunitas.png');

    await cdp.clickButtonByText('CMS', true);
    await cdp.shot('17_admin_cms.png');

    await cdp.clickButtonByText('Statistik', true);
    await cdp.shot('18_admin_statistik.png');

    await cdp.clickButtonByText('Pengaturan Fitur');
    await cdp.shot('19_admin_pengaturan.png');

    await cdp.clickButtonByText('Wilayah', true);
    await cdp.shot('20_admin_wilayah.png');

    console.log('ALL SCREENSHOTS CAPTURED SUCCESSFULLY!');
  } finally {
    ws.close();
    chrome.kill();
    await sleep(500);
    fs.rmSync(USER_DATA, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
