import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    setError(''); setLoading(true);
    try {
      await register(form.name, form.email, form.password);
      navigate('/dashboard');
    } catch (e) {
      setError(e.response?.data?.detail || 'Registration failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-box">
        <div className="auth-logo">
          <div className="auth-logo-icon"><Activity size={18} /></div>
          <span>PulseJournal</span>
        </div>
        <div className="auth-title">Create account</div>
        <div className="auth-sub">Start tracking your health today</div>

        {error && <div className="auth-error">{error}</div>}

        <div className="auth-form">
          {[['name','Name','John Doe'],['email','Email','you@example.com'],['password','Password','']].map(([k,label,ph]) => (
            <div className="field" key={k}>
              <label>{label}</label>
              <input type={k === 'password' ? 'password' : 'text'}
                value={form[k]} onChange={set(k)} placeholder={ph} />
            </div>
          ))}
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}
            onClick={submit} disabled={loading}>
            {loading ? 'Creating account…' : 'Get started'}
          </button>
        </div>

        <div className="auth-link">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </div>
    </div>
  );
}