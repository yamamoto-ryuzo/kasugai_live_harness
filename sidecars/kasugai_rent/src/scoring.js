function toNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return String(value).split(',').map((v) => v.trim()).filter(Boolean);
}

export function scoreListings(listings, criteria = {}) {
  const maxRent = toNumber(criteria.maxRent);
  const minArea = toNumber(criteria.minArea);
  const maxWalkMin = toNumber(criteria.maxWalkMin);
  const layouts = toArray(criteria.layouts || criteria.layout);
  const keywords = toArray(criteria.keywords || criteria.keyword);

  return (listings || []).map((listing) => {
    const excluded = [];
    const reasons = [];

    if (maxRent && listing.rentYen && listing.rentYen > maxRent) {
      excluded.push(`家賃 ${listing.rentYen.toLocaleString()}円 が上限 ${maxRent.toLocaleString()}円 を超過`);
    }
    if (minArea && listing.areaM2 && listing.areaM2 < minArea) {
      excluded.push(`面積 ${listing.areaM2}m² が下限 ${minArea}m² 未満`);
    }
    if (maxWalkMin && listing.walkMin && listing.walkMin > maxWalkMin) {
      excluded.push(`徒歩 ${listing.walkMin}分 が上限 ${maxWalkMin}分 を超過`);
    }
    if (layouts.length && listing.layout && !layouts.includes(listing.layout)) {
      excluded.push(`間取り ${listing.layout} が希望 ${layouts.join('/')} ではない`);
    }

    if (excluded.length) {
      return { ...listing, score: 0, excluded: true, reasons: excluded };
    }

    let score = 500;
    if (maxRent && listing.rentYen) {
      const rentScore = Math.max(0, 1 - listing.rentYen / maxRent);
      score += Math.round(rentScore * 220);
      reasons.push(`上限内で家賃が安い (+${Math.round(rentScore * 220)})`);
    }
    if (listing.areaM2) {
      const areaScore = Math.min(160, Math.max(0, Math.round((listing.areaM2 - (minArea || 18)) * 8)));
      score += areaScore;
      if (areaScore) reasons.push(`面積 ${listing.areaM2}m² (+${areaScore})`);
    }
    if (listing.walkMin !== null && listing.walkMin !== undefined) {
      const walkScore = Math.max(0, 120 - listing.walkMin * 10);
      score += walkScore;
      reasons.push(`駅徒歩 ${listing.walkMin}分 (+${walkScore})`);
    }
    if (layouts.length && listing.layout && layouts.includes(listing.layout)) {
      score += 110;
      reasons.push(`希望間取り ${listing.layout} に一致 (+110)`);
    }
    const raw = `${listing.name || ''} ${listing.rawText || ''}`;
    for (const keyword of keywords) {
      if (keyword && raw.includes(keyword)) {
        score += 35;
        reasons.push(`キーワード「${keyword}」を含む (+35)`);
      }
    }
    if (listing.ageYears !== null && listing.ageYears !== undefined) {
      const ageScore = Math.max(0, 70 - listing.ageYears * 2);
      score += ageScore;
      if (ageScore) reasons.push(`築 ${listing.ageYears}年 (+${ageScore})`);
    }

    return { ...listing, score, excluded: false, reasons };
  }).sort((a, b) => {
    if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
    return (a.rentYen || Number.MAX_SAFE_INTEGER) - (b.rentYen || Number.MAX_SAFE_INTEGER);
  });
}
