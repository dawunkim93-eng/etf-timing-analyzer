/* 손으로 그린 SVG 차트 — 외부 라이브러리 없음. */
'use strict';

function sparklineSvg(values, opts = {}) {
  const w = opts.w || 120;
  const h = opts.h || 34;
  const stroke = opts.stroke || 'currentColor';
  const fill = opts.fill !== false;
  const vals = (values || []).filter((v) => typeof v === 'number');
  if (vals.length < 2) return '';
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i) => (i / (vals.length - 1)) * w;
  const y = (v) => h - ((v - min) / span) * (h - 4) - 2;
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${w},${h} L0,${h} Z`;
  return `<svg class="spark-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    ${fill ? `<path d="${area}" fill="currentColor" opacity=".10"></path>` : ''}
    <path d="${line}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
  </svg>`;
}

function chartWidth() {
  if (typeof window === 'undefined') return 640;
  return window.innerWidth <= 640 ? Math.max(260, window.innerWidth - 64) : 720;
}

function chartHeight() {
  if (typeof window === 'undefined') return 280;
  return window.innerWidth <= 640 ? 240 : 300;
}

function chartPrice(v) {
  if (typeof v !== 'number') return '—';
  if (Math.abs(v) >= 100) return Math.round(v).toLocaleString('ko-KR');
  return v.toFixed(1);
}

function chartDate(d) {
  return d ? String(d).slice(0, 7) : '';
}

function chartAreaGradient(id) {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="var(--chart-close)" stop-opacity=".18"></stop>
    <stop offset="100%" stop-color="var(--chart-close)" stop-opacity="0"></stop>
  </linearGradient></defs>`;
}

/* 가까운 지지 2 + 저항 2를 수평선과 라벨로 표시한다. */
function levelLineOverlay(levels, min, max, w, h, padT, padB, padL, padR) {
  if (!levels) return { svg: '', has: false };
  const span = max - min || 1;
  const x1 = padL;
  const x2 = w - padR;
  const y = (v) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const picked = [
    ...(levels.supports || []).slice(0, 2).map((l) => ({ ...l, kind: 'support' })),
    ...(levels.resistances || []).slice(0, 2).map((l) => ({ ...l, kind: 'resistance' })),
  ];
  const rows = [];
  const labels = [];
  for (const l of picked) {
    const p = Number(l.price);
    if (!(p >= min && p <= max)) continue;
    const yy = y(p);
    const stroke = l.kind === 'support' ? 'var(--chart-support)' : 'var(--chart-resist)';
    rows.push(`<line x1="${x1}" y1="${yy.toFixed(1)}" x2="${x2}" y2="${yy.toFixed(1)}" stroke="${stroke}" stroke-width="1.25" opacity=".9" vector-effect="non-scaling-stroke"></line>`);
    labels.push({ y: yy, text: chartPrice(p), cls: l.kind });
  }
  labels.sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  for (const l of labels) {
    let ly = Math.min(h - padB - 4, Math.max(padT + 10, l.y - 4));
    if (ly - prev < 19) ly = Math.min(h - padB - 4, prev + 19);
    prev = ly;
    rows.push(`<text x="${padL + 4}" y="${ly.toFixed(1)}" class="chart-level-label ${l.cls}" fill="${l.cls === 'support' ? 'var(--chart-support)' : 'var(--chart-resist)'}" paint-order="stroke" stroke="var(--card)" stroke-width="3">${l.text}</text>`);
  }
  return { svg: rows.join(''), has: labels.length > 0 };
}

