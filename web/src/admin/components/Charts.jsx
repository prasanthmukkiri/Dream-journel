import React, { useState } from 'react';

// ── Dependency-free SVG charts for the admin panel ──────────────────────────

const nfmt = (n) => {
  const a = Math.abs(n);
  if (a >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n * 10) / 10);
};

// Multi-series line chart with hover crosshair + tooltip and last-value pills.
// series: [{ name, color, values: [{x, y}] }]  (all series share x labels)
export function MultiLine({ series = [], height = 220, valueFmt = nfmt }) {
  const [hover, setHover] = useState(null);
  const w = 640, h = height, padL = 34, padR = 52, padY = 16;
  const all = series.flatMap((s) => s.values.map((v) => v.y));
  if (!series.length || !all.length) return <div className="adm-chart-empty" style={{ height }}>No data yet.</div>;
  const n = series[0].values.length;
  const max = Math.max(1, ...all), min = 0;
  const span = max - min || 1;
  const px = (i) => padL + (i * (w - padL - padR)) / Math.max(1, n - 1);
  const py = (v) => h - padY - ((v - min) / span) * (h - padY * 2);
  const path = (vals) => vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${py(v.y).toFixed(1)}`).join(' ');

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * w;
    const i = Math.round(((rx - padL) / (w - padL - padR)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div className="adm-chartbox">
      <div className="adm-legend">
        {series.map((s) => <span key={s.name} className="adm-legend-item"><i style={{ background: s.color }} />{s.name}</span>)}
      </div>
      <div style={{ position: 'relative' }}>
        <svg className="adm-chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={padL} x2={w - padR} y1={h * f} y2={h * f} stroke="rgba(255,255,255,0.06)" />)}
          {[max, max / 2].map((v, i) => <text key={i} x={4} y={py(v) + 4} fill="#626a86" fontSize="10">{valueFmt(v)}</text>)}
          {series.map((s) => {
            const gid = `g${s.color.replace('#', '')}${height}`;
            return (
              <g key={s.name}>
                <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={s.color} stopOpacity="0.25" /><stop offset="100%" stopColor={s.color} stopOpacity="0" /></linearGradient></defs>
                <path d={`${path(s.values)} L${px(n - 1)},${h - padY} L${px(0)},${h - padY} Z`} fill={`url(#${gid})`} />
                <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                {/* last-value pill */}
                <g>
                  <rect x={w - padR + 4} y={py(s.values[n - 1].y) - 9} rx="7" width={padR - 8} height="18" fill={s.color} opacity="0.9" />
                  <text x={w - padR / 2} y={py(s.values[n - 1].y) + 4} fill="#0a0b14" fontSize="10.5" fontWeight="800" textAnchor="middle">{valueFmt(s.values[n - 1].y)}</text>
                </g>
              </g>
            );
          })}
          {hover != null ? (
            <g>
              <line x1={px(hover)} x2={px(hover)} y1={padY} y2={h - padY} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />
              {series.map((s) => <circle key={s.name} cx={px(hover)} cy={py(s.values[hover].y)} r="4" fill={s.color} stroke="#0a0b14" strokeWidth="1.5" />)}
            </g>
          ) : null}
        </svg>
        {hover != null ? (
          <div className="adm-tip" style={{ left: `${(px(hover) / w) * 100}%` }}>
            <div className="adm-tip-x">{series[0].values[hover].x}</div>
            {series.map((s) => <div key={s.name} className="adm-tip-row"><i style={{ background: s.color }} />{s.name}: <b>{valueFmt(s.values[hover].y)}</b></div>)}
          </div>
        ) : null}
      </div>
      <div className="adm-xaxis">
        <span>{series[0].values[0].x}</span><span>{series[0].values[Math.floor(n / 2)].x}</span><span>{series[0].values[n - 1].x}</span>
      </div>
    </div>
  );
}

