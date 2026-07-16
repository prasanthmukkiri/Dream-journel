import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

export default function CreateDream() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [visual, setVisual] = useState('image'); // none | image | video
  const [isPublic, setIsPublic] = useState(true);
  const [anonymous, setAnonymous] = useState(false);
  const [onMap, setOnMap] = useState(true); // pin this dream on the Dream Map
  const [ai, setAi] = useState(null); // { image:{cost,freeRemaining}, video:{cost} }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [needCoins, setNeedCoins] = useState(null);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState(null);
  const [note, setNote] = useState('');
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
      const payload = {
        title: title.trim(),
        body: body.trim(),
        withImage: visual === 'image' || visual === 'video',
        withVideo: visual === 'video',
        isPublic,
        anonymous,
      };
      // Dream Map pin — browser geolocation, silent + never blocks posting.
      // (Server ignores location for anonymous/private dreams anyway.)
      if (onMap && isPublic && !anonymous && navigator.geolocation) {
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
      const r = await api.createDream(payload);
      // Refresh wallet so the sidebar coin pill reflects the spend.
      api.wallet().then((w) => {
        setUser && setUser((p) => ({ ...p, coins: w.balance }));
        window.dispatchEvent(new CustomEvent('echo:coins', { detail: w.balance }));
      }).catch(() => {});
      setResult(r.post); // show the reveal instead of jumping away
    } catch (e) {
      if (e.status === 402) { setNeedCoins(e.data?.needed || 0); setErr('Not enough coins for this AI generation.'); }
      else setErr(e.message || 'Could not post your dream. Try again.');
    } finally { setBusy(false); }
  };

  const shareResult = async () => {
    const url = `${window.location.origin}/dream/${result.id}`;
    try { await navigator.clipboard.writeText(url); setNote('Link copied!'); } catch { setNote(url); }
    api.recordShare(result.id).catch(() => {});
    setTimeout(() => setNote(''), 1600);
  };
  const resetForm = () => { setResult(null); setTitle(''); setBody(''); setVisual('image'); setErr(''); setNeedCoins(null); };

  if (result) {
    return (
      <div className="create">
        {note ? <div className="pf-toast">{note}</div> : null}
        <div className="cd-reveal">
          <div className="cd-reveal-badge">✨ Your dream is ready</div>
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
          <div className="cd-reveal-actions">
            <button className="btn btn-primary btn-lg" onClick={() => navigate(`/dream/${result.id}`)}>View dream →</button>
            <button className="btn" onClick={shareResult}>↗ Share</button>
            <button className="btn" onClick={resetForm}>＋ New dream</button>
          </div>
        </div>
      </div>
    );
  }

  if (busy) {
    return (
      <div className="create">
        <div className="cd-generating">
          <div className="cd-orb" />
          <h2>{visual === 'none' ? 'Posting your dream…' : 'Bringing your dream to life…'}</h2>
          <p className="dim">{visual === 'video' ? 'Generating your AI image + video. This can take up to a minute.' : visual === 'image' ? 'Generating your AI visual — just a few seconds.' : 'Almost there.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="create">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate(-1)}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>New Dream</h1>
        <span style={{ width: 38 }} />
      </div>

      <label className="label">Title</label>
      <input className="input" maxLength={100} placeholder="Give your dream a title…" value={title} onChange={(e) => setTitle(e.target.value)} />

      <div className="label-row">
        <label className="label" style={{ margin: 0 }}>Your dream</label>
        {SR ? <button className={'cd-mic' + (listening ? ' on' : '')} onClick={toggleVoice}>{listening ? '● Listening…' : '🎙 Speak'}</button> : null}
      </div>
      <textarea className="input cd-story" placeholder="Describe your dream in as much detail as you remember…" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />

      <label className="label">AI visual</label>
      <div className="cd-visuals">
        {[['none', '📝', 'Text only'], ['image', '🖼️', 'AI Image'], ['video', '🎬', 'Image + Video']].map(([k, ico, lbl]) => (
          <button key={k} className={'cd-visual' + (visual === k ? ' on' : '')} onClick={() => setVisual(k)}>
            <span className="cd-visual-ico">{ico}</span>
            <span className="cd-visual-lbl">{lbl}</span>
            <span className="cd-visual-cost">{visualCost(k)}</span>
          </button>
        ))}
      </div>

      <div className="cd-options">
        <button className={'cd-opt' + (isPublic ? ' on' : '')} onClick={() => setIsPublic((v) => !v)}>
          <span>{isPublic ? '🌐 Public' : '🔒 Private'}</span>
          <span className="cd-opt-sub">{isPublic ? 'Shown in the feed & matching' : 'Only in your journal'}</span>
        </button>
        <button className={'cd-opt' + (anonymous ? ' on' : '')} onClick={() => setAnonymous((v) => !v)}>
          <span>{anonymous ? '🕶 Anonymous' : '👤 As yourself'}</span>
          <span className="cd-opt-sub">{anonymous ? 'Your name & avatar stay hidden' : 'Posted under your username'}</span>
        </button>
        {isPublic && !anonymous ? (
          <button className={'cd-opt' + (onMap ? ' on' : '')} onClick={() => setOnMap((v) => !v)} style={{ gridColumn: '1 / -1' }}>
            <span>{onMap ? '📍 Pinned on the Dream Map' : '📍 Not on the map'}</span>
            <span className="cd-opt-sub">{onMap ? 'A colorful dot at your location — matches connect with lightning' : 'Your dream won’t appear on the globe'}</span>
          </button>
        ) : null}
      </div>

      {err ? (
        <div className="auth-err" style={{ marginTop: 16 }}>
          {err}
          {needCoins != null ? <> <button className="linklike" onClick={() => navigate('/coins')}>Get coins →</button></> : null}
        </div>
      ) : null}

      <button className="btn btn-primary btn-block btn-lg" style={{ marginTop: 20 }} onClick={submit}>
        {visual === 'none' ? '✨ Post dream' : '✨ Generate & post'}
      </button>
      <p className="dim" style={{ fontSize: 12, textAlign: 'center', marginTop: 12 }}>
        Public dreams are checked by AI moderation before appearing in the feed.
      </p>
    </div>
  );
}
