import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Mail, User as UserIcon, Phone, Building2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email, password);
      if (user.role === 'admin') navigate('/dashboard/admin');
      else if (user.role === 'owner') navigate('/dashboard/owner');
      else navigate('/dashboard/player');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#1A4D33] px-4 pb-16 pt-28">
      <div className="w-full max-w-md rounded-3xl border border-white/60 bg-white/95 p-8 shadow-2xl backdrop-blur-xl">
        <h1 className="font-display text-3xl font-bold uppercase text-[#172A36]">Welcome Back</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in to manage bookings, teams, or grounds.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Email Address</label>
            <div className="mt-1 flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
              <Mail className="h-4 w-4 text-[#49A7D9]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Password</label>
            <div className="mt-1 flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
              <Lock className="h-4 w-4 text-[#49A7D9]" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
              />
            </div>
          </div>

          {error && <p className="rounded-2xl bg-rose-100 px-3.5 py-2 text-xs font-medium text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#DFFF00] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-md hover:bg-[#eaff4d] disabled:opacity-50"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Demo Accounts (Pass: Playora@123)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              { label: 'Player', email: 'player@playora.app' },
              { label: 'Ground Owner', email: 'owner@playora.app' },
              { label: 'Admin', email: 'admin@playora.app' },
            ].map((d) => (
              <button
                key={d.email}
                type="button"
                onClick={() => {
                  setEmail(d.email);
                  setPassword('Playora@123');
                }}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-[#172A36] hover:border-[#23833D] hover:text-[#23833D]"
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between text-xs text-slate-500">
          <Link to="/forgot-password" className="hover:text-[#176B9B]">Forgot password?</Link>
          <Link to="/register" className="font-bold text-[#23833D] hover:underline">Create account</Link>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const { register } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState<'player' | 'owner'>(
    searchParams.get('role') === 'owner' ? 'owner' : 'player'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register({
        email,
        full_name: fullName,
        phone,
        password,
        role,
        business_name: role === 'owner' ? businessName : undefined,
      });
      navigate(role === 'owner' ? '/dashboard/owner' : '/dashboard/player');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#1A4D33] px-4 pb-16 pt-28">
      <div className="w-full max-w-lg rounded-3xl border border-white/60 bg-white/95 p-8 shadow-2xl backdrop-blur-xl">
        <h1 className="font-display text-3xl font-bold uppercase text-[#172A36]">Join PLAYORA</h1>
        <p className="mt-1 text-sm text-slate-500">Create your Player or Ground Owner account</p>

        <div className="mt-5 grid grid-cols-2 gap-2 rounded-full bg-[#F3F9F5] p-1">
          <button
            type="button"
            onClick={() => setRole('player')}
            className={`rounded-full py-2 text-xs font-bold transition ${
              role === 'player' ? 'bg-[#23833D] text-white' : 'text-slate-500'
            }`}
          >
            Player / Customer
          </button>
          <button
            type="button"
            onClick={() => setRole('owner')}
            className={`rounded-full py-2 text-xs font-bold transition ${
              role === 'owner' ? 'bg-[#23833D] text-white' : 'text-slate-500'
            }`}
          >
            Ground Owner
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
            <UserIcon className="h-4 w-4 text-[#49A7D9]" />
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name"
              className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
            <Mail className="h-4 w-4 text-[#49A7D9]" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
            <Phone className="h-4 w-4 text-[#49A7D9]" />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
            />
          </div>
          {role === 'owner' && (
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
              <Building2 className="h-4 w-4 text-[#49A7D9]" />
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Sports Arena / Business Name"
                className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
              />
            </div>
          )}
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5">
            <Lock className="h-4 w-4 text-[#49A7D9]" />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 characters)"
              className="w-full bg-transparent text-sm text-[#172A36] focus:outline-none"
            />
          </div>

          {error && <p className="rounded-2xl bg-rose-100 px-3.5 py-2 text-xs text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#DFFF00] py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-md hover:bg-[#eaff4d]"
          >
            {loading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Already have an account?{' '}
          <Link to="/login" className="font-bold text-[#23833D] hover:underline">Sign In</Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [msg, setMsg] = useState('');

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    if (res.dev_reset_token) {
      setToken(res.dev_reset_token);
      setMsg(`SMTP not configured in local dev. Reset token generated: ${res.dev_reset_token}`);
    } else {
      setMsg(res.message);
    }
    setStep('reset');
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password: newPassword }),
    });
    setMsg(res.message);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#1A4D33] px-4 pb-16 pt-28">
      <div className="w-full max-w-md rounded-3xl border border-white/60 bg-white/95 p-8 shadow-2xl">
        <h1 className="font-display text-2xl font-bold uppercase text-[#172A36]">Reset Password</h1>
        {msg && <p className="mt-3 rounded-2xl bg-[#23833D]/15 p-3 text-xs font-medium text-[#23833D]">{msg}</p>}
        {step === 'request' ? (
          <form onSubmit={handleRequest} className="mt-5 space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your account email"
              className="w-full rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
            />
            <button type="submit" className="w-full rounded-full bg-[#DFFF00] py-3 text-xs font-extrabold uppercase text-[#172A36]">
              Send Reset Token
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="mt-5 space-y-4">
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Reset Token"
              className="w-full rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New Password"
              className="w-full rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
            />
            <button type="submit" className="w-full rounded-full bg-[#DFFF00] py-3 text-xs font-extrabold uppercase text-[#172A36]">
              Update Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
