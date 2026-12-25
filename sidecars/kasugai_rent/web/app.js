const statusEl = document.querySelector('#browserStatus');
const jobEl = document.querySelector('#jobStatus');
const tbody = document.querySelector('#results tbody');
const bestEl = document.querySelector('#best');
let pollTimer = null;

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...options
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!response.ok) throw new Error(typeof data === 'object' ? (data.detail || data.error) : text);
  return data;
}

function yen(value) {
  return value ? `${Number(value).toLocaleString()}円` : '-';
}

async function refreshBrowserStatus() {
  try {
    const status = await api('/api/v1/browser/status');
    statusEl.textContent = JSON.stringify(status, null, 2);
  } catch (error) {
    statusEl.textContent = `Error: ${error.message}`;
  }
}

function renderResults(job) {
  tbody.textContent = '';
  bestEl.textContent = '';
  const listings = job?.result?.listings || [];
  const best = job?.result?.best;
  if (best) {
    const card = document.createElement('div');
    card.className = 'best-card';
    card.innerHTML = `<span class="badge">最上位候補</span> <strong></strong> / ${yen(best.rentYen)} / ${best.layout || '-'} / ${best.areaM2 || '-'}m²<br><a target="_blank" rel="noreferrer">物件ページを開く</a>`;
    card.querySelector('strong').textContent = best.name;
    card.querySelector('a').href = best.url;
    bestEl.appendChild(card);
  }
  listings.forEach((item, index) => {
    const tr = document.createElement('tr');
    const cells = [
      index + 1,
      item.excluded ? '除外' : item.score,
      item.url ? `<a href="${item.url}" target="_blank" rel="noreferrer"></a>` : '',
      yen(item.rentYen),
      item.layout || '-',
      item.areaM2 ? `${item.areaM2}m²` : '-',
      item.walkMin ? `${item.walkMin}分` : '-',
      (item.reasons || []).join('<br>')
    ];
    for (const [i, html] of cells.entries()) {
      const td = document.createElement('td');
      if (i === 2 && item.url) {
        const a = document.createElement('a');
        a.href = item.url;
        a.target = '_blank';
        a.rel = 'noreferrer';
        a.textContent = item.name || '物件';
        td.appendChild(a);
      } else if (i === 7) {
        td.textContent = (item.reasons || []).join(' / ');
      } else {
        td.textContent = String(html ?? '');
      }
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
}

async function pollJob(jobId) {
  clearTimeout(pollTimer);
  try {
    const job = await api(`/api/v1/jobs/${jobId}`);
    jobEl.textContent = JSON.stringify({
      id: job.id,
      status: job.status,
      progress: job.progress,
      message: job.message,
      error: job.error
    }, null, 2);
    renderResults(job);
    if (!['completed', 'failed', 'needs_user'].includes(job.status)) {
      pollTimer = setTimeout(() => pollJob(jobId), 1500);
    }
  } catch (error) {
    jobEl.textContent = `Error: ${error.message}`;
  }
}

document.querySelector('#startBrowser').addEventListener('click', async () => {
  statusEl.textContent = '起動中...';
  await api('/api/v1/browser/start', { method: 'POST', body: '{}' }).catch((error) => ({ error: error.message }));
  await refreshBrowserStatus();
});

document.querySelector('#stopBrowser').addEventListener('click', async () => {
  statusEl.textContent = '終了中...';
  await api('/api/v1/browser/stop', { method: 'POST', body: '{}' }).catch((error) => ({ error: error.message }));
  await refreshBrowserStatus();
});

document.querySelector('#refreshStatus').addEventListener('click', refreshBrowserStatus);

document.querySelector('#searchForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const body = { site: 'homes' };
  for (const key of ['searchUrl', 'keyword', 'layouts']) {
    const value = String(form.get(key) || '').trim();
    if (value) body[key] = value;
  }
  for (const key of ['maxRent', 'minArea', 'maxWalkMin', 'maxResults', 'maxPages']) {
    const value = Number(form.get(key));
    if (Number.isFinite(value) && value > 0) body[key] = value;
  }
  jobEl.textContent = 'ジョブを開始しています...';
  try {
    const started = await api('/api/v1/search/run', { method: 'POST', body: JSON.stringify(body) });
    await pollJob(started.jobId);
  } catch (error) {
    jobEl.textContent = `Error: ${error.message}`;
  }
});

refreshBrowserStatus();
