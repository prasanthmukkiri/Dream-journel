import React, { useEffect, useRef, useState } from 'react';
import { Coins, Gift, Image as ImageIcon, Clapperboard } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { smartBack } from '../utils/smartBack';
import { api } from '../lib/api';
import { useAuth } from '../auth.jsx';

// Load Razorpay checkout.js once.
let rzpPromise = null;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  if (rzpPromise) return rzpPromise;
  rzpPromise = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
  return rzpPromise;
}

const money = (cents, currency) => {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
  return `${sym}${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 0 })}`;
};

// Unit price so packs are easy to compare (e.g. "₹1.63 / coin").
const perCoin = (cents, coins, currency) => {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
  if (!coins) return '';
  return `${sym}${(cents / 100 / coins).toFixed(2)} / coin`;
};

export default function CoinStore() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const autoBought = useRef(false);
  const { user, setUser } = useAuth();
  const [packs, setPacks] = useState([]);
  const [balance, setBalance] = useState(null);
  const [txns, setTxns] = useState([]);
  const [txCursor, setTxCursor] = useState(null); // next page offset, null = no more
  const [txLoadingMore, setTxLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const syncCoins = (balance) => {
    setBalance(balance);
    setUser && setUser((p) => ({ ...p, coins: balance }));
    window.dispatchEvent(new CustomEvent('echo:coins', { detail: balance }));
    loadTxns();
  };
  const refreshBalance = () => api.wallet().then((w) => syncCoins(w.balance)).catch(() => {});

  const loadTxns = () => api.transactions(0)
    .then((t) => { setTxns(t.transactions || []); setTxCursor(t.nextCursor ?? null); })
    .catch(() => {});

  const loadMoreTxns = async () => {
    if (txCursor == null || txLoadingMore) return;
    setTxLoadingMore(true);
    try {
      const t = await api.transactions(txCursor);
      setTxns((p) => [...p, ...(t.transactions || [])]);
      setTxCursor(t.nextCursor ?? null);
    } catch { /* keep cursor for retry */ }
    finally { setTxLoadingMore(false); }
  };

  useEffect(() => {
    Promise.all([api.coinPacks().catch(() => ({ packs: [] })), api.wallet().catch(() => ({ balance: 0 }))])
      .then(([p, w]) => { setPacks(p.packs || []); setBalance(w.balance); })
      .finally(() => setLoading(false));
    loadTxns();
  }, []);

  const buy = async (pack) => {
    setBuying(pack.id);
    try {
      const ok = await loadRazorpay();
      if (!ok) { showToast('Could not load the payment window.'); return; }
      const order = await api.razorpayOrder(pack.id);
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: 'Hallune',
        description: `${order.coins} coins`,
        prefill: { email: user?.email || '', name: user?.full_name || user?.username || '' },
        theme: { color: '#7c3aed' },
        handler: async (resp) => {
          try {
            const v = await api.razorpayVerify({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
            });
            syncCoins(v.balance);
            showToast(`✨ ${order.coins} coins added!`);
          } catch { showToast('Payment done — syncing balance…'); refreshBalance(); }
        },
        modal: { ondismiss: () => setBuying('') },
      });
      rzp.on('payment.failed', () => showToast('Payment failed or cancelled.'));
      rzp.open();
    } catch (e) {
      showToast(e.status === 503 ? 'Payments are not available yet.' : (e.message || 'Could not start checkout.'));
    } finally { setBuying(''); }
  };

  // Arriving from the mobile app (/pay?...&pack=<id> → /coins?pack=<id>): open the
  // Razorpay window for that pack automatically, so the tap on the phone flows
  // straight into payment on the web. Runs once, after the packs have loaded.
  useEffect(() => {
    if (autoBought.current || loading) return;
    const wanted = params.get('pack');
    if (!wanted) return;
    const pack = packs.find((p) => String(p.id) === String(wanted));
    if (pack) { autoBought.current = true; buy(pack); }
  }, [loading, packs]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="coins">
      {toast ? <div className="pf-toast">{toast}</div> : null}
      <div className="editp-head">
        <button className="ep-back" onClick={() => smartBack(navigate, '/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>Coin Store</h1>
        <span style={{ width: 38 }} />
      </div>

      <div className="coin-balance">
        <div className="coin-balance-ico"><Coins size={22} strokeWidth={2} /></div>
        <div>
          <div className="coin-balance-lbl">Your balance</div>
          <div className="coin-balance-val">{balance == null ? '—' : balance.toLocaleString()} coins</div>
        </div>
      </div>

      <p className="dim" style={{ fontSize: 13, margin: '4px 2px 16px' }}>Coins power AI dream visuals — images and videos. Buy a pack to keep dreaming.</p>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : packs.length === 0 ? (
        <div className="state"><div><Coins size={40} strokeWidth={1.6} /></div><div>No coin packs available right now.</div></div>
      ) : (
        <div className="coin-packs">
          {packs.map((p) => (
            <div className={'coin-pack' + (p.badge ? ' featured' : '')} key={p.id}>
              {p.badge ? <div className="coin-pack-badge">{p.badge}</div> : null}
              {p.label ? <div className="coin-pack-name">{p.label}</div> : null}
              <div className="coin-pack-amt"><Coins size={16} strokeWidth={2.2} style={{ verticalAlign: -2, marginRight: 5 }} />{p.coin_amount.toLocaleString()}</div>
              <div className="coin-pack-lbl">coins</div>
              {p.original_price_cents && p.original_price_cents > p.price_cents ? (
                <div className="coin-pack-was">{money(p.original_price_cents, p.currency)}</div>
              ) : null}
              <div className="coin-pack-per">{perCoin(p.price_cents, p.coin_amount, p.currency)}</div>
              <button className="btn btn-primary coin-buy" disabled={buying === p.id} onClick={() => buy(p)}>
                {buying === p.id ? <span className="spinner" /> : money(p.price_cents, p.currency)}
              </button>
            </div>
          ))}
        </div>
      )}

      {txns.length > 0 ? (
        <>
          <div className="set-section" style={{ marginTop: 26 }}>RECENT ACTIVITY</div>
          <div className="txn-list">
            {txns.map((t) => {
              const credit = !String(t.type).startsWith('spend');
              const label = t.type === 'purchase' ? 'Coins purchased'
                : t.type === 'refund' ? 'Refund'
                : String(t.type).startsWith('spend') ? (t.metadata?.kind === 'video' ? 'AI dream video' : 'AI dream image')
                : t.type === 'signup_bonus' || t.type === 'bonus' ? 'Welcome bonus'
                : String(t.type).replace(/_/g, ' ');
              const Ico = t.type === 'purchase' ? Coins : credit ? Gift : (t.metadata?.kind === 'video' ? Clapperboard : ImageIcon);
              return (
                <div className="txn-row" key={t.id}>
                  <span className="txn-ico"><Ico size={16} strokeWidth={2} /></span>
                  <div className="txn-body">
                    <div className="txn-label">{label}</div>
                    <div className="txn-date">{new Date(t.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                  <div className={'txn-amt ' + (credit ? 'credit' : 'debit')}>{credit ? '+' : '−'}{Math.abs(t.amount)}</div>
                </div>
              );
            })}
          </div>
          {txCursor != null ? (
            <button className="btn btn-block" style={{ marginTop: 10 }} onClick={loadMoreTxns} disabled={txLoadingMore}>
              {txLoadingMore ? <span className="spinner" /> : 'Load more ↓'}
            </button>
          ) : null}
        </>
      ) : null}

      <p className="dim" style={{ fontSize: 11, textAlign: 'center', marginTop: 20 }}>Payments are processed securely by Razorpay. Coins are non-refundable.</p>
    </div>
  );
}
