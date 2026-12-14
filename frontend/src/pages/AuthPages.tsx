import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles, ArrowLeft, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';

const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <div className="min-h-screen bg-[#060a09] emerald-grid-bg flex flex-col justify-center py-12 px-4 sm:px-6">
    <div className="max-w-md w-full mx-auto">
      <Link to="/" className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-emerald-300 mb-6">
        <ArrowLeft className="w-4 h-4" /> Back to FINORA AI
      </Link>
      <div className="glass-panel-gold rounded-3xl p-7 sm:p-8">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-gold-500 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-white">{title}</h1>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  </div>
);

export const SignUpPage: React.FC = () => {
  const { signup } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    username: '',
    password: '',
    confirm_password: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirm_password) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    if (form.password.length < 8 || !/[a-zA-Z]/.test(form.password) || !/\d/.test(form.password)) {
      showToast('Password must be 8+ characters with at least one letter and one number.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await signup(form);
      showToast('Isolated FINORA AI workspace created!', 'success');
      navigate('/dashboard');
    } catch (err: any) {
      showToast(err.message || 'Sign up failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Create FINORA Account" subtitle="Private, isolated financial digital twin workspace">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Full Name</label>
          <input
            required
            type="text"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Aarav Sharma"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Email</label>
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="aarav@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Username</label>
          <input
            required
            type="text"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="aarav_fin"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Password</label>
            <input
              required
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="8+ chars, 1 digit"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Confirm Password</label>
            <input
              required
              type="password"
              value={form.confirm_password}
              onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
              placeholder="Repeat password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-gold-500 text-slate-950 font-bold text-sm mt-2 disabled:opacity-50"
        >
          {submitting ? 'Creating Workspace...' : 'Create Secure Account'}
        </button>
        <p className="text-xs text-center text-slate-400 pt-2">
          Already registered?{' '}
          <Link to="/login" className="text-emerald-300 hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
};

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      showToast('Authenticated successfully.', 'success');
      navigate('/dashboard');
    } catch (err: any) {
      showToast(err.message || 'Invalid credentials', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Sign In to FINORA" subtitle="Access your encrypted financial intelligence twin">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Email or Username</label>
          <input
            required
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="you@example.com or username"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Password</label>
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div className="flex justify-between text-xs">
          <Link to="/forgot-password" className="text-gold-300 hover:underline">
            Forgot password?
          </Link>
          <Link to="/reset-password" className="text-slate-400 hover:text-white">
            Have a reset token?
          </Link>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm disabled:opacity-50"
        >
          {submitting ? 'Signing In...' : 'Login'}
        </button>
        <p className="text-xs text-center text-slate-400 pt-1">
          New to FINORA AI?{' '}
          <Link to="/signup" className="text-emerald-300 hover:underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthShell>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [response, setResponse] = useState<{ email_sent: boolean; smtp_configured: boolean; message: string } | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post<{ email_sent: boolean; smtp_configured: boolean; message: string }>(
        '/api/auth/forgot-password',
        { email }
      );
      setResponse(res);
      showToast(res.email_sent ? 'Reset instructions sent.' : 'SMTP not configured — no email sent.', res.email_sent ? 'success' : 'warning');
    } catch (err: any) {
      showToast(err.message || 'Request failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Forgot Password" subtitle="Request a password reset token">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Registered Email</label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm disabled:opacity-50"
        >
          {submitting ? 'Checking Email Service...' : 'Request Reset'}
        </button>
      </form>

      {response && (
        <div
          className={`mt-4 rounded-xl p-3.5 text-xs border flex items-start gap-2.5 ${
            response.email_sent
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          {response.email_sent ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{response.message}</span>
        </div>
      )}

      <div className="mt-4 text-xs text-center">
        <Link to="/reset-password" className="text-gold-300 hover:underline">
          Proceed to Reset Password with Token
        </Link>
      </div>
    </AuthShell>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ token: '', new_password: '', confirm_password: '' });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.new_password !== form.confirm_password) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/auth/reset-password', form);
      showToast('Password updated! Please log in.', 'success');
      navigate('/login');
    } catch (err: any) {
      showToast(err.message || 'Failed to reset password', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Reset Password" subtitle="Set a new secure password using your reset token">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Reset Token</label>
          <input
            required
            type="text"
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
            placeholder="Paste reset token"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">New Password</label>
          <input
            required
            type="password"
            value={form.new_password}
            onChange={(e) => setForm({ ...form, new_password: e.target.value })}
            placeholder="8+ chars, 1 digit"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Confirm New Password</label>
          <input
            required
            type="password"
            value={form.confirm_password}
            onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
            placeholder="Repeat password"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm disabled:opacity-50"
        >
          {submitting ? 'Resetting...' : 'Update Password'}
        </button>
      </form>
    </AuthShell>
  );
};