// Vertical bar chart (revenue-style) with hover tooltip.
export function VBars({ data = [], color = '#34d399', height = 220, valueFmt = nfmt }) {
  const [hover, setHover] = useState(null);
  const w = 640, h = height, padL = 38, padY = 16;
  if (!data.length) return <div className="adm-chart-empty" style={{ height }}>No data yet.</div>;
  const max = Math.max(1, ...data.map((d) => d.y));
  const bw = (w - padL - 8) / data.length;
  return (
    <div className="adm-chartbox">
      <div style={{ position: 'relative' }}>
        <svg className="adm-chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" onMouseLeave={() => setHover(null)}>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={padL} x2={w - 4} y1={h * f} y2={h * f} stroke="rgba(255,255,255,0.06)" />)}
          {[max, max / 2].map((v, i) => <text key={i} x={4} y={h - padY - (v / max) * (h - padY * 2) + 4} fill="#626a86" fontSize="10">{valueFmt(v)}</text>)}
          {data.map((d, i) => {
            const bh = (d.y / max) * (h - padY * 2);
            return <rect key={i} x={padL + i * bw + 1.5} y={h - padY - bh} width={Math.max(2, bw - 3)} height={Math.max(1, bh)} rx="2"
              fill={hover === i ? '#6ee7b7' : color} opacity={d.y === 0 ? 0.18 : 0.92}
              onMouseEnter={() => setHover(i)} />;
          })}
        </svg>
        {hover != null ? (
          <div className="adm-tip" style={{ left: `${((padL + hover * bw) / w) * 100}%` }}>
            <div className="adm-tip-x">{data[hover].x}</div>
            <div className="adm-tip-row"><b>{valueFmt(data[hover].y)}</b></div>
          </div>
        ) : null}
      </div>
      <div className="adm-xaxis"><span>{data[0].x}</span><span>{data[Math.floor(data.length / 2)].x}</span><span>{data[data.length - 1].x}</span></div>
    </div>
  );
}

const DONUT_COLORS = ['#8b5cf6', '#ec4899', '#f59e0b', '#3b82f6', '#22d3ee', '#6b7280'];

// Donut with center total + side legend.
export function Donut({ items = [], size = 168 }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return <div className="adm-chart-empty" style={{ height: size }}>No data yet.</div>;
  const r = 58, cx = 80, cy = 80, C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="adm-donut-wrap">
      <svg width={size} height={size} viewBox="0 0 160 160">
        {items.map((it, i) => {
          const frac = it.value / total;
          const dash = `${(frac * C).toFixed(2)} ${(C - frac * C).toFixed(2)}`;
          const off = -acc * C; acc += frac;
          return <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
            strokeWidth="22" strokeDasharray={dash} strokeDashoffset={off} transform="rotate(-90 80 80)" />;
        })}
        <text x="80" y="76" textAnchor="middle" fill="#e8e9f3" fontSize="20" fontWeight="900">{total.toLocaleString()}</text>
        <text x="80" y="94" textAnchor="middle" fill="#626a86" fontSize="10">dreams</text>
      </svg>
      <div className="adm-donut-legend">
        {items.map((it, i) => (
          <div key={i} className="adm-donut-row">
            <i style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
            <span className="adm-donut-name">{it.label}</span>
            <b>{Math.round((it.value / total) * 100)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

// Tiny sparkline for KPI tiles.
export function Spark({ values = [], color = '#34d399', width = 90, height = 28 }) {
  if (!values.length) return null;
  const max = Math.max(1, ...values), min = Math.min(0, ...values);
  const span = max - min || 1;
  const px = (i) => (i * width) / Math.max(1, values.length - 1);
  const py = (v) => height - 2 - ((v - min) / span) * (height - 4);
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
  return (
    <svg width={width} height={height} className="adm-spark">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ── Back-compat wrappers (Analytics / Payments pages) ───────────────────────
export function LineChart({ data = [], color = '#a78bfa', height = 200 }) {
  return <MultiLine series={data.length ? [{ name: '', color, values: data }] : []} height={height} />;
}
export function Bars(props) { return <HBars {...props} suffix="n" />; }

// Horizontal progress bars (top countries style).
export function HBars({ items = [], color = '#8b5cf6', suffix = '%' }) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="adm-bars">
      {items.map((it, i) => (
        <div className="adm-bar-row" key={i}>
          <span className="adm-bar-label" style={{ width: 92 }}>{it.label}</span>
          <div className="adm-bar-track"><div className="adm-bar-fill" style={{ width: `${(it.value / max) * 100}%`, background: color }} /></div>
          <span className="adm-bar-val">{suffix === '%' ? `${Math.round((it.value / total) * 100)}%` : it.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
