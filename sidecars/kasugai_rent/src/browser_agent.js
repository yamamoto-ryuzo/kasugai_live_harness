import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { extractListingsFromBlocks } from './extract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_USER_DATA_DIR = path.resolve(__dirname, '..', '.runtime', 'chrome-profile');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildHomesSearchUrl(criteria = {}) {
  if (criteria.searchUrl) return criteria.searchUrl;
  const url = new URL('https://www.homes.co.jp/search/');
  const keyword = criteria.keyword || criteria.area || '';
  if (keyword) url.searchParams.set('kw', keyword);
  return url.toString();
}

export class RentBrowserAgent {
  constructor(options = {}) {
    this.channel = options.channel || process.env.KASUGAI_RENT_BROWSER_CHANNEL || 'chrome';
    this.userDataDir = options.userDataDir || process.env.KASUGAI_RENT_PROFILE_DIR || DEFAULT_USER_DATA_DIR;
    this.headless = options.headless ?? (process.env.KASUGAI_RENT_HEADLESS === '1');
    this.context = null;
    this.launching = null;
  }

  status() {
    return {
      running: Boolean(this.context),
      channel: this.channel,
      userDataDir: this.userDataDir,
      headless: this.headless,
      pages: this.context ? this.context.pages().length : 0
    };
  }

  async start(options = {}) {
    if (this.context) return this.status();
    if (this.launching) return this.launching;
    this.launching = (async () => {
      const headless = options.headless ?? this.headless;
      this.context = await chromium.launchPersistentContext(this.userDataDir, {
        channel: this.channel,
        headless,
        viewport: headless ? { width: 1365, height: 900 } : null,
        args: ['--disable-session-crashed-bubble', '--hide-crash-restore-bubble']
      });
      this.context.setDefaultTimeout(20000);
      this.headless = headless;
      return this.status();
    })();
    try {
      return await this.launching;
    } finally {
      this.launching = null;
    }
  }

  async stop() {
    if (!this.context) return this.status();
    const context = this.context;
    this.context = null;
    await context.close();
    return this.status();
  }

  async ensurePage() {
    await this.start();
    const pages = this.context.pages();
    return pages[0] || await this.context.newPage();
  }

  async detectHumanCheckpoint(page) {
    const title = (await page.title().catch(() => '')).toLowerCase();
    const url = page.url().toLowerCase();
    if (title.includes('captcha') || url.includes('captcha')) {
      return 'CAPTCHA または認証画面と思われるページです。表示中のブラウザで人間が確認操作を完了してください。';
    }
    const bodyText = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
    if (/captcha|ロボットではない|人間であることを確認|unusual traffic/i.test(bodyText.slice(0, 3000))) {
      return 'CAPTCHA または認証画面と思われるページです。表示中のブラウザで人間が確認操作を完了してください。';
    }
    return null;
  }

