import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const FAQS = [
  { q: 'How do I create a dream?', a: 'Tap the mic button in the tab bar. Speak or type your dream, and Hallune transcribes it and generates a surreal AI visual. Choose whether to share it publicly or keep it private.' },
  { q: 'What are coins for?', a: 'Coins pay for AI generation. Image-only dreams have a free daily quota; videos and extra generations use coins. You can buy coins from the Coin Store, and new accounts start with a small balance.' },
  { q: 'How does dream matching work?', a: 'When you post a public dream, Hallune compares its symbols with other dreamers. If you share a strong overlap (85%+), you both get matched and notified. Open Messages → Dream matches to see them and start chatting.' },
  { q: 'Who can message me?', a: "Anyone can send you a message request, which appears under Messages → Requests. You choose to Accept or Decline. People you've matched with can message you directly." },
  { q: 'How do I block or report someone?', a: 'Open a chat, tap the ⋮ menu in the top-right, and choose Block or Report. Blocked users can no longer message you, and reports go to our moderation team.' },
  { q: 'Are my private dreams visible to others?', a: 'No. Private dreams are only visible to you. Only dreams you explicitly post publicly appear in the feed, on the map, or in matching. You control this per dream and in Settings → Public Settings.' },
  { q: 'Can I make a dream anonymous?', a: 'Yes — when posting, toggle Anonymous. Your username, avatar, and identity are never shown on anonymous posts or comments.' },
  { q: 'How do I delete my account?', a: 'Settings → Help & Support → Delete Account. This permanently removes your dreams, messages, and all associated data. It cannot be undone.' },
  { q: 'Why didn’t my push notification arrive?', a: 'Make sure notifications are enabled in Settings → Notifications and in your device’s system settings. Muted conversations won’t push. On some browsers you must also grant the notification permission when first prompted.' },
];

function FaqItem({ item }) {
  const [open, setOpen] = useState(false);
  return (
    <button className="faq-item" onClick={() => setOpen((o) => !o)}>
      <div className="faq-q">
        <span>{item.q}</span>
        <span className="faq-caret">{open ? '⌃' : '⌄'}</span>
      </div>
      {open ? <div className="faq-a">{item.a}</div> : null}
    </button>
  );
}

export default function Faq() {
  const navigate = useNavigate();
  return (
    <div className="settings">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/help')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>FAQs</h1>
        <span style={{ width: 38 }} />
      </div>
      <div style={{ marginTop: 8 }}>
        {FAQS.map((f, i) => <FaqItem key={i} item={f} />)}
      </div>
    </div>
  );
}
