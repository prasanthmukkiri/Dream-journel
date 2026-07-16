import React, { useEffect, useState } from 'react';
import { adminApi } from '../adminApi';
import AdminShell from '../AdminShell.jsx';

// Measured provider cost so the admin sees markup live while pricing packs.
// SD3.5 Large image ≈ ₹6 all-in, at 10 coins/image → ~₹0.60 per coin.
const COST_PER_COIN_INR = 0.6;
const rupees = (cents) => (cents / 100);
const fmt = (cents) => '₹' + rupees(cents).toLocaleString('en-IN');

export default function AdminEconomy() {
  const [cfg, setCfg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [bonus, setBonus] = useState('');
  const [spend, setSpend] = useState({ image: '', video: '', freeDailyImage: '' });
  const [creating, setCreating] = useState(false);
  const [newPack, setNewPack] = useState({ label: '', coin_amount: '', price_rupees: '', original_rupees: '', badge: '' });

  const show = (m) => { setToast(m); setTimeout(() => setToast(''), 2400); };

  const load = () => adminApi.coinConfig().then((d) => {
    setCfg(d);
    setBonus(String(d.signupBonus ?? 0));
    setSpend({ image: String(d.spend.image ?? 0), video: String(d.spend.video ?? 0), freeDailyImage: String(d.spend.freeDailyImage ?? 0) });
  }).catch((e) => show(e.message || 'Failed to load')).finally(() => setLoading(false));

  useEffect(() => { load(); }, []);

  const saveBonus = async () => {
    try { const d = await adminApi.setSignupBonus(parseInt(bonus, 10)); setBonus(String(d.signupBonus)); show(`New-user bonus set to ${d.signupBonus} coins`); }
    catch (e) { show(e.message || 'Failed'); }
  };
  const saveSpend = async () => {
    try {
      await adminApi.setSpendPrices({ image: parseInt(spend.image, 10), video: parseInt(spend.video, 10), freeDailyImage: parseInt(spend.freeDailyImage, 10) });
      show('Spend prices updated'); load();
    } catch (e) { show(e.message || 'Failed'); }
  };
  const savePack = async (id, patch) => {
    try { await adminApi.updatePack(id, patch); show('Pack saved'); load(); }
    catch (e) { show(e.message || 'Failed'); }
  };
  const removePack = async (id) => {
    if (!window.confirm('Deactivate this pack? It will disappear from the store.')) return;
    try { await adminApi.deletePack(id); show('Pack deactivated'); load(); }
    catch (e) { show(e.message || 'Failed'); }
  };
  const addPack = async () => {
    const coins = parseInt(newPack.coin_amount, 10);
    const price = Math.round(parseFloat(newPack.price_rupees) * 100);
    if (!coins || !price) { show('Enter coins and price'); return; }
    setCreating(true);
    try {
      await adminApi.createPack({
        label: newPack.label, coin_amount: coins, price_cents: price, badge: newPack.badge || null,
        original_price_cents: newPack.original_rupees ? Math.round(parseFloat(newPack.original_rupees) * 100) : null,
      });
      setNewPack({ label: '', coin_amount: '', price_rupees: '', original_rupees: '', badge: '' });
      show('Pack created'); load();
    } catch (e) { show(e.message || 'Failed'); }
    finally { setCreating(false); }
  };

  if (loading) return <AdminShell title="Coin Economy"><div className="adm-loading"><span className="adm-spin" /></div></AdminShell>;

  return (
    <AdminShell title="Coin Economy" subtitle="New-user bonus, pack prices & discounts">
      {toast ? <div className="adm-toast">{toast}</div> : null}

      {/* New-user welcome bonus */}
      <div className="adm-card" style={{ maxWidth: 680 }}>
        <div className="adm-card-head"><h3>🎁 New-user welcome bonus</h3></div>
        <p className="adm-mini-sub" style={{ marginTop: -4 }}>
          Granted <b>once</b>, automatically, only to <b>newly created</b> accounts. Existing users are never affected,
          and changing this only applies to future signups. Set to <b>0</b> to disable.
        </p>
        <div className="adm-inline-form">
          <input className="adm-input" type="number" min="0" value={bonus} onChange={(e) => setBonus(e.target.value)} style={{ maxWidth: 140 }} />
          <span className="adm-mini-sub">coins per new user</span>
          <button className="adm-btn adm-btn-primary" onClick={saveBonus}>Save bonus</button>
        </div>
      </div>

      {/* Spend prices */}
      <div className="adm-card" style={{ maxWidth: 680 }}>
        <div className="adm-card-head"><h3>⚡ AI generation costs</h3></div>
        <p className="adm-mini-sub" style={{ marginTop: -4 }}>What a user pays per generation. Your measured cost is ~₹6 per image.</p>
        <div className="adm-price-grid">
          <label className="adm-label">Image (coins)</label>
          <input className="adm-input" type="number" min="0" value={spend.image} onChange={(e) => setSpend((s) => ({ ...s, image: e.target.value }))} />
          <label className="adm-label">Video (coins)</label>
          <input className="adm-input" type="number" min="0" value={spend.video} onChange={(e) => setSpend((s) => ({ ...s, video: e.target.value }))} />
          <label className="adm-label">Free images / day</label>
          <input className="adm-input" type="number" min="0" value={spend.freeDailyImage} onChange={(e) => setSpend((s) => ({ ...s, freeDailyImage: e.target.value }))} />
        </div>
        <button className="adm-btn adm-btn-primary" onClick={saveSpend} style={{ marginTop: 12 }}>Save costs</button>
      </div>

      {/* Coin packs */}
      <div className="adm-card">
        <div className="adm-card-head"><h3>🪙 Coin packs</h3><span className="adm-card-sub">cost basis ≈ ₹{COST_PER_COIN_INR.toFixed(2)}/coin</span></div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr><th>Label</th><th>Coins</th><th>Price ₹</th><th>Was ₹</th><th>Badge</th><th>₹/coin</th><th>Markup</th><th>Live</th><th></th></tr>
            </thead>
            <tbody>
              {cfg.packs.map((p) => <PackRow key={p.id} p={p} onSave={savePack} onRemove={removePack} />)}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add a pack */}
      <div className="adm-card" style={{ maxWidth: 680 }}>
        <div className="adm-card-head"><h3>➕ Add a pack</h3></div>
        <div className="adm-price-grid">
          <label className="adm-label">Label</label>
          <input className="adm-input" value={newPack.label} onChange={(e) => setNewPack((n) => ({ ...n, label: e.target.value }))} placeholder="e.g. Popular" />
          <label className="adm-label">Coins</label>
          <input className="adm-input" type="number" value={newPack.coin_amount} onChange={(e) => setNewPack((n) => ({ ...n, coin_amount: e.target.value }))} />
          <label className="adm-label">Price ₹</label>
          <input className="adm-input" type="number" value={newPack.price_rupees} onChange={(e) => setNewPack((n) => ({ ...n, price_rupees: e.target.value }))} />
          <label className="adm-label">Was ₹ (optional)</label>
          <input className="adm-input" type="number" value={newPack.original_rupees} onChange={(e) => setNewPack((n) => ({ ...n, original_rupees: e.target.value }))} placeholder="strikethrough" />
          <label className="adm-label">Badge (optional)</label>
          <input className="adm-input" value={newPack.badge} onChange={(e) => setNewPack((n) => ({ ...n, badge: e.target.value }))} placeholder="e.g. BEST VALUE" />
        </div>
        {newPack.coin_amount && newPack.price_rupees ? (
          <p className="adm-mini-sub" style={{ marginTop: 8 }}>
            {(parseFloat(newPack.price_rupees) / parseInt(newPack.coin_amount, 10)).toFixed(2)} ₹/coin ·{' '}
            {((parseFloat(newPack.price_rupees) / parseInt(newPack.coin_amount, 10)) / COST_PER_COIN_INR).toFixed(1)}× cost
          </p>
        ) : null}
        <button className="adm-btn adm-btn-primary" onClick={addPack} disabled={creating} style={{ marginTop: 12 }}>{creating ? 'Adding…' : 'Add pack'}</button>
      </div>
    </AdminShell>
  );
}

