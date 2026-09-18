import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Moon, Mic } from 'lucide-react';
import { api } from '../lib/api';
import { readCache, writeCache } from '../utils/dataCache';
import SkeletonList from '../components/Skeleton.jsx';

/**
 * The Dream Report — the web half of DreamReportScreen.
 *
 * Settings has advertised "My Dream Report — sleep patterns & analytics" since
 * launch, and clicking it opened a "coming soon" dialog. This is that page.
 *
 * Built entirely from analysis the app already saves with every dream, so it
 * costs no new AI call. A journal should give something back: patterns you
 * cannot see from inside your own entries.
 *
 * Design rule, shared with the mobile screen: lead with the PATTERN, not the
 * count. A symbol seen once is a list item; one seen three times says something.
 */

const CACHE_KEY = 'dreamReport';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Labels arrive lowercased from the server; shown Capitalised because these read
// as words about the reader, not as data labels.
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Width is relative to the biggest value, not the total — a mood felt 4 times
 *  out of 13 should look dominant, because it is. */
function Bar({ label, count, max, tint }) {
  return (
    <div className="dr-bar">
      <span className="dr-bar-lbl">{label}</span>
      <span className="dr-bar-track">
        {/* A 6% floor keeps a count of 1 visible — but ZERO must render as an
            empty track, or a day with no dreams looks like a day with some. */}
        {count > 0 ? (
          <span className="dr-bar-fill" style={{ width: `${Math.max(6, (count / max) * 100)}%`, background: tint }} />
        ) : null}
      </span>
      <span className="dr-bar-num">{count}</span>
    </div>
  );
}

function Section({ title, hint, children }) {
  return (
    <section className="dr-section">
      <h2 className="dr-h2">{title}</h2>
      {hint ? <p className="dr-hint">{hint}</p> : null}
      {children}
    </section>
  );
}

export default function DreamReport() {
  const navigate = useNavigate();
  const [report, setReport] = useState(() => readCache(CACHE_KEY) || null);
  const [loading, setLoading] = useState(() => readCache(CACHE_KEY) === undefined);
  const [error, setError] = useState(false);

  // A failed refresh keeps the report that is already on screen rather than
  // replacing real numbers with an error.
  const load = useCallback((spin) => {
    if (spin) setLoading(true);
    setError(false);
    api.dreamReport()
      .then((d) => { setReport(d.report); writeCache(CACHE_KEY, d.report); })
      .catch(() => { if (readCache(CACHE_KEY) === undefined) setError(true); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(readCache(CACHE_KEY) === undefined); }, [load]);

  const head = (
    <div className="dr-head">
      <button className="ep-back" onClick={() => navigate('/settings')} aria-label="Back to settings">‹</button>
      <div>
        <h1 className="page-title">Your Dream Report</h1>
        <p className="feed-sub">What your dreams keep coming back to.</p>
      </div>
    </div>
  );

  if (loading && !report) return <div className="dream-report">{head}<SkeletonList count={3} label="Reading your dreams…" /></div>;
  if (error && !report) {
    return (
      <div className="dream-report">{head}
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load your report.</div>
          <button className="btn" onClick={() => load(true)}>Retry</button></div>
      </div>
    );
  }

  const r = report || {};
  const t = r.totals || {};

  if (r.empty) {
    return (
      <div className="dream-report">{head}
        <div className="state">
          <Moon size={44} strokeWidth={1.4} />
          <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Nothing to read yet</div>
          <div className="dim" style={{ fontSize: 13, maxWidth: 380, textAlign: 'center', lineHeight: 1.55 }}>
            Record a few dreams and this fills in — the symbols that keep returning, the moods you wake in, the nights you dream most.
          </div>
          <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => navigate('/create')}>
            <Mic size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Record a dream
          </button>
        </div>
      </div>
    );
  }

  const maxOf = (arr) => Math.max(1, ...(arr || []).map((x) => x.count));
  const weekday = DAYS.map((d, i) => ({ label: d, count: (r.byWeekday || []).find((w) => w.label === i)?.count || 0 }));

  return (
    <div className="dream-report">
      {head}

      <div className="dr-stats">
        <div className="dr-stat"><div className="dr-stat-val">{t.dreams}</div><div className="dr-stat-lbl">DREAMS</div></div>
        <div className="dr-stat-div" />
        <div className="dr-stat"><div className="dr-stat-val">{t.days_journalled}</div><div className="dr-stat-lbl">NIGHTS</div></div>
        <div className="dr-stat-div" />
        <div className="dr-stat">
          <div className={'dr-stat-val' + (r.streak > 0 ? ' streak' : '')}>{r.streak || 0}</div>
          <div className="dr-stat-lbl">STREAK</div>
        </div>
      </div>
      {t.first_dream ? <p className="dr-span">Journalling since {fmtDate(t.first_dream)}</p> : null}

      <Section
        title="Keeps coming back"
        hint={r.recurring && r.recurring.length
          ? 'Symbols that have appeared in more than one dream'
          : 'Nothing has repeated yet — this fills in as you record more.'}
      >
        {r.recurring && r.recurring.length ? (
          <div className="dr-chips">
            {r.recurring.map((x) => (
              <span className="dr-chip" key={x.label}>{x.label}<b>{x.count}</b></span>
            ))}
          </div>
        ) : null}
      </Section>

      {r.moods?.length ? (
        <Section title="How you wake" hint="The mood your dreams end on">
          {r.moods.map((m) => <Bar key={m.label} label={cap(m.label)} count={m.count} max={maxOf(r.moods)} tint="#a78bfa" />)}
        </Section>
      ) : null}

      {r.themes?.length ? (
        <Section title="What they are about" hint="Themes across your dreams">
          {r.themes.map((x) => <Bar key={x.label} label={cap(x.label)} count={x.count} max={maxOf(r.themes)} tint="#22d3ee" />)}
        </Section>
      ) : null}

      <Section title="When you dream" hint="Nights you record most often">
        {weekday.map((d) => <Bar key={d.label} label={d.label} count={d.count} max={maxOf(weekday)} tint="#ec4899" />)}
      </Section>

      <p className="dr-foot">
        Built from the analysis already saved with each dream — nothing here is shared with anyone.
      </p>
    </div>
  );
}
