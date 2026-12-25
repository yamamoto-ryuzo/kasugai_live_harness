import { createHash } from 'node:crypto';

const LAYOUT_RE = /(?:ワンルーム|[1-9]R|[1-9]K|[1-9]DK|[1-9]LDK|1R|1K)/;

export function normalizeWhitespace(value) {
  return String(value || '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseManYen(amountText) {
  const value = Number.parseFloat(amountText.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 10000);
}

function parseYen(amountText) {
  const value = Number.parseInt(amountText.replace(/,/g, ''), 10);
  return Number.isFinite(value) ? value : null;
}

export function parseFirstMoneyYen(text) {
  const man = String(text).match(/([0-9]+(?:\.[0-9]+)?)\s*万円/);
  if (man) return parseManYen(man[1]);
  const yen = String(text).match(/([0-9,]+)\s*円/);
  if (yen) return parseYen(yen[1]);
  return null;
}

function parseLabeledMoneyYen(text, labels) {
  for (const label of labels) {
    const escaped = label;
    const man = String(text).match(new RegExp(`${escaped}[^0-9]{0,12}([0-9]+(?:\\.[0-9]+)?)\\s*万円`));
    if (man) return parseManYen(man[1]);
    const yen = String(text).match(new RegExp(`${escaped}[^0-9]{0,12}([0-9,]+)\\s*円`));
    if (yen) return parseYen(yen[1]);
    if (new RegExp(`${escaped}[^0-9]{0,12}(?:なし|無し|0)`).test(String(text))) return 0;
  }
  return null;
}

function firstMatch(text, re) {
  const match = String(text).match(re);
  return match ? match[1] || match[0] : null;
}

export function stableId(parts) {
  return createHash('sha256').update(parts.join('\u0000')).digest('hex').slice(0, 20);
}

export function parseListingText(text, options = {}) {
  const cleaned = normalizeWhitespace(text);
  if (!cleaned || !/(?:万円|円)/.test(cleaned)) return null;

  const rentYen = parseLabeledMoneyYen(cleaned, ['賃料', '家賃']) || parseFirstMoneyYen(cleaned);
  if (!rentYen) return null;

  const layout = firstMatch(cleaned, LAYOUT_RE);
  const areaText = firstMatch(cleaned, /([0-9]+(?:\.[0-9]+)?)\s*(?:m²|㎡|平米)/);
  const walkText = firstMatch(cleaned, /徒歩\s*([0-9]+)\s*分/);
  const ageText = firstMatch(cleaned, /築\s*([0-9]+)\s*年/);
  const floorText = firstMatch(cleaned, /([0-9]+)\s*階(?:\/|建|部分)?/);
  const url = options.url || '';
  const title = normalizeWhitespace(options.title || '');

  let name = title;
  if (!name) {
    const beforeRent = cleaned.split(/(?:賃料|家賃|[0-9]+(?:\.[0-9]+)?\s*万円)/)[0];
    name = normalizeWhitespace(beforeRent).split(' ').slice(-4).join(' ');
  }
  if (!name) name = url ? '物件（名称未抽出）' : '物件';

  const adminFeeYen = parseLabeledMoneyYen(cleaned, ['管理費等', '管理費', '共益費']);
  const depositYen = parseLabeledMoneyYen(cleaned, ['敷金']);
  const keyMoneyYen = parseLabeledMoneyYen(cleaned, ['礼金']);
  const address = firstMatch(cleaned, /(?:所在地|住所)[:：]?\s*((?:都|道|府|県|市|区|町|村|丁目|番地|[0-9０-９\-ー丁目番号\-])[\wぁ-んァ-ヶ一-龠０-９0-9\-ー丁目番号]*)/);
  const access = firstMatch(cleaned, /((?:JR|東京メトロ|都営|京急|京王|小田急|東急|西武|東武|相鉄|名鉄|近鉄|阪急|阪神|地下鉄)?[^\s]{0,30}駅\s*徒歩\s*[0-9]+\s*分)/);

  return {
    id: stableId([options.site || 'unknown', url, cleaned.slice(0, 220)]),
    site: options.site || 'homes',
    url,
    name,
    rentYen,
    adminFeeYen,
    depositYen,
    keyMoneyYen,
    layout,
    areaM2: areaText ? Number.parseFloat(areaText) : null,
    walkMin: walkText ? Number.parseInt(walkText, 10) : null,
    ageYears: ageText ? Number.parseInt(ageText, 10) : null,
    floor: floorText ? Number.parseInt(floorText, 10) : null,
    address,
    access,
    rawText: cleaned.slice(0, 1600)
  };
}

export function extractListingsFromBlocks(blocks, options = {}) {
  const seen = new Set();
  const listings = [];
  for (const block of blocks || []) {
    const parsed = parseListingText(block.text, {
      site: options.site || 'homes',
      url: block.url || '',
      title: block.title || ''
    });
    if (!parsed) continue;
    const key = parsed.url || `${parsed.name}:${parsed.rentYen}:${parsed.layout}:${parsed.areaM2}`;
    if (seen.has(key)) continue;
    seen.add(key);
    listings.push(parsed);
  }
  return listings;
}
