import { useState } from 'react';
import api from '../api/axios';

const SLIDERS = [
  { key: 'mood',         label: 'Mood',         emoji: '😊' },
  { key: 'sleep_hours',  label: 'Sleep hours',  emoji: '💤', min: 0, max: 12, step: 0.5 },
  { key: 'stress_level', label: 'Stress',        emoji: '😤' },
  { key: 'energy_level', label: 'Energy',        emoji: '⚡' },
];

export default function SymptomForm({ onToast, onSaved }) {
  const [vals, setVals] = useState({ mood: 5, sleep_hours: 7, stress_level: 3, energy_level: 6 });
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [severity, setSeverity] = useState(null);

  const set = k => e => setVals(v => ({ ...v, [k]: +e.target.value }));

  const submit = async () => {
    setLoading(true);
    try {
      const { data } = await api.post('/log', { ...vals, notes });
      setSeverity(data.note_severity);
      setNotes('');
      onToast('Symptom logged ✓', 'ok');
      await onSaved?.();
    } catch {
      onToast('Failed to log symptom', 'err');
    } finally { setLoading(false); }
  };

  const severityColor = { severe: '#f87171', moderate: '#fbbf24', mild: '#2dd4bf', normal: '#8b949e', none: '#8b949e' };

  return (
    <div className="card">
      <div className="card-title">Log Symptoms</div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {SLIDERS.map(({ key, label, emoji, min = 1, max = 10, step = 1 }) => (
          <div key={key} className="field">
            <label>{emoji} {label}</label>
            <div className="slider-row">
              <input type="range" min={min} max={max} step={step}
                value={vals[key]} onChange={set(key)} />
              <span className="slider-val">{vals[key]}</span>
            </div>
          </div>
        ))}

        <div className="field">
          <label>📝 Notes (optional)</label>
          <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)}
            placeholder="How are you feeling today?" style={{ resize: 'vertical' }} />
        </div>

        {severity && (
          <div style={{ fontSize: 13, color: severityColor[severity.level] }}>
            Note severity: <b>{severity.level}</b>
            {severity.keywords?.length > 0 && ` · "${severity.keywords[0]}"`}
          </div>
        )}

        <button className="btn btn-primary" onClick={submit} disabled={loading}
          style={{ alignSelf: 'flex-start' }}>
          {loading ? 'Saving…' : 'Save entry'}
        </button>
      </div>
    </div>
  );
}