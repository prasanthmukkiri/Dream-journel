import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { TopEntries } from '../components/TopShowcase.jsx';

export default function TopArchive() {
  const navigate = useNavigate();
  const [periods, setPeriods] = useState([]);
  const [selected, setSelected] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [error, setError] = useState(false);

  // A failed request must not render as an empty state — telling someone their
  // own data does not exist is worse than admitting the request failed.
  const load = useCallback(() => {
    setLoading(true); setError(false);
    api.topPeriods()
      .then((d) => {
        const withEntries = (d.periods || []).filter((p) => p.entry_count > 0);
        setPeriods(withEntries);
        if (withEntries[0]) setSelected(withEntries[0].key);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!selected) return;
    setLoadingPeriod(true);
    api.topPeriod(selected).then(setData).catch(() => setData(null)).finally(() => setLoadingPeriod(false));
  }, [selected]);

  return (
    <div className="top-archive">
      <div className="editp-head">
        <button className="ep-back" onClick={() => navigate('/')}>‹</button>
        <h1 className="page-title" style={{ fontSize: 22 }}>🏆 Past winners</h1>
        <span style={{ width: 38 }} />
      </div>

      {loading ? (
        <div className="state"><div className="spinner" /></div>
      ) : error ? (
        <div className="state"><div style={{ fontSize: 34 }}>😴</div><div>Couldn’t load past winners.</div><button className="btn" onClick={load}>Retry</button></div>
      ) : periods.length === 0 ? (
        <div className="state"><div style={{ fontSize: 40 }}>🏆</div><div>No archived periods yet.</div><div className="dim" style={{ fontSize: 13 }}>Finished 2-month windows will be frozen here.</div></div>
      ) : (
        <>
          <div className="ta-periods">
            {periods.map((p) => (
              <button key={p.key} className={'ta-chip' + (selected === p.key ? ' on' : '')} onClick={() => setSelected(p.key)}>
                {p.label}{p.status === 'live' ? ' · live' : ''}
              </button>
            ))}
          </div>
          {loadingPeriod ? <div className="state"><div className="spinner" /></div> : data ? <TopEntries data={data} /> : null}
        </>
      )}
    </div>
  );
}
