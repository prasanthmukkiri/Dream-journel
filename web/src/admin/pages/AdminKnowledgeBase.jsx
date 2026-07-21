import React, { useEffect, useState, useCallback } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

// ── Support Knowledge Base ───────────────────────────────────────────────────
// Two jobs on one screen:
//   • Content Gaps — the ranked "write these articles next" list, built from
//     real questions the assistant couldn't answer. This is the feedback loop:
//     the bot tells you how to make it smarter.
//   • Articles — edit what the assistant is allowed to say. Saving re-embeds
//     instantly, so answers change with no deploy and no app release.

const CATEGORIES = ['coins', 'ai', 'account', 'privacy', 'matching', 'messaging', 'moderation', 'technical', 'policy'];
const REASON_LABEL = {
  no_match: 'No article matched', low_confidence: 'Weak match',
  model_abstained: 'Not covered by articles', high_stakes: 'Billing / safety',
  human_requested: 'Asked for a human',
};

const blank = { slug: '', category: 'account', title: '', answer: '', question_variants: [], keywords: [], action_label: '', action_route: '', priority: 0, is_active: true };
const toLines = (arr) => (arr || []).join('\n');
const fromLines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

export default function AdminKnowledgeBase() {
  const [tab, setTab] = useState('gaps');
  return (
    <AdminShell title="Knowledge Base" subtitle="What the support assistant knows — and what it's missing">
      <div className="adm-tabs" style={{ marginBottom: 18 }}>
        <button className={'adm-tab' + (tab === 'gaps' ? ' active' : '')} onClick={() => setTab('gaps')}>Content Gaps</button>
        <button className={'adm-tab' + (tab === 'articles' ? ' active' : '')} onClick={() => setTab('articles')}>Articles</button>
      </div>
      {tab === 'gaps' ? <GapsTab /> : <ArticlesTab />}
    </AdminShell>
  );
}

