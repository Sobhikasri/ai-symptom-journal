import { useState } from 'react';
import api from '../api/axios';

const FIELDS = [
  { key: 'heart_rate',         label: '❤️ Heart Rate (bpm)',    ph: '72',  min: 30, max: 250, step: 1,   integer: true },
  { key: 'blood_pressure_sys', label: '🩺 Systolic BP (mmHg)',  ph: '120', min: 50, max: 300, step: 1,   integer: true },
  { key: 'blood_pressure_dia', label: '🩺 Diastolic BP (mmHg)', ph: '80',  min: 30, max: 200, step: 1,   integer: true },
  { key: 'weight',             label: '⚖️ Weight (kg)',           ph: '68',  min: 1,  max: 500, step: 0.1, integer: false },
];

function validateVitals(form) {
  const parsed = {};

  for (const { key, label, min, max, integer } of FIELDS) {
    const raw = String(form[key] ?? '').trim();
    if (!raw) {
      return { error: `Please enter ${label}` };
    }

    const num = Number(raw);
    if (!Number.isFinite(num)) {
      return { error: `${label} must be a valid number` };
    }
    if (integer && !Number.isInteger(num)) {
      return { error: `${label} must be a whole number` };
    }
    if (num < min || num > max) {
      return { error: `${label} must be between ${min} and ${max}` };
    }

    parsed[key] = num;
  }

  if (parsed.blood_pressure_sys <= parsed.blood_pressure_dia) {
    return { error: 'Systolic BP must be greater than Diastolic BP' };
  }

  return { data: parsed };
}

export default function VitalsForm({ onToast }) {
  const [form, setForm] = useState({ heart_rate: '', blood_pressure_sys: '', blood_pressure_dia: '', weight: '' });
  const [loading, setLoading] = useState(false);

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    const { data, error } = validateVitals(form);
    if (error) {
      onToast(error, 'err');
      return;
    }

    setLoading(true);
    try {
      await api.post('/vitals', data);
      setForm({ heart_rate: '', blood_pressure_sys: '', blood_pressure_dia: '', weight: '' });
      onToast('Vitals saved ✓', 'ok');
    } catch (err) {
      const detail = err.response?.data?.detail;
      const message = Array.isArray(detail) ? detail[0]?.msg : detail;
      onToast(message || 'Failed to save vitals', 'err');
    } finally { setLoading(false); }
  };

  return (
    <div className="card">
      <div className="card-title">Log Vitals</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {FIELDS.map(({ key, label, ph, min, max, step }) => (
          <div className="field" key={key}>
            <label>{label}</label>
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              required
              value={form[key]}
              onChange={set(key)}
              placeholder={ph}
            />
          </div>
        ))}
      </div>
      <button className="btn btn-primary" onClick={submit} disabled={loading}
        style={{ marginTop: 20 }}>
        {loading ? 'Saving…' : 'Save vitals'}
      </button>
    </div>
  );
}