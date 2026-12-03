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
    <path d="${line}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"></path>
  </svg>`;
}

function priceChartSvg(series, opts = {}) {
  const w = opts.w || 640;
  const h = opts.h || 280;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 22;
  if (!series || !Array.isArray(series.d) || series.d.length < 2) {
    return '<div class="empty">차트 데이터가 없습니다.</div>';
  }
  const n = series.d.length;
  const start = Math.max(0, n - (opts.weeks || 520));
  const dates = series.d.slice(start);
  const closes = series.c.slice(start);
  const lows = (series.lo || []).slice(start);
  const highs = (series.hi || []).slice(start);
  const ma50 = (series.ma50 || []).slice(start);
  const ma200 = (series.ma200 || []).slice(start);
  const all = [...closes, ...lows, ...highs, ...ma50, ...ma200].filter((v) => typeof v === 'number');
  if (!all.length) return '<div class="empty">차트 데이터가 없습니다.</div>';
  const min = Math.min(...all);
  const max = Math.max(...all);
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
  const grid = [];
  for (let i = 0; i <= 3; i++) {
    const gy = padT + (i / 3) * (h - padT - padB);
    const val = max - (i / 3) * span;
    grid.push(`<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" class="chart-grid"></line>`);
    grid.push(`<text x="${padL + 2}" y="${(gy - 3).toFixed(1)}" class="chart-label">${val >= 1000 ? Math.round(val).toLocaleString('ko-KR') : val.toFixed(1)}</text>`);
  }
  const ticks = [0, Math.floor(dates.length / 2), dates.length - 1].map((i) =>
    `<text x="${x(i).toFixed(1)}" y="${h - 6}" text-anchor="${i === 0 ? 'start' : i === dates.length - 1 ? 'end' : 'middle'}" class="chart-label">${dates[i]}</text>`
  ).join('');
  return `<svg class="price-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="주봉 종가 차트">
    ${grid.join('')}
    ${levelLineOverlay(opts.levels, min, max, w, h, padT, padB, padL, padR)}
    <path d="${area}" fill="var(--orange)" opacity=".08"></path>
    <path d="${path(highs)}" fill="none" stroke="var(--ink3)" stroke-width="1" opacity=".35"></path>
    <path d="${path(lows)}" fill="none" stroke="var(--ink3)" stroke-width="1" opacity=".35"></path>
    <path d="${path(ma200)}" fill="none" stroke="var(--pos)" stroke-width="1.4" opacity=".8"></path>
    <path d="${path(ma50)}" fill="none" stroke="var(--orange)" stroke-width="1.4" opacity=".75"></path>
    <path d="${path(closes)}" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"></path>
    ${ticks}
  </svg>
  <div class="chart-legend">
    <span><i class="lg-close"></i>종가</span>
    <span><i class="lg-ma50"></i>MA50</span>
    <span><i class="lg-ma200"></i>MA200</span>
    <span><i class="lg-hl"></i>주중 고저</span>
    ${opts.levels ? '<span><i class="lg-support"></i>지지</span><span><i class="lg-resist"></i>저항</span><span><i class="lg-ref"></i>참고선</span>' : ''}
  </div>`;
}

/* 지지·저항 수평선 — 차트 위에 얇게 겹친다. 가격 라벨은 ladder 가 맡는다. */
function levelLineOverlay(levels, min, max, w, h, padT, padB, padL, padR) {
  if (!levels) return '';
  const span = max - min || 1;
  const x1 = padL;
  const x2 = w - padR;
  const y = (v) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const rows = [];
  const near = [
    ...(levels.supports || []).slice(0, 3).map((l) => ({ ...l, kind: 'support' })),
    ...(levels.resistances || []).slice(0, 3).map((l) => ({ ...l, kind: 'resistance' })),
  ];
  const refs = (levels.references || []).filter((r) => ['52w_high', '52w_low', 'ma200'].includes(r.kind));
  for (const l of [...near, ...refs]) {
    const p = Number(l.price);
    if (!(p >= min && p <= max)) continue;
    const yy = y(p).toFixed(1);
    const isRef = l.kind === '52w_high' || l.kind === '52w_low' || l.kind === 'ma50' || l.kind === 'ma200';
    const stroke = l.kind === 'support' ? 'var(--pos)' : l.kind === 'resistance' ? 'var(--neg)' : 'var(--ink3)';
    rows.push(`<line x1="${x1}" y1="${yy}" x2="${x2}" y2="${yy}" stroke="${stroke}" stroke-width="1" ${isRef ? 'stroke-dasharray="4 4"' : ''} opacity="${isRef ? '.55' : '.7'}"></line>`);
  }
  return rows.join('');
}

function levelSparkSvg(e, levels) {
  const vals = (e.spark || []).filter((v) => typeof v === 'number');
  const dates = e.spark_dates || [];
  if (vals.length < 2) return '<div class="empty">최근 가격 데이터가 없습니다.</div>';
  const w = 640;
  const h = 190;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 20;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i) => padL + (i / (vals.length - 1)) * (w - padL - padR);
  const y = (v) => padT + (1 - (v - min) / span) * (h - padT - padB);
  const line = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(vals.length - 1).toFixed(1)},${(h - padB).toFixed(1)} L${x(0).toFixed(1)},${(h - padB).toFixed(1)} Z`;
  const ticks = [0, vals.length - 1].map((i) =>
    `<text x="${x(i).toFixed(1)}" y="${h - 5}" text-anchor="${i === 0 ? 'start' : 'end'}" class="chart-label">${dates[i] || ''}</text>`
  ).join('');
  return `<svg class="price-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="최근 120일 가격과 지지·저항">
    <path d="${area}" fill="var(--gold-bright)" opacity=".10"></path>
    ${levelLineOverlay(levels, min, max, w, h, padT, padB, padL, padR)}
    <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"></path>
    ${ticks}
  </svg>
  <div class="chart-legend">
    <span><i class="lg-close"></i>가격</span>
    <span><i class="lg-support"></i>지지</span>
    <span><i class="lg-resist"></i>저항</span>
    <span><i class="lg-ref"></i>52주·MA200</span>
  </div>`;
}