function priceChartSvg(series, opts = {}) {
  const w = opts.w || chartWidth();
  const h = opts.h || chartHeight();
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 32;
  if (!series || !Array.isArray(series.d) || series.d.length < 2) {
    return '<div class="empty">차트 데이터가 없습니다.</div>';
  }
  const n = series.d.length;
  const start = Math.max(0, n - (opts.weeks || 260));
  const dates = series.d.slice(start);
  const closes = series.c.slice(start);
  const lows = (series.lo || []).slice(start);
  const highs = (series.hi || []).slice(start);
  const ma50 = (series.ma50 || []).slice(start);
  const ma200 = (series.ma200 || []).slice(start);
  const all = [...closes, ...lows, ...highs, ...ma50, ...ma200].filter((v) => typeof v === 'number');
  if (!all.length) return '<div class="empty">차트 데이터가 없습니다.</div>';
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const margin = (rawMax - rawMin || 1) * 0.06;
  const min = rawMin - margin;
  const max = rawMax + margin;
  const span = max - min || 1;
  const x = (i) => padL + (i / (dates.length - 1)) * (w - padL - padR);
  const y = (v) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const path = (arr) => {
    let d = '';
    let open = false;
    arr.forEach((v, i) => {
      if (typeof v !== 'number') { open = false; return; }
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      open = true;
    });
    return d.trim();
  };
  const area = `${path(closes)} L${x(dates.length - 1).toFixed(1)},${(h - padB).toFixed(1)} L${x(0).toFixed(1)},${(h - padB).toFixed(1)} Z`;
  const highPts = highs.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const lowPts = lows.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).reverse();
  const band = highPts.length && lowPts.length
    ? `M${highPts.join(' L')} L${lowPts.join(' L')} Z`
    : '';
  const grid = [];
  for (let i = 0; i <= 3; i++) {
    const gy = padT + (i / 3) * (h - padT - padB);
    const val = max - (i / 3) * span;
    grid.push(`<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" class="chart-grid" vector-effect="non-scaling-stroke"></line>`);
    grid.push(`<text x="4" y="${(gy + 4).toFixed(1)}" class="chart-label">${chartPrice(val)}</text>`);
  }
  const tickIdx = w < 360
    ? [0, Math.floor((dates.length - 1) / 2), dates.length - 1]
    : [...new Set([0, Math.floor((dates.length - 1) / 3), Math.floor((dates.length - 1) * 2 / 3), dates.length - 1])];
  const ticks = tickIdx.map((i, k) =>
    `<text x="${x(i).toFixed(1)}" y="${h - 10}" text-anchor="${k === 0 ? 'start' : k === tickIdx.length - 1 ? 'end' : 'middle'}" class="chart-label">${chartDate(dates[i])}</text>`
  ).join('');
  const overlay = levelLineOverlay(opts.levels, min, max, w, h, padT, padB, padL, padR);
  const lastY = y(closes[closes.length - 1]);
  const lastX = x(closes.length - 1);
  const gid = `chart-area-${Math.random().toString(36).slice(2, 8)}`;
  return `<svg class="price-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="주봉 종가 차트" shape-rendering="geometricPrecision">
    ${chartAreaGradient(gid)}
    ${grid.join('')}
    ${band ? `<path d="${band}" fill="var(--chart-band)" stroke="none"></path>` : ''}
    ${overlay.svg}
    <path d="${area}" fill="url(#${gid})"></path>
    <path d="${path(ma200)}" fill="none" stroke="var(--chart-ma200)" stroke-width="1.8" opacity=".9" vector-effect="non-scaling-stroke"></path>
    <path d="${path(ma50)}" fill="none" stroke="var(--chart-ma50)" stroke-width="1.8" opacity=".95" vector-effect="non-scaling-stroke"></path>
    <path d="${path(closes)}" fill="none" stroke="var(--chart-close)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
    <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="3.4" fill="var(--chart-close)" stroke="var(--card)" stroke-width="1.5"></circle>
    <text x="${(w - padR - 2).toFixed(1)}" y="${(lastY - 7).toFixed(1)}" text-anchor="end" class="chart-last-label" fill="var(--chart-close)" paint-order="stroke" stroke="var(--card)" stroke-width="3">${chartPrice(closes[closes.length - 1])}</text>
    ${ticks}
  </svg>
  <div class="chart-legend">
    <span><i class="lg-close"></i>종가</span>
    <span><i class="lg-ma50"></i>MA50</span>
    <span><i class="lg-ma200"></i>MA200</span>
    <span><i class="lg-band"></i>고저</span>
    ${overlay.has ? '<span><i class="lg-support"></i>지지</span><span><i class="lg-resist"></i>저항</span>' : ''}
  </div>`;
}

function levelSparkSvg(e, levels) {
  const vals = (e.spark || []).filter((v) => typeof v === 'number');
  const dates = e.spark_dates || [];
  if (vals.length < 2) return '<div class="empty">최근 가격 데이터가 없습니다.</div>';
  const w = chartWidth();
  const h = typeof window !== 'undefined' && window.innerWidth <= 640 ? 220 : 260;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const margin = (rawMax - rawMin || 1) * 0.06;
  const min = rawMin - margin;
  const max = rawMax + margin;
  const span = max - min || 1;
  const x = (i) => padL + (i / (vals.length - 1)) * (w - padL - padR);
  const y = (v) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(vals.length - 1).toFixed(1)},${(h - padB).toFixed(1)} L${x(0).toFixed(1)},${(h - padB).toFixed(1)} Z`;
  const grid = [];
  for (let i = 0; i <= 3; i++) {
    const gy = padT + (i / 3) * (h - padT - padB);
    const val = max - (i / 3) * span;
    grid.push(`<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" class="chart-grid" vector-effect="non-scaling-stroke"></line>`);
    grid.push(`<text x="4" y="${(gy + 4).toFixed(1)}" class="chart-label">${chartPrice(val)}</text>`);
  }
  const tickIdx = [0, Math.floor((vals.length - 1) / 2), vals.length - 1];
  const ticks = tickIdx.map((i, k) =>
    `<text x="${x(i).toFixed(1)}" y="${h - 9}" text-anchor="${k === 0 ? 'start' : k === tickIdx.length - 1 ? 'end' : 'middle'}" class="chart-label">${chartDate(dates[i])}</text>`
  ).join('');
  const overlay = levelLineOverlay(levels, min, max, w, h, padT, padB, padL, padR);
  const lastY = y(vals[vals.length - 1]);
  const lastX = x(vals.length - 1);
  const gid = `chart-area-${Math.random().toString(36).slice(2, 8)}`;
  return `<svg class="price-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="최근 120일 가격과 지지·저항" shape-rendering="geometricPrecision">
    ${chartAreaGradient(gid)}
    ${grid.join('')}
    ${overlay.svg}
    <path d="${area}" fill="url(#${gid})"></path>
    <path d="${line}" fill="none" stroke="var(--chart-close)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
    <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="3.4" fill="var(--chart-close)" stroke="var(--card)" stroke-width="1.5"></circle>
    <text x="${(w - padR - 2).toFixed(1)}" y="${(lastY - 7).toFixed(1)}" text-anchor="end" class="chart-last-label" fill="var(--chart-close)" paint-order="stroke" stroke="var(--card)" stroke-width="3">${chartPrice(vals[vals.length - 1])}</text>
    ${ticks}
  </svg>
  <div class="chart-legend">
    <span><i class="lg-close"></i>가격</span>
    ${overlay.has ? '<span><i class="lg-support"></i>지지</span><span><i class="lg-resist"></i>저항</span>' : ''}
  </div>`;
}
