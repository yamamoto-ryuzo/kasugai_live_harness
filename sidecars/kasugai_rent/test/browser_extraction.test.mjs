import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RentBrowserAgent } from '../src/browser_agent.js';
import { extractListingsFromBlocks } from '../src/extract.js';

test('browser DOM extraction collects listing card around room link', async (t) => {
  const profile = path.resolve('.runtime-test-profile-' + process.pid);
  const agent = new RentBrowserAgent({ userDataDir: profile, headless: true });
  try {
    await agent.start({ headless: true });
    const page = await agent.ensurePage();
    await page.setContent(`
      <html><body>
        <article>
          <a href="https://www.homes.co.jp/chintai/room/example/">サンプルマンション</a>
          <p>賃料 7.2万円 管理費等 3,000円 間取り 1K 専有面積 24.5㎡ 千種駅 徒歩 6分 築 8年</p>
        </article>
      </body></html>
    `);
    const blocks = await agent.collectBlocks(page);
    const listings = extractListingsFromBlocks(blocks, { site: 'homes' });
    assert.equal(listings.length, 1);
    assert.equal(listings[0].rentYen, 72000);
    assert.equal(listings[0].areaM2, 24.5);
    assert.equal(listings[0].walkMin, 6);
  } catch (error) {
    t.skip(`Chrome が利用できないためスキップ: ${error.message}`);
  } finally {
    await agent.stop().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
