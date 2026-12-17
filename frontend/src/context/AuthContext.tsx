import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as fbUpdateProfile,
} from 'firebase/auth';
import { apiFetch, clearTokens, getAccessToken, setTokens } from '../lib/api';
import {
  auth,
  formatFirebaseAuthError,
  googleProvider,
  isFirebaseConfigured,
} from '../lib/firebase';
import {
  FirestoreUserProfile,
  ProfileUpdatePayload,
  createOrTouchUserProfile,
  getUserProfileFromFirestore,
  updateUserProfileInFirestore,
} from '../lib/firestoreUser';
import { User } from '../types';

interface AuthContextValue {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  firestoreProfile: FirestoreUserProfile | null;
  firebaseEnabled: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    email: string;
    full_name: string;
    phone?: string;
    password: string;
    role: 'player' | 'owner';
    business_name?: string;
  }) => Promise<any>;
  startFirebaseGoogleSignIn: () => Promise<{
    needs_consent: boolean;
    user?: User;
    profile?: { email: string; full_name: string; avatar_url?: string | null };
  }>;
  completeFirebaseGoogleSignup: (payload: {
    role: 'player' | 'owner';
    consent_granted: boolean;
    phone?: string;
    business_name?: string;
  }) => Promise<User>;
  cancelPendingGoogleSignup: () => Promise<void>;
  googleAuth: (payload: {
    id_token: string;
    role: 'player' | 'owner';
    consent_granted: boolean;
    phone?: string;
    business_name?: string;
  }) => Promise<any>;
  sendFirebasePasswordReset: (email: string) => Promise<void>;
  saveUserProfile: (updates: {
    full_name: string;
    phone?: string;
    city?: string;
    skill_level?: string;
    bio?: string;
    business_name?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapFirestoreToUser(profile: FirestoreUserProfile, backendUser?: User | null): User {
  return {
    id: backendUser?.id ?? 0,
    email: profile.email || backendUser?.email || '',
    full_name: profile.fullName || backendUser?.full_name || 'Player',
    phone: profile.phone ?? backendUser?.phone,
    role: backendUser?.role || profile.role || 'player',
    is_verified: true,
    is_active: true,
    is_suspended: false,
    avatar_url: profile.photoURL || backendUser?.avatar_url,
    created_at:
      typeof profile.createdAt === 'string'
        ? profile.createdAt
        : backendUser?.created_at || new Date().toISOString(),
    player_profile: {
      city: profile.city || backendUser?.player_profile?.city,
      preferred_sports: backendUser?.player_profile?.preferred_sports || [],
      skill_level: profile.skillLevel || backendUser?.player_profile?.skill_level || 'Intermediate',
      bio: profile.bio || backendUser?.player_profile?.bio,
      recently_viewed_facility_ids: backendUser?.player_profile?.recently_viewed_facility_ids || [],
    },
    owner_profile:
      profile.role === 'owner'
        ? {
            business_name:
              profile.businessName || backendUser?.owner_profile?.business_name || `${profile.fullName} Sports`,
            gst_or_tax_id: backendUser?.owner_profile?.gst_or_tax_id,
            payout_account: backendUser?.owner_profile?.payout_account,
            is_kyc_verified: backendUser?.owner_profile?.is_kyc_verified ?? false,
          }
        : backendUser?.owner_profile,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firestoreProfile, setFirestoreProfile] = useState<FirestoreUserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const syncWithBackendFirebase = useCallback(
    async (
      fbUser: FirebaseUser,
      options?: {
        role?: 'player' | 'owner';
        consent_granted?: boolean;
        full_name?: string;
        phone?: string;
        business_name?: string;
      }
    ): Promise<User | null> => {
      try {
        const idToken = await fbUser.getIdToken();
        const data = await apiFetch('/auth/firebase', {
          method: 'POST',
          body: JSON.stringify({
            id_token: idToken,
            role: options?.role || 'player',
            consent_granted: options?.consent_granted ?? false,
            full_name: options?.full_name || fbUser.displayName || undefined,
            phone: options?.phone || undefined,
            business_name: options?.business_name || undefined,
          }),
        });
        if (data?.access_token && data?.refresh_token) {
          setTokens(data.access_token, data.refresh_token);
          return data.user as User;
        }
      } catch {
        // Backend Firebase bridge is optional if FIREBASE_PROJECT_ID isn't set on server yet.
      }
      return null;
    },
    []
  );

  const refreshUser = useCallback(async () => {
    if (isFirebaseConfigured && auth?.currentUser) {
      try {
        const fbUser = auth.currentUser;
        const fsProfile = await getUserProfileFromFirestore(fbUser.uid);
        let backendUser: User | null = null;
        if (getAccessToken()) {
          try {
            backendUser = await apiFetch<User>('/auth/me');
          } catch {}
        }
        if (fsProfile) {
          setFirestoreProfile(fsProfile);
          setUser(mapFirestoreToUser(fsProfile, backendUser));
          setLoading(false);
          return;
        }
      } catch {}
    }

    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<User>('/auth/me');
      setUser(me);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Listen to Firebase Auth state changes for persistent real sessions
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      refreshUser();
      return;
    }

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setFirestoreProfile(null);
        // Preserve backend demo JWT session if logged in via demo email/password
        if (getAccessToken()) {
          try {
            const me = await apiFetch<User>('/auth/me');
            setUser(me);
          } catch {
            clearTokens();
            setUser(null);
          }
        } else {
          setUser(null);
        }
        setLoading(false);
        return;
      }

      try {
        const fsProfile = await getUserProfileFromFirestore(fbUser.uid);
        if (fsProfile) {
          setFirestoreProfile(fsProfile);
          const backendUser = await syncWithBackendFirebase(fbUser, {
            role: fsProfile.role,
            consent_granted: true,
            full_name: fsProfile.fullName,
            phone: fsProfile.phone || undefined,
            business_name: fsProfile.businessName || undefined,
          });
          setUser(mapFirestoreToUser(fsProfile, backendUser));
        }
        // If no Firestore profile exists yet, user is mid-consent on Google Sign-Up; do NOT auto-create!
      } catch {
        // Keep loading=false cleanly
      } finally {
        setLoading(false);
      }
    });

    return () => unsub();
  }, [refreshUser, syncWithBackendFirebase]);

  const login = async (email: string, password: string): Promise<User> => {
    const normEmail = email.trim().toLowerCase();

    if (isFirebaseConfigured && auth) {
      try {
        const cred = await signInWithEmailAndPassword(auth, normEmail, password);
        const fsProfile = await createOrTouchUserProfile(cred.user, {
          provider: 'password',
          consentGranted: true,
        });
        setFirebaseUser(cred.user);
        setFirestoreProfile(fsProfile);
        const backendUser = await syncWithBackendFirebase(cred.user, {
          role: fsProfile.role,
          consent_granted: true,
          full_name: fsProfile.fullName,
        });
        const merged = mapFirestoreToUser(fsProfile, backendUser);
        setUser(merged);
        return merged;
      } catch (err: any) {
        // Allow seeded @playora.app demo accounts to still work cleanly via FastAPI backend
        if (normEmail.endsWith('@playora.app')) {
          const data = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: normEmail, password }),
          });
          setTokens(data.access_token, data.refresh_token);
          setUser(data.user);
          return data.user;
        }
        throw new Error(formatFirebaseAuthError(err));
      }
    }

    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: normEmail, password }),
    });
    setTokens(data.access_token, data.refresh_token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload: {
    email: string;
    full_name: string;
    phone?: string;
    password: string;
    role: 'player' | 'owner';
    business_name?: string;
  }) => {
    const normEmail = payload.email.trim().toLowerCase();
    const cleanName = payload.full_name.trim();

    if (isFirebaseConfigured && auth) {
      try {
        const cred = await createUserWithEmailAndPassword(auth, normEmail, payload.password);
        await fbUpdateProfile(cred.user, { displayName: cleanName });
        const fsProfile = await createOrTouchUserProfile(cred.user, {
          fullName: cleanName,
          role: payload.role,
          phone: payload.phone || null,
          businessName: payload.business_name || null,
          provider: 'password',
          consentGranted: true,
        });
        setFirebaseUser(cred.user);
        setFirestoreProfile(fsProfile);
        const backendUser = await syncWithBackendFirebase(cred.user, {
          role: payload.role,
          consent_granted: true,
          full_name: cleanName,
          phone: payload.phone,
          business_name: payload.business_name,
        });
        const merged = mapFirestoreToUser(fsProfile, backendUser);
        setUser(merged);
        return { user: merged, firestoreProfile: fsProfile };
      } catch (err: any) {
        throw new Error(formatFirebaseAuthError(err));
      }
    }

    const data = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        email: normEmail,
        full_name: cleanName,
      }),
    });
    setTokens(data.access_token, data.refresh_token);
    setUser(data.user);
    return data;
  };

  const startFirebaseGoogleSignIn = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      throw new Error('Firebase is not configured yet.');
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setFirebaseUser(cred.user);
      const existing = await getUserProfileFromFirestore(cred.user.uid);
      if (existing) {
        const touched = await createOrTouchUserProfile(cred.user, {
          provider: 'google',
          consentGranted: true,
        });
        setFirestoreProfile(touched);
        const backendUser = await syncWithBackendFirebase(cred.user, {
          role: touched.role,
          consent_granted: true,
          full_name: touched.fullName,
          phone: touched.phone || undefined,
          business_name: touched.businessName || undefined,
        });
        const merged = mapFirestoreToUser(touched, backendUser);
        setUser(merged);
        return { needs_consent: false, user: merged };
      }

      // Brand-new Google user: require explicit role selection & permission before creating Firestore doc!
      return {
        needs_consent: true,
        profile: {
          email: (cred.user.email || '').trim().toLowerCase(),
          full_name: (cred.user.displayName || (cred.user.email || '').split('@')[0] || 'Player').trim(),
          avatar_url: cred.user.photoURL,
        },
      };
    } catch (err: any) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const completeFirebaseGoogleSignup = async (payload: {
    role: 'player' | 'owner';
    consent_granted: boolean;
    phone?: string;
    business_name?: string;
  }): Promise<User> => {
    if (!auth?.currentUser) {
      throw new Error('Google sign-in session expired. Please try again.');
    }
    if (!payload.consent_granted) {
      throw new Error('Please grant permission before creating your account.');
    }
    const fbUser = auth.currentUser;
    const fsProfile = await createOrTouchUserProfile(fbUser, {
      fullName: fbUser.displayName || undefined,
      role: payload.role,
      phone: payload.phone || null,
      businessName: payload.business_name || null,
      provider: 'google',
      consentGranted: true,
    });
    setFirestoreProfile(fsProfile);
    const backendUser = await syncWithBackendFirebase(fbUser, {
      role: payload.role,
      consent_granted: true,
      full_name: fsProfile.fullName,
      phone: payload.phone,
      business_name: payload.business_name,
    });
    const merged = mapFirestoreToUser(fsProfile, backendUser);
    setUser(merged);
    return merged;
  };

  const cancelPendingGoogleSignup = async () => {
    if (auth?.currentUser && !firestoreProfile) {
      await signOut(auth).catch(() => {});
      setFirebaseUser(null);
    }
  };

  const googleAuth = async (payload: {
    id_token: string;
    role: 'player' | 'owner';
    consent_granted: boolean;
    phone?: string;
    business_name?: string;
  }) => {
    const data = await apiFetch('/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!data.needs_consent && data.access_token && data.refresh_token) {
      setTokens(data.access_token, data.refresh_token);
      setUser(data.user);
    }
    return data;
  };

  const sendFirebasePasswordReset = async (email: string) => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase Auth is not configured.');
    }
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    } catch (err: any) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const saveUserProfile = async (updates: {
    full_name: string;
    phone?: string;
    city?: string;
    skill_level?: string;
    bio?: string;
    business_name?: string;
  }) => {
    if (isFirebaseConfigured && auth?.currentUser) {
      const fbPayload: ProfileUpdatePayload = {
        fullName: updates.full_name,
        phone: updates.phone ?? null,
        city: updates.city,
        skillLevel: updates.skill_level,
        bio: updates.bio,
        businessName: updates.business_name ?? null,
      };
      await updateUserProfileInFirestore(auth.currentUser.uid, fbPayload);
      if (updates.full_name.trim()) {
        await fbUpdateProfile(auth.currentUser, { displayName: updates.full_name.trim() }).catch(() => {});
      }
      const reloaded = await getUserProfileFromFirestore(auth.currentUser.uid);
      if (reloaded) {
        setFirestoreProfile(reloaded);
        setUser((prev) => mapFirestoreToUser(reloaded, prev));
      }
    }

    if (getAccessToken()) {
      try {
        await apiFetch('/auth/profile', {
          method: 'PUT',
          body: JSON.stringify(updates),
        });
      } catch (err) {
        if (!isFirebaseConfigured) throw err;
      }
    }
    await refreshUser();
  };

  const logout = async () => {
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    clearTokens();
    setFirebaseUser(null);
    setFirestoreProfile(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        firestoreProfile,
        firebaseEnabled: isFirebaseConfigured,
        loading,
        login,
        register,
        startFirebaseGoogleSignIn,
        completeFirebaseGoogleSignup,
        cancelPendingGoogleSignup,
        googleAuth,
        sendFirebasePasswordReset,
        saveUserProfile,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