// ── Content Gaps ─────────────────────────────────────────────────────────────
function GapsTab() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    adminApi.kbGaps(days).then(setData).catch(() => setData(null)).finally(() => setLoading(false));
  }, [days]);

  if (loading) return <div className="adm-loading"><span className="adm-spin" /></div>;
  if (!data) return <div className="adm-empty">Couldn't load analytics.</div>;

  const s = data.stats || {};
  return (
    <>
      <div className="adm-card-head">
        <div className="adm-card-sub">Based on real questions asked in the last {data.days} days</div>
        <select className="adm-input" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
        </select>
      </div>

      <div className="adm-stats">
        <div className="adm-stat">
          <div className="adm-stat-ico blue">💬</div>
          <div className="adm-stat-value">{s.total ?? 0}</div>
          <div className="adm-stat-label">Questions asked</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-ico green">✅</div>
          <div className="adm-stat-value">{s.resolutionRate == null ? '—' : s.resolutionRate + '%'}</div>
          <div className="adm-stat-label">Answered by the bot</div>
        </div>
        <div className="adm-stat">
          <div className="adm-stat-ico" style={{ background: 'rgba(248,113,113,.16)' }}>🕳️</div>
          <div className="adm-stat-value">{s.unanswered ?? 0}</div>
          <div className="adm-stat-label">Went unanswered</div>
        </div>
      </div>

      <div className="adm-card">
        <div className="adm-card-head"><h3>Write these articles next</h3><span className="adm-card-sub">Unanswered questions, most frequent first</span></div>
        {data.gaps.length === 0 ? (
          <div className="adm-empty">No gaps in this window — the bot answered everything it was asked. 🎉</div>
        ) : (
          <div className="adm-list">
            {data.gaps.map((g, i) => (
              <div key={i} className="adm-gap-row">
                <span className="adm-gap-count">{g.times}×</span>
                <div className="adm-gap-body">
                  <div className="adm-gap-q">"{g.question}"</div>
                  <div className="adm-gap-meta">
                    <span className="adm-badge">{REASON_LABEL[g.reason] || g.reason}</span>
                    {g.top_slug ? <span className="adm-gap-near">closest: {g.top_slug}{g.top_score ? ` (${Math.round(g.top_score * 100)}%)` : ''}</span> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {data.topArticles?.length ? (
        <div className="adm-card">
          <div className="adm-card-head"><h3>Articles carrying the load</h3><span className="adm-card-sub">Most-matched answers</span></div>
          <div className="adm-list">
            {data.topArticles.map((a) => (
              <div key={a.slug} className="adm-gap-row">
                <span className="adm-gap-count ok">{a.times}×</span>
                <div className="adm-gap-body"><div className="adm-gap-q" style={{ fontStyle: 'normal' }}>{a.slug}</div></div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

// ── Articles ─────────────────────────────────────────────────────────────────
function ArticlesTab() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // article object | 'new' | null
  const [toast, setToast] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    adminApi.kbList().then((d) => setArticles(d.articles || [])).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  if (editing) return <ArticleEditor article={editing === 'new' ? blank : editing} onDone={(msg) => { setEditing(null); if (msg) flash(msg); load(); }} onCancel={() => setEditing(null)} />;

  return (
    <>
      {toast ? <div className="adm-toast">{toast}</div> : null}
      <div className="adm-card-head">
        <div className="adm-card-sub">{articles.filter((a) => a.is_active).length} active · {articles.filter((a) => !a.embedded).length} not embedded</div>
        <button className="adm-btn adm-btn-primary" onClick={() => setEditing('new')}>+ New article</button>
      </div>

      {loading ? <div className="adm-loading"><span className="adm-spin" /></div>
        : articles.length === 0 ? <div className="adm-empty">No articles yet.</div>
        : (
          <div className="adm-list">
            {articles.map((a) => (
              <button key={a.id} className={'adm-kb-row' + (a.is_active ? '' : ' retired')} onClick={() => setEditing(a)}>
                <span className="adm-badge">{a.category}</span>
                <div className="adm-kb-body">
                  <div className="adm-kb-title">{a.title}</div>
                  <div className="adm-kb-slug">{a.slug}{a.priority ? ` · priority ${a.priority}` : ''}</div>
                </div>
                {!a.embedded ? <span className="adm-badge warn" title="Retrieval falls back to keywords until embedded">not embedded</span> : null}
                {!a.is_active ? <span className="adm-badge">retired</span> : null}
              </button>
            ))}
          </div>
        )}
    </>
  );
}

function ArticleEditor({ article, onDone, onCancel }) {
  const isNew = !article.id;
  const [f, setF] = useState({
    ...article,
    question_variants: toLines(article.question_variants),
    keywords: toLines(article.keywords),
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setErr('');
    if (!f.slug.trim() || !f.title.trim() || !f.answer.trim()) { setErr('Slug, title and answer are required.'); return; }
    setSaving(true);
    const body = {
      slug: f.slug.trim(), category: f.category, title: f.title.trim(), answer: f.answer.trim(),
      question_variants: fromLines(f.question_variants), keywords: fromLines(f.keywords),
      action_label: f.action_label || null, action_route: f.action_route || null,
      priority: Number(f.priority) || 0, is_active: f.is_active,
    };
    try {
      const r = isNew ? await adminApi.kbCreate(body) : await adminApi.kbUpdate(article.id, body);
      const embedded = isNew ? r.embedded : (r.reembedded ? r.embedded : true);
      onDone(`Saved "${f.title.trim()}"${r.reembedded || isNew ? (embedded ? ' · re-embedded' : ' · embed pending') : ''}`);
    } catch (e) {
      setErr(e.message || 'Could not save.'); setSaving(false);
    }
  };

  const retire = async () => {
    if (!window.confirm('Retire this article? The assistant will stop using it. Analytics history is kept.')) return;
    setSaving(true);
    try { await adminApi.kbRetire(article.id); onDone(`Retired "${article.title}"`); }
    catch (e) { setErr(e.message || 'Could not retire.'); setSaving(false); }
  };

  return (
    <div className="adm-card" style={{ maxWidth: 720 }}>
      <div className="adm-card-head">
        <h3>{isNew ? 'New article' : 'Edit article'}</h3>
        <button className="adm-btn adm-btn-sm" onClick={onCancel}>← Back</button>
      </div>

      <label className="adm-label">Title</label>
      <input className="adm-input" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="What users see this article is about" />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div>
          <label className="adm-label">Slug (stable id)</label>
          <input className="adm-input" value={f.slug} onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} disabled={!isNew} placeholder="e.g. refer-a-friend" />
        </div>
        <div>
          <label className="adm-label">Category</label>
          <select className="adm-input" value={f.category} onChange={(e) => set('category', e.target.value)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      <label className="adm-label">Answer <span style={{ textTransform: 'none', color: 'var(--a-muted)', fontWeight: 500 }}>— the bot may only say what's here</span></label>
      <textarea className="adm-input adm-textarea" value={f.answer} onChange={(e) => set('answer', e.target.value)} placeholder="Concise, accurate, on-brand. Keep to 2-4 sentences." />

      <label className="adm-label">Question variants <span style={{ textTransform: 'none', color: 'var(--a-muted)', fontWeight: 500 }}>— one per line, how users actually phrase it</span></label>
      <textarea className="adm-input adm-textarea" value={f.question_variants} onChange={(e) => set('question_variants', e.target.value)} placeholder={"can i invite friends\nreferral program\nhow do i refer someone"} />

      <label className="adm-label">Keywords <span style={{ textTransform: 'none', color: 'var(--a-muted)', fontWeight: 500 }}>— one per line, extra retrieval hints</span></label>
      <textarea className="adm-input adm-textarea" style={{ minHeight: 64 }} value={f.keywords} onChange={(e) => set('keywords', e.target.value)} placeholder={"refer\ninvite\nfriend"} />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: 12 }}>
        <div>
          <label className="adm-label">Action label</label>
          <input className="adm-input" value={f.action_label || ''} onChange={(e) => set('action_label', e.target.value)} placeholder="Open Coin Store" />
        </div>
        <div>
          <label className="adm-label">Action route</label>
          <input className="adm-input" value={f.action_route || ''} onChange={(e) => set('action_route', e.target.value)} placeholder="coins" />
        </div>
        <div>
          <label className="adm-label">Priority</label>
          <input className="adm-input" type="number" value={f.priority} onChange={(e) => set('priority', e.target.value)} />
        </div>
      </div>

      {err ? <div className="adm-inline-err" style={{ marginTop: 14 }}>{err}</div> : null}

      <div style={{ display: 'flex', gap: 10, marginTop: 18, alignItems: 'center' }}>
        <button className="adm-btn adm-btn-primary" onClick={save} disabled={saving}>{saving ? <span className="adm-spin" /> : (isNew ? 'Create + embed' : 'Save changes')}</button>
        <button className="adm-btn" onClick={onCancel} disabled={saving}>Cancel</button>
        {!isNew && article.is_active ? <button className="adm-btn adm-btn-danger" style={{ marginLeft: 'auto' }} onClick={retire} disabled={saving}>Retire</button> : null}
      </div>
      <div className="adm-card-sub" style={{ marginTop: 12 }}>Editing the title, answer, variants or keywords re-embeds the article automatically — the assistant uses the new version immediately.</div>
    </div>
  );
}