function PackRow({ p, onSave, onRemove }) {
  const [d, setD] = useState({
    label: p.label || '', coin_amount: p.coin_amount, price_rupees: (p.price_cents / 100),
    original_rupees: p.original_price_cents ? p.original_price_cents / 100 : '', badge: p.badge || '',
  });
  const dirty = d.label !== (p.label || '') || Number(d.coin_amount) !== p.coin_amount ||
    Math.round(d.price_rupees * 100) !== p.price_cents ||
    (d.original_rupees ? Math.round(d.original_rupees * 100) : null) !== (p.original_price_cents || null) ||
    d.badge !== (p.badge || '');
  const perCoin = d.coin_amount > 0 ? (d.price_rupees / d.coin_amount) : 0;
  const markup = (perCoin / COST_PER_COIN_INR);

  const save = () => onSave(p.id, {
    label: d.label, coin_amount: parseInt(d.coin_amount, 10), price_cents: Math.round(d.price_rupees * 100),
    original_price_cents: d.original_rupees ? Math.round(d.original_rupees * 100) : null, badge: d.badge || null,
  });

  return (
    <tr className={p.active ? '' : 'adm-row-dim'}>
      <td><input className="adm-input adm-cell" value={d.label} onChange={(e) => setD((x) => ({ ...x, label: e.target.value }))} /></td>
      <td><input className="adm-input adm-cell" type="number" value={d.coin_amount} onChange={(e) => setD((x) => ({ ...x, coin_amount: e.target.value }))} style={{ width: 70 }} /></td>
      <td><input className="adm-input adm-cell" type="number" value={d.price_rupees} onChange={(e) => setD((x) => ({ ...x, price_rupees: e.target.value }))} style={{ width: 70 }} /></td>
      <td><input className="adm-input adm-cell" type="number" value={d.original_rupees} onChange={(e) => setD((x) => ({ ...x, original_rupees: e.target.value }))} style={{ width: 70 }} placeholder="—" /></td>
      <td><input className="adm-input adm-cell" value={d.badge} onChange={(e) => setD((x) => ({ ...x, badge: e.target.value }))} style={{ width: 100 }} /></td>
      <td className="adm-mini-sub">₹{perCoin.toFixed(2)}</td>
      <td><span className={'adm-badge ' + (markup >= 2.5 ? 'ok' : markup >= 2 ? 'warn' : 'danger')}>{markup.toFixed(1)}×</span></td>
      <td><button className={'adm-switch' + (p.active ? ' on' : '')} onClick={() => onSave(p.id, { active: !p.active })}><span /></button></td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <button className="adm-btn adm-btn-primary adm-btn-sm" disabled={!dirty} onClick={save}>Save</button>
        <button className="adm-btn adm-btn-sm" onClick={() => onRemove(p.id)} title="Deactivate">🗑</button>
      </td>
    </tr>
  );
}
