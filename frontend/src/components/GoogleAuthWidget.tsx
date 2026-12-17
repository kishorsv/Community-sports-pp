import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { User } from '../types';

declare global {
  interface Window {
    google?: any;
  }
}

interface AuthProvidersInfo {
  firebase_enabled?: boolean;
  firebase_project_id?: string | null;
  google_enabled: boolean;
  google_client_id: string | null;
  database_type: 'postgresql' | 'sqlite';
  persistent_database: boolean;
}

interface PendingConsent {
  mode: 'firebase' | 'gis';
  id_token?: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
}

function GoogleLogo({ dim = false }: { dim?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-4 w-4 ${dim ? 'opacity-65' : ''}`}>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export default function GoogleAuthWidget({
  defaultRole = 'player',
  onSuccess,
}: {
  defaultRole?: 'player' | 'owner';
  onSuccess: (user: User) => void;
}) {
  const {
    firebaseEnabled,
    startFirebaseGoogleSignIn,
    completeFirebaseGoogleSignup,
    cancelPendingGoogleSignup,
    googleAuth,
  } = useAuth();
  const btnContainerRef = useRef<HTMLDivElement | null>(null);

  const [providers, setProviders] = useState<AuthProvidersInfo | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [pendingConsent, setPendingConsent] = useState<PendingConsent | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [role, setRole] = useState<'player' | 'owner'>(defaultRole);
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    setRole(defaultRole);
  }, [defaultRole]);

  useEffect(() => {
    apiFetch<AuthProvidersInfo>('/auth/providers')
      .then(setProviders)
      .catch(() => {});
  }, []);

  const gisClientId =
    !firebaseEnabled
      ? (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim() || providers?.google_client_id || ''
      : '';

  // Load Google Identity Services only as fallback when Firebase is not configured
  useEffect(() => {
    if (firebaseEnabled || !gisClientId || !btnContainerRef.current) return;

    let cancelled = false;
    const initGsi = () => {
      if (cancelled || !window.google?.accounts?.id || !btnContainerRef.current) return;
      btnContainerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: gisClientId,
        callback: async (response: { credential?: string }) => {
          if (!response?.credential) return;
          setError('');
          setBusy(true);
          try {
            const res = await googleAuth({
              id_token: response.credential,
              role: defaultRole,
              consent_granted: false,
            });
            if (res.needs_consent && res.profile) {
              setPendingConsent({
                mode: 'gis',
                id_token: response.credential,
                email: res.profile.email,
                full_name: res.profile.full_name,
                avatar_url: res.profile.avatar_url,
              });
              setConsentChecked(false);
            } else if (res.user) {
              onSuccess(res.user);
            }
          } catch (err: any) {
            setError(err.message || 'Google sign-in failed.');
          } finally {
            setBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(btnContainerRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        shape: 'pill',
        text: 'continue_with',
      });
    };

    if (window.google?.accounts?.id) {
      initGsi();
    } else {
      const existing = document.getElementById('google-gsi-client');
      if (existing) {
        existing.addEventListener('load', initGsi);
      } else {
        const script = document.createElement('script');
        script.id = 'google-gsi-client';
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = initGsi;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [firebaseEnabled, gisClientId, defaultRole, googleAuth, onSuccess]);

  const handleFirebaseGoogleClick = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await startFirebaseGoogleSignIn();
      if (res.needs_consent && res.profile) {
        setPendingConsent({
          mode: 'firebase',
          email: res.profile.email,
          full_name: res.profile.full_name,
          avatar_url: res.profile.avatar_url,
        });
        setConsentChecked(false);
      } else if (res.user) {
        onSuccess(res.user);
      }
    } catch (err: any) {
      setError(err.message || 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmGoogleSignup = async () => {
    if (!pendingConsent) return;
    if (!consentChecked) {
      setError('Please tick the permission checkbox before creating your account.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (pendingConsent.mode === 'firebase') {
        const createdUser = await completeFirebaseGoogleSignup({
          role,
          consent_granted: true,
          phone: phone.trim() || undefined,
          business_name: role === 'owner' ? businessName.trim() || undefined : undefined,
        });
        setPendingConsent(null);
        onSuccess(createdUser);
      } else if (pendingConsent.id_token) {
        const res = await googleAuth({
          id_token: pendingConsent.id_token,
          role,
          consent_granted: true,
          phone: phone.trim() || undefined,
          business_name: role === 'owner' ? businessName.trim() || undefined : undefined,
        });
        if (res.user) {
          setPendingConsent(null);
          onSuccess(res.user);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Unable to complete Google account setup.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelConsent = async () => {
    if (pendingConsent?.mode === 'firebase') {
      await cancelPendingGoogleSignup();
    }
    setPendingConsent(null);
    setError('');
  };

  return (
    <div className="mt-5 space-y-3">
      {!firebaseEnabled && providers && !providers.persistent_database && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Configure Firebase Cloud Firestore (<code>VITE_FIREBASE_*</code>) or a PostgreSQL{' '}
            <code>DATABASE_URL</code> so accounts persist permanently across server restarts.
          </span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">OR</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      {pendingConsent ? (
        <div className="space-y-3 rounded-2xl border border-[#23833D]/40 bg-[#F3F9F5] p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#172A36]">
            <ShieldCheck className="h-4 w-4 text-[#23833D]" />
            Confirm Permission to Create Account
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-white p-2.5 text-xs">
            {pendingConsent.avatar_url && (
              <img
                src={pendingConsent.avatar_url}
                alt={pendingConsent.full_name}
                className="h-9 w-9 rounded-full object-cover"
              />
            )}
            <div className="min-w-0">
              <p className="truncate font-bold text-[#172A36]">{pendingConsent.full_name}</p>
              <p className="truncate text-[11px] text-slate-500">{pendingConsent.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-full bg-white p-1">
            <button
              type="button"
              onClick={() => setRole('player')}
              className={`rounded-full py-1.5 text-[11px] font-bold transition ${
                role === 'player' ? 'bg-[#23833D] text-white' : 'text-slate-500'
              }`}
            >
              Player / Customer
            </button>
            <button
              type="button"
              onClick={() => setRole('owner')}
              className={`rounded-full py-1.5 text-[11px] font-bold transition ${
                role === 'owner' ? 'bg-[#23833D] text-white' : 'text-slate-500'
              }`}
            >
              Ground Owner
            </button>
          </div>

          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone Number (optional)"
            className="w-full rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs text-[#172A36] focus:outline-none"
          />

          {role === 'owner' && (
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Sports Arena / Business Name"
              className="w-full rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs text-[#172A36] focus:outline-none"
            />
          )}

          <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-slate-700">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 accent-[#23833D]"
            />
            <span>
              I grant permission for PLAYORA to create my account and save my profile in Cloud Firestore using my verified Google account.
            </span>
          </label>

          {error && <p className="rounded-xl bg-rose-100 px-3 py-1.5 text-xs text-rose-700">{error}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !consentChecked}
              onClick={handleConfirmGoogleSignup}
              className="flex-1 rounded-full bg-[#23833D] py-2.5 text-xs font-bold text-white hover:bg-[#1b6930] disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Allow & Create Account'}
            </button>
            <button
              type="button"
              onClick={handleCancelConsent}
              className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : firebaseEnabled ? (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleFirebaseGoogleClick}
            className="flex w-full items-center justify-center gap-2.5 rounded-full border border-slate-300 bg-white py-2.5 text-xs font-bold text-[#172A36] shadow-sm transition hover:border-[#4285F4] hover:bg-slate-50 disabled:opacity-60"
          >
            <GoogleLogo />
            {busy ? 'Connecting to Google...' : 'Continue with Google'}
          </button>
          <p className="text-center text-[10px] text-slate-500">
            Powered by Firebase Authentication &amp; Cloud Firestore. New users confirm role &amp; permission first.
          </p>
          {error && <p className="rounded-2xl bg-rose-100 px-3.5 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      ) : gisClientId ? (
        <div className="space-y-2">
          <div className="flex justify-center overflow-hidden rounded-full" ref={btnContainerRef} />
          {busy && <p className="text-center text-xs font-semibold text-[#176B9B]">Verifying with Google...</p>}
          {error && <p className="rounded-2xl bg-rose-100 px-3.5 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            disabled
            className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-400"
          >
            <GoogleLogo dim />
            Continue with Google (Firebase Setup Required)
          </button>
          <p className="text-center text-[10px] leading-relaxed text-slate-500">
            Add <code>VITE_FIREBASE_*</code> keys in <code>frontend/.env</code> (see <code>frontend/.env.example</code>) to activate Firebase Google Sign-In &amp; Cloud Firestore.
          </p>
        </div>
      )}
    </div>
  );
}
