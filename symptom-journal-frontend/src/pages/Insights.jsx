import { useEffect, useState } from 'react';
import {  CheckCircle } from 'lucide-react';
import api from '../api/axios';

export default function Insights({ onToast }) {
  const [flags, setFlags]       = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult]     = useState(null);

  const loadFlags = async () => {
    const { data } = await api.get('/flags');
    setFlags(data);
  };

  useEffect(() => {
  const fetchFlags = async () => {
    const { data } = await api.get('/flags');
    setFlags(data);
  };

  fetchFlags();
}, []);

  const runAnalysis = async () => {
    setAnalyzing(true); setResult(null);
    try {
      const { data } = await api.post('/analyze');
      setResult(data);
      await loadFlags();
      onToast(`Analysis done — ${data.anomalies_found} flag(s) found`, 'ok');
    } catch {
      onToast('Analysis failed', 'err');
    } finally { setAnalyzing(false); }
  };

  return (
    <div className="card" style={{ height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="card-title" style={{ marginBottom: 0 }}>AI Insights</div>
        <button className="btn btn-ghost" style={{ fontSize: 13, padding: '7px 14px' }}
          onClick={runAnalysis} disabled={analyzing}>
          {analyzing ? '⏳ Analyzing…' : '🔍 Run Analysis'}
        </button>
      </div>

      {result && (
        <div style={{ marginBottom: 16, padding: '10px 14px',
          background: result.anomalies_found > 0 ? 'rgba(251,191,36,.08)' : 'rgba(45,212,191,.08)',
          border: `1px solid ${result.anomalies_found > 0 ? 'rgba(251,191,36,.3)' : 'rgba(45,212,191,.3)'}`,
          borderRadius: 8, fontSize: 13 }}>
          {result.anomalies_found > 0
            ? `⚠️ ${result.anomalies_found} anomal${result.anomalies_found === 1 ? 'y' : 'ies'} detected`
            : '✅ No anomalies found — looking healthy!'}
        </div>
      )}

      {flags.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--muted)', fontSize: 14 }}>
          <CheckCircle size={28} style={{ marginBottom: 8, color: 'var(--teal)' }} />
          <div>No flags yet. Run analysis after 7+ entries.</div>
        </div>
      ) : (
        <div>
          {flags.map((f, i) => (
            <div key={i} className="flag-item">
              <div className="flag-dot" />
              <div>
                <div className="flag-feature">{f.feature.replace('_', ' ')}</div>
                <div className="flag-desc">{f.description}</div>
                <div className="flag-date">{new Date(f.flagged_at).toLocaleString()}</div>
              </div>
              <div style={{ marginLeft: 'auto' }}>
                <span className="chip chip-warn" style={{ fontSize: 11 }}>
                  {f.score.toFixed(3)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}