import React, { useEffect, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Clapperboard, Globe2, Lock, VenetianMask, MapPin, Mic, CheckCircle2, Circle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

export default function CreateDream() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [visual, setVisual] = useState('image'); // none | image | video
  const [visibility, setVisibility] = useState('public'); // public | anonymous | private
  const isPublic = visibility !== 'private';
  const anonymous = visibility === 'anonymous';
  const [onMap, setOnMap] = useState(true); // pin this dream on the Dream Map
  const [ai, setAi] = useState(null); // { image:{cost,freeRemaining}, video:{cost} }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [needCoins, setNeedCoins] = useState(null);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState(null); // the generated draft, awaiting review
  const [posting, setPosting] = useState(false);
  const recogRef = useRef(null);

  useEffect(() => { api.aiStatus().then(setAi).catch(() => {}); }, []);

  // Poll for the AI video (renders server-side after the image) and swap it in.
  useEffect(() => {
    if (!result || result.video_url || visual !== 'video') return;
    const iv = setInterval(async () => {
      try { const d = await api.post(result.id); if (d.post?.video_url) { setResult((r) => ({ ...r, video_url: d.post.video_url })); } } catch { /* keep polling */ }
    }, 5000);
    const stop = setTimeout(() => clearInterval(iv), 90000);
    return () => { clearInterval(iv); clearTimeout(stop); };
  }, [result, visual]);

  const toggleVoice = () => {
    if (!SR) return;
    if (listening) { recogRef.current?.stop(); setListening(false); return; }
    const r = new SR();
    r.lang = 'en-US'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => {
      let t = '';
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript;
      setBody((b) => (b ? b + ' ' : '') + t.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recogRef.current = r; r.start(); setListening(true);
  };

  const visualCost = (kind) => {
    if (!ai) return '';
    if (kind === 'none') return 'Free';
    if (kind === 'image') return ai.image?.freeRemaining > 0 ? `Free today · ${ai.image.freeRemaining} left` : `${ai.image?.cost || 0} coins`;
    if (kind === 'video') return `${ai.video?.cost || 0} coins`;
    return '';
  };

  const submit = async () => {
    if (title.trim().length < 1) { setErr('Give your dream a title.'); return; }
    setErr(''); setNeedCoins(null); setBusy(true);
    try {
      // Generate privately first — the dream is created as a draft (not in the
      // feed) so the user can review the AI result, then Post it or Discard it.
      const r = await api.createDream({
        title: title.trim(),
        body: body.trim(),
        withImage: visual === 'image' || visual === 'video',
        withVideo: visual === 'video',
        isPublic: false,   // draft — nothing goes public until they hit Post
        anonymous: false,
      });
      // Refresh wallet so the sidebar coin pill reflects the spend.
      api.wallet().then((w) => {
        setUser && setUser((p) => ({ ...p, coins: w.balance }));
        window.dispatchEvent(new CustomEvent('echo:coins', { detail: w.balance }));
      }).catch(() => {});
      setResult(r.post); // → the review screen
    } catch (e) {
      if (e.status === 402) { setNeedCoins(e.data?.needed || 0); setErr('Not enough coins for this AI generation.'); }
      else setErr(e.message || 'Could not create your dream. Try again.');
    } finally { setBusy(false); }
  };

  // Publish the reviewed draft to the feed (public or anonymous, with an optional map pin).
  const publish = async () => {
    setErr(''); setPosting(true);
    try {
      const payload = { anonymous: visibility === 'anonymous' };
      if (visibility === 'public' && onMap && navigator.geolocation) {
        const loc = await new Promise((resolve) => {
          const t = setTimeout(() => resolve(null), 4000);
          navigator.geolocation.getCurrentPosition(
            (p) => { clearTimeout(t); resolve({ lat: p.coords.latitude, lng: p.coords.longitude }); },
            () => { clearTimeout(t); resolve(null); },
            { enableHighAccuracy: false, timeout: 3500, maximumAge: 300000 }
          );
        });
        if (loc) { payload.lat = loc.lat; payload.lng = loc.lng; }
      }
      await api.publishDream(result.id, payload);
      navigate(`/dream/${result.id}`);
    } catch (e) { setErr(e.message || 'Could not post your dream. Try again.'); setPosting(false); }
  };
  const discard = async () => {
    setPosting(true);
    try { await api.deleteDream(result.id); } catch { /* already gone is fine */ }
    resetForm();
  };
  const resetForm = () => { setResult(null); setTitle(''); setBody(''); setVisual('image'); setErr(''); setNeedCoins(null); setPosting(false); };

  if (result) {
    const postLabel = visibility === 'anonymous' ? 'Post anonymously' : 'Post to feed';
    return (
      <div className="create">
        <div className="cd-reveal">
          <div className="cd-reveal-badge">✨ Your dream is ready — review it</div>
          {(result.video_url || result.image_url) ? (
            <div className="cd-reveal-media">
              {result.video_url
                ? <video src={result.video_url} autoPlay loop muted playsInline />
                : <img src={result.image_url} alt={result.title} />}
              {visual === 'video' && !result.video_url ? <div className="cd-reveal-vidnote"><span className="spinner" style={{ width: 16, height: 16 }} /> Your video is rendering — it’ll appear here shortly.</div> : null}
            </div>
          ) : null}
          <h2 className="cd-reveal-title">{result.title}</h2>
          {result.body ? <p className="cd-reveal-body">{result.body}</p> : null}
          {err ? <div className="auth-err" style={{ margin: '14px 0 0' }}>{err}</div> : null}
          <div className="cd-reveal-actions">
            {visibility === 'private' ? (
              <button className="btn btn-primary btn-lg" onClick={() => navigate('/profile')} disabled={posting}>Saved to profile — view →</button>
            ) : (
              <>
                <button className="btn btn-primary btn-lg" onClick={publish} disabled={posting}>
                  {posting ? <span className="spinner" /> : `✨ ${postLabel} →`}
                </button>
                <button className="btn" onClick={() => navigate('/profile')} disabled={posting}>Keep private</button>
              </>
            )}
            <button className="btn cd-discard" onClick={discard} disabled={posting}>Discard</button>
          </div>
          <p className="dim" style={{ fontSize: 12, textAlign: 'center', marginTop: 14 }}>
            {visibility === 'private'
              ? 'This dream is private — only you can see it.'
              : 'Nothing is public until you post. Discard deletes it for good.'}
          </p>
        </div>
      </div>
    );
  }

  if (busy) {
    return (
      <div className="create">
        <div className="cd-generating">
          <div className="cd-orb" />
          <h2>{visual === 'none' ? 'Creating your dream…' : 'Bringing your dream to life…'}</h2>
          <p className="dim">{visual === 'video' ? 'Generating your AI image + video. This can take up to a minute.' : visual === 'image' ? 'Generating your AI visual — just a few seconds.' : 'Almost there.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="create">
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>New Dream</h1>
        <span style={{ width: 38 }} />
      </div>

      <label className="label">Title</label>
      <input className="input" maxLength={100} placeholder="Give your dream a title…" value={title} onChange={(e) => setTitle(e.target.value)} />

      <div className="label-row">
        <label className="label" style={{ margin: 0 }}>Your dream</label>
        {SR ? <button className={'cd-mic' + (listening ? ' on' : '')} onClick={toggleVoice}>{listening ? '● Listening…' : <><Mic size={13} style={{ verticalAlign: -2, marginRight: 5 }} />Speak</>}</button> : null}
      </div>
      <textarea className="input cd-story" placeholder="Describe your dream in as much detail as you remember — the places, people, feelings, what happened. Write as much as you like…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={10000} />

      <label className="label">AI visual</label>
      <div className="cd-visuals">
        {[['none', FileText, 'Text only'], ['image', ImageIcon, 'AI Image'], ['video', Clapperboard, 'Image + Video']].map(([k, Ico, lbl]) => (
          <button key={k} className={'cd-visual' + (visual === k ? ' on' : '')} onClick={() => setVisual(k)}>
            <span className="cd-visual-ico"><Ico size={22} strokeWidth={1.9} /></span>
            <span className="cd-visual-lbl">{lbl}</span>
            <span className="cd-visual-cost">{visualCost(k)}</span>
          </button>
        ))}
      </div>

      <label className="label">Who can see this</label>
      <div className="cd-viscol">
        {[
          { key: 'public', Icon: Globe2, accent: '#a855f7', title: 'Post publicly', sub: 'Shared to d/Dreams with your name' },
          { key: 'anonymous', Icon: VenetianMask, accent: '#22d3ee', title: 'Post anonymously', sub: "Public, but nobody sees it's you" },
          { key: 'private', Icon: Lock, accent: '#f59e0b', title: 'Save to profile', sub: 'Private — only you' },
        ].map(({ key, Icon, accent, title, sub }) => {
          const on = visibility === key;
          return (
            <button type="button" key={key} className={'cd-visopt' + (on ? ' on' : '')} style={on ? { borderColor: accent } : undefined} onClick={() => setVisibility(key)}>
              <Icon size={19} strokeWidth={2} style={{ color: on ? accent : 'var(--subtitle)', flexShrink: 0 }} />
              <span className="cd-visopt-body">
                <span className="cd-visopt-title">{title}</span>
                <span className="cd-visopt-sub">{sub}</span>
              </span>
              {on
                ? <CheckCircle2 size={19} style={{ color: accent, flexShrink: 0 }} />
                : <Circle size={19} style={{ color: 'var(--muted)', flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>

      {visibility === 'public' ? (
        <div className={'cd-mapopt' + (onMap ? ' on' : '')}>
          <MapPin size={18} strokeWidth={2} style={{ color: onMap ? '#34d399' : 'var(--subtitle)', flexShrink: 0 }} />
          <span className="cd-visopt-body">
            <span className="cd-visopt-title">Pin on the Dream Map</span>
            <span className="cd-visopt-sub">A colorful dot at your location — matches connect with lightning</span>
          </span>
          <button type="button" className={'switch' + (onMap ? ' on' : '')} onClick={() => setOnMap((v) => !v)} role="switch" aria-checked={onMap}><span className="switch-knob" /></button>
        </div>
      ) : null}

      {err ? (
        <div className="auth-err" style={{ marginTop: 16 }}>
          {err}
          {needCoins != null ? <> <button className="linklike" onClick={() => navigate('/coins')}>Get coins →</button></> : null}
        </div>
      ) : null}

      <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 20 }} onClick={submit}>
        {visual === 'none' ? '✨ Create dream' : '✨ Generate'}
      </button>
      <p className="dim" style={{ fontSize: 12, textAlign: 'center', marginTop: 12 }}>
        You’ll preview your dream and choose to post or discard it. Public dreams pass AI moderation first.
      </p>
    </div>
  );
}
