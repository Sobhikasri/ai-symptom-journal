import { useCallback, useEffect, useState } from 'react';
import { LogOut, Download, Activity, Zap, Brain } from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from 'recharts';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import SymptomForm from './SymptomForm';
import VitalsForm from './VitalsForm';
import Insights from './Insights';
import { MessageSquare } from 'lucide-react';
import Chat from './Chat';

const NAV = [
  { key: 'overview',  label: 'Overview',  icon: Activity },
  { key: 'log',       label: 'Log Entry', icon: Brain },
  { key: 'insights',  label: 'Insights',  icon: Zap },
  { key: 'chat',      label: 'AI Chat',   icon: MessageSquare },
];

function Toast({ msg, type, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3000);
    return () => clearTimeout(t);
  }, [onDone]);

  return <div className={`toast ${type}`}>{msg}</div>;
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)',
      borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
      <div style={{ color: 'var(--muted)', marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ color: p.color }}>
          {p.name}: <b>{p.value}</b>
        </div>
      ))}
    </div>
  );
};

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [tab, setTab]     = useState('overview');
  const [history, setHistory] = useState([]);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'ok') => setToast({ msg, type }), []);

  const fetchHistory = useCallback(async () => {
    try {
      const { data } = await api.get('/history');
      setHistory(data);
    } catch {
      showToast('Failed to refresh history', 'err');
    }
  }, [showToast]);

  useEffect(() => {
    let active = true;
    const loadHistory = async () => {
      try {
        const { data } = await api.get('/history');
        if (active) setHistory(data);
      } catch {
        if (active) showToast('Failed to refresh history', 'err');
      }
    };
    loadHistory();
    return () => { active = false; };
  }, [showToast]);

  const downloadPDF = async () => {
  try {
    const res = await api.get('/export/pdf', {
      responseType: 'blob'
    });

    const blob = new Blob([res.data], {
      type: 'application/pdf'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = 'health_report.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);

    showToast('PDF downloaded successfully', 'ok');
  } catch (error) {
    console.error('PDF export error:', error);

    showToast('PDF export failed. Please try again.', 'err');
  }
};

  // ── Stats ────────────────────────────────────────────────────────────────
  const avg = key => history.length
    ? (history.reduce((s, l) => s + (l[key] || 0), 0) / history.length).toFixed(1) : '—';

  const stats = [
    { label: 'Avg Mood',    value: avg('mood'),         unit: '/10', icon: '😊', color: '#2dd4bf' },
    { label: 'Avg Sleep',   value: avg('sleep_hours'),  unit: 'h',   icon: '💤', color: '#818cf8' },
    { label: 'Avg Stress',  value: avg('stress_level'), unit: '/10', icon: '😤', color: '#fbbf24' },
    { label: 'Avg Energy',  value: avg('energy_level'), unit: '/10', icon: '⚡', color: '#34d399' },
  ];

  // ── Chart data ───────────────────────────────────────────────────────────
  const chartData = history.slice(-14).map(l => ({
    date: new Date(l.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric' }),
    Mood: l.mood, Sleep: l.sleep_hours, Stress: l.stress_level, Energy: l.energy_level
  }));

  const radarData = [
    { subject: 'Mood',    A: +avg('mood') },
    { subject: 'Sleep',   A: Math.min(+avg('sleep_hours'), 10) },
    { subject: 'Energy',  A: +avg('energy_level') },
    { subject: 'Stress',  A: 10 - +avg('stress_level') }, // invert stress
  ];

  return (
    <div className="dash-layout">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon"><Activity size={16} /></div>
          <span>PulseJournal</span>
        </div>

        {NAV.map(({ key, label, icon: Icon }) => (
          <button key={key} className={`nav-item ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}>
            <Icon size={16} />{label}
          </button>
        ))}

        <div className="sidebar-bottom">
          <div style={{ padding: '12px', borderTop: '1px solid var(--border)', marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{user?.name}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{history.length} entries</div>
          </div>
          <button className="nav-item" onClick={logout}>
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="dash-main">
        {/* Header */}
        <div className="dash-header">
          <div>
            <h1>
              {tab === 'overview' && 'Health Overview'}
              {tab === 'log'      && 'Log Entry'}
              {tab === 'insights' && 'AI Insights'}
              {tab === 'chat'     && 'AI Chat'}
              
            </h1>
            <p>
              {tab === 'overview' && `Last ${Math.min(history.length, 14)} entries visualized`}
              {tab === 'log'      && 'Record your daily symptoms and vitals'}
              {tab === 'insights' && 'ML-powered anomaly detection'}
              {tab === 'chat'     && 'Ask questions about your health data'}
            </p>
          </div>
          <div className="header-actions">
            <button className="btn btn-outline" onClick={downloadPDF} style={{ fontSize: 13 }}>
              <Download size={15} /> Export PDF
            </button>
          </div>
        </div>

        {/* ── OVERVIEW TAB ── */}
        {tab === 'overview' && (
          <>
            {/* Stats */}
            <div className="stats-row">
              {stats.map(({ label, value, unit, icon, color }) => (
                <div className="stat-card" key={label}
                  style={{ borderTop: `3px solid ${color}` }}>
                  <div className="stat-label">{icon} {label}</div>
                  <div className="stat-value" style={{ color }}>{value}<span style={{ fontSize: 14, color: 'var(--muted)' }}>{unit}</span></div>
                  <div className="stat-sub">{history.length} readings</div>
                </div>
              ))}
            </div>

            {/* Charts */}
            <div className="chart-grid">
              {/* Line chart */}
              <div className="card">
                <div className="card-title">Trends (last 14 days)</div>
                {chartData.length === 0
                  ? <div style={{ color: 'var(--muted)', fontSize: 13, textAlign: 'center', padding: '32px 0' }}>No data yet — log some symptoms!</div>
                  : (
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={chartData}>
                        <XAxis dataKey="date" tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis domain={[0, 12]} tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <Tooltip content={<CustomTooltip />} />
                        {[['Mood','#2dd4bf'],['Sleep','#818cf8'],['Stress','#fbbf24'],['Energy','#34d399']].map(([k,c]) => (
                          <Line key={k} type="monotone" dataKey={k} stroke={c}
                            strokeWidth={2} dot={false} />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  )}
              </div>

              {/* Radar chart */}
              <div className="card">
                <div className="card-title">Wellness Profile</div>
                {history.length === 0
                  ? <div style={{ color: 'var(--muted)', fontSize: 13, textAlign: 'center', padding: '32px 0' }}>No data yet</div>
                  : (
                    <ResponsiveContainer width="100%" height={220}>
                      <RadarChart data={radarData}>
                        <PolarGrid stroke="#30363d" />
                        <PolarAngleAxis dataKey="subject" tick={{ fill: '#8b949e', fontSize: 11 }} />
                        <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                        <Radar dataKey="A" stroke="#2dd4bf" fill="#2dd4bf" fillOpacity={0.18} strokeWidth={2} />
                      </RadarChart>
                    </ResponsiveContainer>
                  )}
              </div>
            </div>

            {/* Recent log table */}
            <div className="card">
              <div className="card-title">Recent Entries</div>
              {history.length === 0
                ? <div style={{ color: 'var(--muted)', fontSize: 14, textAlign: 'center', padding: '24px 0' }}>No entries yet</div>
                : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ color: 'var(--muted)', textAlign: 'left' }}>
                          {['Date','Mood','Sleep','Stress','Energy','Notes'].map(h => (
                            <th key={h} style={{ padding: '8px 12px', fontWeight: 500 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...history].reverse().slice(0, 10).map(log => (
                          <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }}>
                            <td style={{ padding: '10px 12px', color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                              {new Date(log.created_at).toLocaleDateString()}
                            </td>
                            <td style={{ padding: '10px 12px' }}><span className="chip chip-ok">{log.mood}/10</span></td>
                            <td style={{ padding: '10px 12px' }}>{log.sleep_hours}h</td>
                            <td style={{ padding: '10px 12px' }}>{log.stress_level}/10</td>
                            <td style={{ padding: '10px 12px' }}>{log.energy_level}/10</td>
                            <td style={{ padding: '10px 12px', color: 'var(--text-sub)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {log.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
          </>
        )}

        {/* ── LOG TAB ── */}
        {tab === 'log' && (
          <div className="form-grid">
            <SymptomForm onToast={showToast} onSaved={fetchHistory} />
            <VitalsForm  onToast={showToast} />
          </div>
        )}

        {/* ── INSIGHTS TAB ── */}
        {tab === 'insights' && (
          <Insights onToast={showToast} />
        )}
        {/* ── CHAT TAB ── */}
{tab === 'chat' && (
  <Chat />
)}
      </main>

      {toast && (
        <Toast msg={toast.msg} type={toast.type} onDone={() => setToast(null)} />
      )}
    </div>
  );
}