  async collectBlocks(page) {
    return page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href*="/chintai/room/"], a[href*="/chintai/bukken/"]')];
      const seen = new Set();
      const out = [];
      for (const anchor of anchors) {
        const href = new URL(anchor.getAttribute('href'), location.href).href;
        if (seen.has(href)) continue;
        seen.add(href);
        let container = anchor;
        for (let depth = 0; depth < 7 && container.parentElement; depth += 1) {
          container = container.parentElement;
          const text = (container.innerText || '').replace(/\s+/g, ' ').trim();
          if (text.length > 90 && /(万円|円)/.test(text) && /(m²|㎡|平米|間取|徒歩|賃料|家賃)/.test(text)) break;
        }
        const text = (container.innerText || anchor.innerText || '').replace(/\s+/g, ' ').trim();
        out.push({ url: href, title: (anchor.innerText || '').trim(), text });
      }
      return out;
    });
  }

  async submitKeywordSearch(page, keyword) {
    if (!keyword) return;
    const inputCandidates = [
      page.locator('input[type="search"]').first(),
      page.locator('input[placeholder*="物件名"]').first(),
      page.locator('input[placeholder*="駅名"]').first(),
      page.locator('input[name*="keyword" i]').first(),
      page.locator('input[type="text"]').first()
    ];
    let filled = false;
    for (const input of inputCandidates) {
      try {
        if (await input.count() && await input.isVisible({ timeout: 1000 }).catch(() => false)) {
          await input.fill(keyword, { timeout: 3000 });
          filled = true;
          break;
        }
      } catch {
      }
    }
    if (!filled) return;

    const buttonCandidates = [
      page.getByRole('button', { name: /^検索$/ }).first(),
      page.locator('button:has-text("検索")').first(),
      page.locator('input[type="submit"]').first()
    ];
    for (const button of buttonCandidates) {
      try {
        if (await button.count() && await button.isVisible({ timeout: 1000 }).catch(() => false)) {
          await Promise.all([
            page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {}),
            button.click({ timeout: 5000 })
          ]);
          await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
          return;
        }
      } catch {
      }
    }
  }

  async gotoSearch(page, criteria) {
    const url = buildHomesSearchUrl(criteria);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    if (!criteria.searchUrl) {
      await this.submitKeywordSearch(page, criteria.keyword || criteria.area || '');
    }
    return page.url();
  }

  async openUrl(url) {
    if (!/^https?:\/\//.test(String(url || ''))) throw new Error('http/https URL のみ指定できます');
    const page = await this.ensurePage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    return { url: page.url(), title: await page.title() };
  }

  async inspectPage() {
    const page = await this.ensurePage();
    return page.evaluate(() => {
      const labelFor = (el) => {
        if (el.id) {
          const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (label) return label.innerText.trim();
        }
        return el.closest('label')?.innerText?.trim() || '';
      };
      return {
        title: document.title,
        url: location.href,
        text: (document.body?.innerText || '').slice(0, 4000),
        inputs: [...document.querySelectorAll('input,select,textarea')].slice(0, 80).map((el, index) => ({
          index,
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute('type') || '',
          name: el.getAttribute('name') || '',
          id: el.id || '',
          placeholder: el.getAttribute('placeholder') || '',
          value: el.value || '',
          label: labelFor(el).slice(0, 120)
        })),
        buttons: [...document.querySelectorAll('button,input[type="submit"],input[type="button"]')].slice(0, 50).map((el, index) => ({
          index,
          text: (el.innerText || el.value || '').trim().slice(0, 120),
          type: el.getAttribute('type') || '',
          id: el.id || ''
        })),
        roomLinks: document.querySelectorAll('a[href*="/chintai/room/"]').length,
        sampleLinks: [...document.querySelectorAll('a')].slice(0, 120).map((a) => ({
          href: a.href,
          text: (a.innerText || '').trim().slice(0, 120)
        })).filter((item) => item.href.includes('chintai') || item.text).slice(0, 40)
      };
    });
  }

  async clickNext(page) {
    const candidates = [
      page.getByRole('link', { name: /次へ|次のページ/ }).first(),
      page.locator('a[rel="next"]').first(),
      page.locator('a:has-text("次へ")').first()
    ];
    for (const locator of candidates) {
      try {
        if (await locator.count() && await locator.isVisible({ timeout: 1000 }).catch(() => false)) {
          await Promise.all([
            page.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {}),
            locator.click({ timeout: 5000 })
          ]);
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          return true;
        }
      } catch {
      }
    }
    return false;
  }

  async search(criteria = {}, onProgress = async () => {}) {
    const site = criteria.site || 'homes';
    if (site !== 'homes') throw new Error(`未対応サイトです: ${site}`);
    const maxPages = Math.max(1, Math.min(Number(criteria.maxPages) || 1, 3));
    const maxResults = Math.max(1, Math.min(Number(criteria.maxResults) || 30, 100));
    const rateLimitMs = Math.max(1200, Number(criteria.rateLimitMs) || 1800);
    const page = await this.ensurePage();

    await onProgress({ progress: 5, message: '検索ページを開いています' });
    const effectiveUrl = await this.gotoSearch(page, criteria);
    const checkpoint = await this.detectHumanCheckpoint(page);
    if (checkpoint) {
      const error = new Error(checkpoint);
      error.code = 'human_required';
      error.url = page.url();
      throw error;
    }

    const all = [];
    const seen = new Set();
    for (let pageNo = 1; pageNo <= maxPages; pageNo += 1) {
      await onProgress({ progress: 10 + Math.round(((pageNo - 1) / maxPages) * 75), message: `${pageNo}ページ目を抽出しています` });
      const blocks = await this.collectBlocks(page);
      const parsed = extractListingsFromBlocks(blocks, { site });
      for (const item of parsed) {
        const key = item.url || item.id;
        if (!seen.has(key)) {
          seen.add(key);
          all.push(item);
        }
      }
      if (all.length >= maxResults) break;
      if (pageNo < maxPages) {
        const moved = await this.clickNext(page);
        if (!moved) break;
        await sleep(rateLimitMs);
        const human = await this.detectHumanCheckpoint(page);
        if (human) {
          const error = new Error(human);
          error.code = 'human_required';
          error.url = page.url();
          throw error;
        }
      }
    }

    await onProgress({ progress: 90, message: '抽出結果を整理しています' });
    return {
      site,
      effectiveUrl,
      listings: all.slice(0, maxResults),
      extractedCount: all.length,
      pagesRead: maxPages
    };
  }
}
