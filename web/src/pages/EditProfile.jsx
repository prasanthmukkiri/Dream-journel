import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';
import { sanitizeUsername, validateUsername, USERNAME_MAX, USERNAME_HINT } from '../lib/username';
import { fallbackAvatar } from '../utils/avatar';

const LINK_LABELS = ['Instagram', 'Twitter', 'YouTube', 'Website', 'TikTok', 'LinkedIn', 'Other'];
const LINK_ICON = { instagram: '📸', twitter: '🐦', youtube: '▶️', website: '🌐', tiktok: '🎵', linkedin: '💼', other: '🔗' };

export default function EditProfile() {
  const navigate = useNavigate();
  const { user: authUser, setUser: setAuthUser } = useAuth();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [originalUsername, setOriginalUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState('');
  const [links, setLinks] = useState([]);
  const [usernameStatus, setUsernameStatus] = useState('idle'); // idle|checking|available|taken
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [errors, setErrors] = useState({});
  const usernameTimer = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    (async () => {
      let u = authUser || {};
      try { const me = await api.me(); u = { ...u, ...me.user }; } catch { /* keep authUser */ }
      setFullName(u.full_name || '');
      setUsername(u.username || '');
      setOriginalUsername(u.username || '');
      setAvatar(u.avatar_url || '');
      // bio + links live on the public profile record
      try {
        const p = await api.profile(u.username);
        setBio(p.user?.bio || '');
        setLinks(Array.isArray(p.user?.links) ? p.user.links : []);
      } catch { /* ignore */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUsernameChange = (val) => {
    const clean = sanitizeUsername(val);
    setUsername(clean);
    setErrors((e) => ({ ...e, username: null }));
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    if (clean === originalUsername) { setUsernameStatus('idle'); return; }
    if (validateUsername(clean)) { setUsernameStatus('idle'); return; }
    setUsernameStatus('checking');
    usernameTimer.current = setTimeout(async () => {
      try {
        const data = await api.checkUsername(clean);
        setUsernameStatus(data.available ? 'available' : 'taken');
        if (!data.available) setErrors((e) => ({ ...e, username: data.reason || 'Username already taken' }));
      } catch { setUsernameStatus('idle'); }
    }, 500);
  };

  const pickAvatar = () => fileRef.current?.click();

  const onAvatarFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { setErrors((er) => ({ ...er, submit: 'Please choose an image file.' })); return; }
    setUploadingAvatar(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]); // strip data: prefix
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const data = await api.uploadAvatar(base64);
      setAvatar(data.avatarUrl);
      if (setAuthUser) setAuthUser((prev) => ({ ...prev, avatar_url: data.avatarUrl }));
    } catch { setErrors((er) => ({ ...er, submit: 'Could not upload photo. Try again.' })); }
    finally { setUploadingAvatar(false); }
  };

  const addLink = () => { if (links.length < 5) setLinks((l) => [...l, { label: 'Website', url: '' }]); };
  const removeLink = (i) => setLinks((l) => l.filter((_, idx) => idx !== i));
  const updateLink = (i, field, val) => setLinks((l) => l.map((it, idx) => (idx === i ? { ...it, [field]: val } : it)));

  const handleSave = async () => {
    const e = {};
    const unameErr = validateUsername(username);
    if (unameErr) e.username = unameErr;
    else if (usernameStatus === 'taken') e.username = 'Username already taken';
    if (Object.keys(e).length) { setErrors(e); return; }

    const validLinks = links.filter((l) => l.url.trim());
    setLoading(true);
    try {
      const payload = { fullName: fullName.trim(), username: username.trim(), bio: bio.trim(), links: validLinks };
      const res = await api.updateProfile(payload);
      const updated = res.user || {};
      if (setAuthUser) setAuthUser((prev) => ({ ...prev, ...updated, ...(avatar ? { avatar_url: avatar } : {}) }));
      navigate('/profile');
    } catch (err) {
      setErrors({ submit: err.message || 'Failed to save' });
    } finally { setLoading(false); }
  };

  const avatarUri = avatar || fallbackAvatar(username);

  return (
    <div className="editp">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/profile')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Edit Profile</h1>
        <button className="btn btn-primary ep-save" onClick={handleSave} disabled={loading}>
          {loading ? <span className="spinner" /> : 'Save'}
        </button>
      </div>

      <div className="editp-body">
        {/* Avatar */}
        <div className="ep-avatar-section">
          <button className="ep-avatar" onClick={pickAvatar} title="Change photo">
            <span className="ep-avatar-ring"><img src={avatarUri} alt="avatar" /></span>
            <span className="ep-camera">{uploadingAvatar ? <span className="spinner" style={{ width: 14, height: 14 }} /> : '📷'}</span>
          </button>
          <button className="ep-change" onClick={pickAvatar}>Tap to change photo</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onAvatarFile} />
        </div>

        <label className="label">Name</label>
        <input className="input" value={fullName} maxLength={60} placeholder="Your display name" onChange={(e) => setFullName(e.target.value)} />

        <label className="label">Username</label>
        <div className={'input-row uname' + (usernameStatus === 'available' ? ' ok' : '') + (errors.username ? ' bad' : '')}>
          <span className="at">@</span>
          <input className="input bare" value={username} maxLength={USERNAME_MAX} placeholder="your_username" onChange={(e) => handleUsernameChange(e.target.value)} />
          {usernameStatus === 'checking' ? <span className="uname-status dim">…</span> : null}
          {usernameStatus === 'available' ? <span className="uname-status good">✓</span> : null}
          {usernameStatus === 'taken' ? <span className="uname-status bad">✕</span> : null}
        </div>
        {errors.username ? <div className="field-err">{errors.username}</div> : <div className="field-hint">{USERNAME_HINT}</div>}

        <div className="label-row">
          <label className="label" style={{ margin: 0 }}>Bio</label>
          <span className="ep-count">{bio.length}/150</span>
        </div>
        <textarea className="input ep-bio" value={bio} maxLength={150} placeholder="Write something about yourself…" onChange={(e) => setBio(e.target.value.slice(0, 150))} />

        <div className="label-row">
          <label className="label" style={{ margin: 0 }}>Links</label>
          {links.length < 5 ? <button className="linklike" onClick={addLink}>＋ Add link</button> : null}
        </div>

        {links.length === 0 ? (
          <button className="ep-empty-links" onClick={addLink}>🔗 Add your social links</button>
        ) : null}

        {links.map((link, i) => (
          <div key={i} className="ep-link">
            <div className="ep-link-chips">
              {LINK_LABELS.map((lbl) => (
                <button key={lbl} className={'ep-chip' + (link.label === lbl ? ' on' : '')} onClick={() => updateLink(i, 'label', lbl)}>{lbl}</button>
              ))}
            </div>
            <div className="ep-link-url">
              <span className="ep-link-ico">{LINK_ICON[link.label.toLowerCase()] || '🔗'}</span>
              <input className="input bare" value={link.url} placeholder={`${link.label} URL`} onChange={(e) => updateLink(i, 'url', e.target.value)} />
              <button className="ep-link-x" onClick={() => removeLink(i)} title="Remove">✕</button>
            </div>
          </div>
        ))}

        {errors.submit ? <div className="auth-err" style={{ marginTop: 16 }}>{errors.submit}</div> : null}
      </div>
    </div>
  );
}
