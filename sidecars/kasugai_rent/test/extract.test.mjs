import test from 'node:test';
import assert from 'node:assert/strict';
import { extractListingsFromBlocks, parseListingText } from '../src/extract.js';

test('parseListingText extracts Japanese rental fields', () => {
  const item = parseListingText('サンプルマンション 賃料 8.5万円 管理費等 5,000円 敷金 1ヶ月 礼金なし 間取り 1LDK 専有面積 32.5㎡ 池下駅 徒歩 7分 築 12年 3階', {
    site: 'homes',
    url: 'https://www.homes.co.jp/chintai/room/example/'
  });
  assert.equal(item.rentYen, 85000);
  assert.equal(item.adminFeeYen, 5000);
  assert.equal(item.keyMoneyYen, 0);
  assert.equal(item.layout, '1LDK');
  assert.equal(item.areaM2, 32.5);
  assert.equal(item.walkMin, 7);
  assert.equal(item.ageYears, 12);
});

test('extractListingsFromBlocks deduplicates by URL', () => {
  const text = 'テストハイツ 賃料 6万円 間取り 1K 25㎡ 徒歩 5分';
  const blocks = [
    { url: 'https://example.test/room/1', text, title: 'テストハイツ' },
    { url: 'https://example.test/room/1', text, title: 'テストハイツ' }
  ];
  const listings = extractListingsFromBlocks(blocks, { site: 'homes' });
  assert.equal(listings.length, 1);
  assert.equal(listings[0].name, 'テストハイツ');
});
