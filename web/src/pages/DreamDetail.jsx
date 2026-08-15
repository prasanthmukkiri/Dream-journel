import React, { useEffect, useState, useCallback } from 'react';
import { MessageCircle, Share2, Moon, ChevronUp, ChevronDown, Lock, Globe2, VenetianMask } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { clearCache } from '../utils/dataCache';
import { useAuth } from '../auth.jsx';
import { promptJoin } from '../utils/joinPrompt';
import { timeAgo } from '../components/JournalCard.jsx';

// Drop a comment and every reply beneath it, at any depth — the server cascades
// the whole subtree, so a partial local removal would leave orphans behind.
const withoutSubtree = (list, rootId) => {
  const doomed = new Set([rootId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const c of list) {
      if (!doomed.has(c.id) && c.parent_comment_id && doomed.has(c.parent_comment_id)) {
        doomed.add(c.id);
        grew = true;
      }
    }
  }
  return list.filter((c) => !doomed.has(c.id));
};

// ── A single comment (with vote / reply / report) ─────────────────────────────
function CommentItem({ c, replies, onVote, onReport, onReply, onDelete, canDelete, anon }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const avatar = c.author_avatar || (c.author && c.author !== 'Anonymous' ? `https://api.dicebear.com/7.x/thumbs/png?seed=${c.author}` : null);

  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    await onReply(body, c.id);
    setBusy(false); setText(''); setOpen(false);
  };

  return (
    <div className="dd-comment">
      {avatar ? <img className="dd-c-avatar" src={avatar} alt="" /> : <div className="dd-c-avatar dd-c-fallback">{(c.author || '?')[0]?.toUpperCase()}</div>}
      <div className="dd-c-body">
        <div className="dd-c-top"><span className="dd-c-author">{c.author}</span><span className="dd-c-date">{timeAgo(c.created_at)}</span></div>
        <div className="dd-c-text">{c.body}</div>
        <div className="dd-c-actions">
          <div className="dd-c-vote">
            <button className={c.my_vote === 1 ? 'on-up' : ''} onClick={() => onVote(c.id, 1)}><ChevronUp size={14} strokeWidth={2.6} /></button>
            <span>{Math.max(0, c.score || 0) || ''}</span>
            <button className={c.my_vote === -1 ? 'on-down' : ''} onClick={() => onVote(c.id, -1)}><ChevronDown size={14} strokeWidth={2.6} /></button>
          </div>
          <button className="dd-c-link" onClick={() => setOpen((o) => !o)}>Reply</button>
          <button className="dd-c-link" onClick={() => onReport(c.id)}>Report</button>
          {canDelete(c) ? <button className="dd-c-link dd-c-del" onClick={() => onDelete(c.id)}>Delete</button> : null}
        </div>

        {open ? (
          <div className="dd-reply-box">
            <input className="input" placeholder={anon ? 'Reply anonymously…' : 'Write a reply…'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} autoFocus />
            <button className="btn btn-primary" onClick={submit} disabled={busy || !text.trim()}>{busy ? <span className="spinner" /> : 'Reply'}</button>
          </div>
        ) : null}

        {replies.length ? (
          <div className="dd-replies">
            {replies.map((r) => (
              <div key={r.id} className="dd-comment dd-reply">
                {r.author_avatar || (r.author && r.author !== 'Anonymous')
                  ? <img className="dd-c-avatar sm" src={r.author_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${r.author}`} alt="" />
                  : <div className="dd-c-avatar sm dd-c-fallback">{(r.author || '?')[0]?.toUpperCase()}</div>}
                <div className="dd-c-body">
                  <div className="dd-c-top"><span className="dd-c-author">{r.author}</span><span className="dd-c-date">{timeAgo(r.created_at)}</span></div>
                  <div className="dd-c-text">{r.body}</div>
                  <div className="dd-c-actions">
                    <div className="dd-c-vote">
                      <button className={r.my_vote === 1 ? 'on-up' : ''} onClick={() => onVote(r.id, 1)}><ChevronUp size={14} strokeWidth={2.6} /></button>
                      <span>{Math.max(0, r.score || 0) || ''}</span>
                      <button className={r.my_vote === -1 ? 'on-down' : ''} onClick={() => onVote(r.id, -1)}><ChevronDown size={14} strokeWidth={2.6} /></button>
                    </div>
                    <button className="dd-c-link" onClick={() => onReport(r.id)}>Report</button>
                    {canDelete(r) ? <button className="dd-c-link dd-c-del" onClick={() => onDelete(r.id)}>Delete</button> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function DreamDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [dreamt, setDreamt] = useState({ on: false, count: null });
  const [post, setPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [anon, setAnon] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  // Editing your own dream: title + description, and optionally a fresh AI
  // visual (which costs the same as generating one in the composer).
  const [editing, setEditing] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eBody, setEBody] = useState('');
  const [regen, setRegen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imgCost, setImgCost] = useState(null);

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 1800); };
  // Guests can read a dream + its comments, but any action invites them to join.
  const requireAuth = (reason) => { if (me) return true; promptJoin(reason); return false; };

  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const d = await api.post(id);
      setPost(d.post);
      api.comments(id).then((c) => setComments(c.comments || [])).catch(() => {});
    } catch { setError(true); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const vote = async (value) => {
    if (!requireAuth('upvote dreams')) return;
    if (!post) return;
    const wasVote = post.my_vote || 0;
    const next = wasVote === value ? 0 : value;
    const delta = next - wasVote;
    setPost((p) => ({ ...p, my_vote: next, score: (p.score || 0) + delta }));
    try { const r = await api.vote(post.id, 'post', value); setPost((p) => ({ ...p, my_vote: r.my_vote, score: r.score })); }
    catch { setPost((p) => ({ ...p, my_vote: wasVote, score: (p.score || 0) - delta })); }
  };

  const voteComment = async (commentId, value) => {
    if (!requireAuth('vote on comments')) return;
    setComments((cs) => cs.map((c) => {
      if (c.id !== commentId) return c;
      const was = c.my_vote || 0; const next = was === value ? 0 : value;
      return { ...c, my_vote: next, score: (c.score || 0) + (next - was) };
    }));
    try {
      const r = await api.vote(commentId, 'comment', value);
      setComments((cs) => cs.map((c) => (c.id === commentId ? { ...c, my_vote: r.my_vote, score: r.score } : c)));
    } catch { /* best-effort; reload keeps truth */ }
  };

  const isOwner = !!me && post?.author_id === me.id;

  const startEdit = () => {
    setETitle(post.title || ''); setEBody(post.body || '');
    setRegen(false); setEditing(true); setMenu(false);
    // Show what a new visual will actually cost, rather than "some coins".
    api.aiStatus().then((s) => setImgCost(s?.image ?? null)).catch(() => {});
  };

  const saveEdit = async () => {
    const t = eTitle.trim();
    if (!t) { showToast('Give your dream a title.'); return; }
    setSaving(true);
    try {
      const r = await api.updateDream(id, { title: t, body: eBody.trim(), regenerateImage: regen });
      setPost((p) => ({ ...p, title: r.dream.title, body: r.dream.body, image_url: r.dream.image_url }));
      setEditing(false);
      // The feed caches the old title/visual — drop it so the edit shows there too.
      clearCache('feed:foryou'); clearCache('feed:public');
      if (regen) window.dispatchEvent(new CustomEvent('echo:coins'));
      showToast(regen ? 'Dream updated with a new visual' : 'Dream updated');
    } catch (e) {
      showToast(e.status === 402 ? 'Not enough coins to regenerate the visual.' : (e.message || 'Could not save your changes'));
    } finally { setSaving(false); }
  };

  // You can delete your own comment; the dream's owner can delete any comment
  // on their dream. Replies go with their parent, so the list is filtered on
  // both id and parent_comment_id rather than refetched.
  const canDeleteComment = (c) => !!me && (c.user_id === me.id || post?.author_id === me.id);
  const deleteComment = async (commentId) => {
    if (!window.confirm('Delete this comment? This cannot be undone.')) return;
    const prev = comments;
    setComments((cs) => withoutSubtree(cs, commentId));
    try {
      const r = await api.deleteComment(commentId);
      setPost((p) => (p ? { ...p, comment_count: r.commentCount } : p));
      showToast('Comment deleted');
    } catch (e) {
      setComments(prev); // put it back — the delete didn't happen
      showToast(e.message || 'Could not delete the comment');
    }
  };

  const reportComment = async (commentId) => {
    if (!requireAuth('report content')) return;
    const reason = window.prompt('Report this comment — reason (optional):');
    if (reason === null) return;
    try { await api.reportComment(commentId, reason || ''); showToast('Comment reported'); } catch { showToast('Could not report'); }
  };

  const reportDream = async () => {
    setMenu(false);
    if (!requireAuth('report content')) return;
    const reason = window.prompt('Report this dream — reason (optional):');
    if (reason === null) return;
    try { await api.reportDream(id, reason || ''); showToast('Dream reported'); } catch { showToast('Could not report'); }
  };

  const share = async () => {
    const url = `${window.location.origin}/dream/${id}`;
    try { await navigator.clipboard.writeText(url); showToast('Link copied!'); } catch { showToast(url); }
    if (me) api.recordShare(id).catch(() => {});
  };

  const dreamtToo = async () => {
    if (!requireAuth('mark dreams you had too')) return;
    setDreamt((d) => ({ on: !d.on, count: (d.count || 0) + (d.on ? -1 : 1) }));
    try { const r = await api.dreamt(id); setDreamt({ on: !!r.dreamt, count: r.dreamt_count }); }
    catch { setDreamt((d) => ({ on: !d.on, count: (d.count || 0) + (d.on ? -1 : 1) })); }
  };

  const publish = async () => {
    try {
      await api.publishDream(id);
      setPost((p) => ({ ...p, is_public: true }));
      clearCache('feed:foryou'); clearCache('feed:public'); // so it's in the feed on the way back
      showToast('Published to the feed 🌐');
    }
    catch (e) { showToast(e.message || 'Could not publish'); }
  };

  const postComment = async (body, parentCommentId = null) => {
    if (!requireAuth('join the conversation')) return false;
    try {
      const r = await api.addComment(id, body, { anonymous: anon, parentCommentId });
      setComments((c) => [...c, r.comment]);
      setPost((p) => ({ ...p, comment_count: (p.comment_count || 0) + 1 }));
      return true;
    } catch { showToast('Could not post comment.'); return false; }
  };

  const submitTopLevel = async () => {
    const body = text.trim();
    if (!body) return;
    setPosting(true);
    const ok = await postComment(body, null);
    if (ok) setText('');
    setPosting(false);
  };

  if (loading) return <div className="state"><div className="spinner" /><div>Loading dream…</div></div>;
  if (error || !post) return (
    <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load this dream.</div><button className="btn" onClick={load}>Retry</button></div>
  );

  const media = post.media_type === 'video' ? post.video_url : post.image_url;
  const authorAvatar = post.author_avatar || `https://api.dicebear.com/7.x/thumbs/png?seed=${post.author}`;
  const topLevel = comments.filter((c) => !c.parent_comment_id);
  const repliesOf = (cid) => comments.filter((c) => c.parent_comment_id === cid);

  return (
    <div className="dd">
      {toast ? <div className="pf-toast">{toast}</div> : null}
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Dream</h1>
        <div className="chat-menu-wrap">
          <button className="chat-menu-btn" onClick={() => setMenu((v) => !v)}>⋮</button>
          {menu ? (
            <>
              <div className="chat-menu-scrim" onClick={() => setMenu(false)} />
              <div className="chat-menu">
                {isOwner ? <button onClick={startEdit}>✏️ Edit dream</button> : null}
                <button className="danger" onClick={reportDream}>🚩 Report dream</button>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <article className="dd-card">
        <div className="dd-body">
          <div className="dd-author">
            {post.is_anonymous
              ? <div className="dd-avatar anon">🕶</div>
              : <img className="dd-avatar" src={authorAvatar} alt={post.author} />}
            <div>
              <div className="dd-author-name">{post.is_anonymous ? 'Anonymous' : `u/${post.author}`}</div>
              <div className="dd-meta">d/{post.group} · {timeAgo(post.created_at)}</div>
            </div>
          </div>

          {editing ? (
            <div className="dd-edit">
              <label className="label">Title</label>
              <input className="input" maxLength={100} value={eTitle} onChange={(e) => setETitle(e.target.value)} />
              <label className="label">Your dream</label>
              <textarea className="input cd-story" maxLength={10000} value={eBody} onChange={(e) => setEBody(e.target.value)} />
              <div className={'cd-mapopt' + (regen ? ' on' : '')} style={{ marginTop: 12 }}>
                <span className="cd-visopt-body">
                  <span className="cd-visopt-title">Generate a new AI visual</span>
                  {/* A regenerate is billed exactly like a composer generation,
                      free daily allowance included — so say which one applies. */}
                  <span className="cd-visopt-sub">
                    {!imgCost ? 'Costs the same as generating a new dream'
                      : imgCost.freeRemaining > 0 ? `Free today · ${imgCost.freeRemaining} left`
                      : `Costs ${imgCost.cost} coins`}
                  </span>
                </span>
                <button type="button" className={'switch' + (regen ? ' on' : '')} onClick={() => setRegen((v) => !v)} role="switch" aria-checked={regen}><span className="switch-knob" /></button>
              </div>
              <div className="dd-edit-actions">
                <button className="btn btn-primary" onClick={saveEdit} disabled={saving}>
                  {saving ? <span className="spinner" /> : (regen ? 'Save & regenerate' : 'Save changes')}
                </button>
                <button className="btn" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
              </div>
              {regen ? <p className="dim" style={{ fontSize: 12, marginTop: 10 }}>Your current visual will be replaced. If generation fails, your coins are refunded.</p> : null}
            </div>
          ) : (
            <>
              <h2 className="dd-title">{post.title}</h2>
              {post.body ? <p className="dd-text">{post.body}</p> : null}
            </>
          )}
        </div>

        {media ? (
          <div className="dd-media">
            {post.media_type === 'video'
              ? <video src={media} controls playsInline poster={post.image_url || undefined} />
              : <img src={media} alt={post.title} />}
          </div>
        ) : null}

        <div className="dd-actionbar">
          <div className="dd-votes">
            <button className={'dd-vote' + (post.my_vote === 1 ? ' up' : '')} onClick={() => vote(1)}><ChevronUp size={14} strokeWidth={2.6} /></button>
            <span className="dd-score">{Math.max(0, post.score || 0)}</span>
            <button className={'dd-vote' + (post.my_vote === -1 ? ' down' : '')} onClick={() => vote(-1)}><ChevronDown size={14} strokeWidth={2.6} /></button>
          </div>
          <span className="dd-pill"><MessageCircle size={14} strokeWidth={2.2} /> {post.comment_count || 0}</span>
          {/* "Me too" (I dreamt this) — hidden on your own dream; you can't say you also dreamt your own dream. */}
          {!(me && post.author_id === me.id) ? (
            <button className={'dd-pill btn-like' + (dreamt.on ? ' on' : '')} onClick={dreamtToo} title="I dreamt this too"><Moon size={14} strokeWidth={2.2} /> {dreamt.count != null ? dreamt.count : 'Me too'}</button>
          ) : null}
          <button className="dd-pill btn-like" onClick={share}><Share2 size={14} strokeWidth={2.2} /> Share</button>
        </div>
        {me && post.author_id === me.id && post.is_public === false ? (
          <div className="dd-publish">
            <span><Lock size={13} style={{ verticalAlign: -2, marginRight: 5 }} /> This dream is private (only you can see it).</span>
            <button className="btn btn-primary" onClick={publish}><Globe2 size={14} style={{ verticalAlign: -2, marginRight: 6 }} /> Publish to feed</button>
          </div>
        ) : null}
      </article>

      {/* Comment composer — guests get a sign-in prompt instead */}
      {me ? (
        <div className="dd-composer">
          <div className="dd-comment-box">
            <input className="input" placeholder={anon ? 'Comment anonymously…' : 'Add a comment…'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submitTopLevel(); }} />
            <button className="btn btn-primary dd-post" onClick={submitTopLevel} disabled={posting || !text.trim()}>{posting ? <span className="spinner" /> : 'Post'}</button>
          </div>
          <button className={'dd-anon-toggle' + (anon ? ' on' : '')} onClick={() => setAnon((a) => !a)} aria-pressed={anon}>
            <VenetianMask size={14} strokeWidth={2} />
            {anon ? 'Posting anonymously — name & avatar hidden' : 'Post anonymously'}
          </button>
        </div>
      ) : (
        <div className="dd-composer dd-guest-composer">
          <span>Join the conversation — <button className="linklike" onClick={() => navigate('/register')}>create an account</button> or <button className="linklike" onClick={() => navigate('/login')}>log in</button>.</span>
        </div>
      )}

      <div className="dd-comments">
        <div className="dd-comments-head">{comments.length} {comments.length === 1 ? 'comment' : 'comments'}</div>
        {topLevel.length === 0 ? (
          <div className="dd-empty">Be the first to comment.</div>
        ) : topLevel.map((c) => (
          <CommentItem key={c.id} c={c} replies={repliesOf(c.id)} onVote={voteComment} onReport={reportComment} onReply={postComment} onDelete={deleteComment} canDelete={canDeleteComment} anon={anon} />
        ))}
      </div>
    </div>
  );
}
