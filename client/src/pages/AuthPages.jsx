import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.js';
import { PHONE_PATTERN } from '../utils/format.js';

export function AuthPage({ mode = 'login' }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const params = new URLSearchParams(useLocation().search);

  useEffect(() => {
    api.get('/auth/csrf').catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'register') {
      if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
        return setError('Password must be at least 8 characters and include at least one letter and one number.');
      }
      if (form.password !== form.confirm) {
        return setError('Passwords do not match.');
      }
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        mode === 'register'
          ? { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password }
          : { email: form.email.trim(), password: form.password };

      const res = await api.post(endpoint, payload);
      setUser(res.data.data);

      // Only redirect to safe relative paths inside this site
      const next = params.get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/';
      navigate(safeNext);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to continue.');
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'forgot') {
    return (
      <div className="auth-page">
        <form
          className="auth-card"
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            setSubmitting(true);
            try {
              await api.post('/auth/forgot-password', { email: form.email.trim() });
              setSent(true);
            } catch (err) {
              setError(err.response?.data?.error?.message || 'Unable to send reset instructions.');
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <h1>Reset password</h1>
          {sent ? (
            <>
              <p>If an account exists, reset instructions have been sent.</p>
              <Link className="btn btn-outline" to="/login">
                Back to log in
              </Link>
            </>
          ) : (
            <>
              <input
                className="field"
                aria-label="Email address"
                type="email"
                placeholder="Email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
              {error && (
                <p className="error-text" role="alert">
                  {error}
                </p>
              )}
              <button className="btn btn-primary" disabled={submitting} style={{ width: '100%', marginTop: 16 }}>
                {submitting ? 'Sending…' : 'Send reset link'}
              </button>
              <div style={{ marginTop: 16, fontSize: 14 }}>
                <Link to="/login">Back to log in</Link>
              </div>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1>{mode === 'register' ? 'Create an account' : 'Welcome back'}</h1>
        {mode === 'register' && (
          <>
            <input
              className="field"
              aria-label="Full name"
              placeholder="Full name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <input
              className="field"
              aria-label="Indian mobile number"
              style={{ marginTop: 8 }}
              type="tel"
              placeholder="Phone (+91 10-digit)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              pattern={PHONE_PATTERN}
              title="Enter a valid 10-digit Indian mobile number, optionally prefixed by +91"
              required
            />
          </>
        )}
        <input
          className="field"
          aria-label="Email address"
          style={{ marginTop: 8 }}
          type="email"
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
        <input
          className="field"
          aria-label="Password"
          style={{ marginTop: 8 }}
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
        />
        {mode === 'register' && (
          <>
            <p className="card-meta" style={{ margin: '6px 0' }}>
              Use at least 8 characters, including a letter and a number.
            </p>
            <input
              className="field"
              aria-label="Confirm password"
              style={{ marginTop: 8 }}
              type="password"
              placeholder="Confirm password"
              value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              required
            />
          </>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary" disabled={submitting} style={{ width: '100%', marginTop: 16 }}>
          {submitting ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Log in'}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16, fontSize: 14 }}>
          <Link to="/forgot-password">Forgot password?</Link>
          {mode === 'register' ? <Link to="/login">Already have an account? Log in</Link> : <Link to="/register">Create account</Link>}
        </div>
      </form>
    </div>
  );
}

export function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const params = new URLSearchParams(useLocation().search);
  const token = params.get('token');

  useEffect(() => {
    api.get('/auth/csrf').catch(() => {});
  }, []);

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    if (!token) return setError('Missing reset token. Please use the link from your reset email.');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return setError('Password must be at least 8 characters and include at least one letter and one number.');
    }
    if (password !== confirm) return setError('Passwords do not match.');

    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      setMessage('Password reset successfully.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleReset}>
        <h1>Choose a new password</h1>
        {message ? (
          <>
            <p>{message}</p>
            <Link className="btn btn-primary" to="/login">
              Log in
            </Link>
          </>
        ) : (
          <>
            <input
              className="field"
              aria-label="New password"
              type="password"
              placeholder="New password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <p className="card-meta" style={{ margin: '6px 0' }}>
              Use at least 8 characters, including a letter and a number.
            </p>
            <input
              className="field"
              aria-label="Confirm new password"
              style={{ marginTop: 8 }}
              type="password"
              placeholder="Confirm new password"
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-primary" disabled={submitting} style={{ width: '100%', marginTop: 16 }}>
              {submitting ? 'Resetting…' : 'Reset password'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
