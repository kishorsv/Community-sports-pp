import { User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';

export interface FirestoreUserProfile {
  uid: string;
  fullName: string;
  email: string;
  photoURL: string | null;
  role: 'player' | 'owner';
  phone: string | null;
  businessName: string | null;
  city: string;
  skillLevel: string;
  bio: string;
  provider: 'google' | 'password';
  consentGranted: boolean;
  createdAt?: Timestamp | string | null;
  lastLoginAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface ProfileUpdatePayload {
  fullName?: string;
  phone?: string | null;
  city?: string;
  skillLevel?: string;
  bio?: string;
  businessName?: string | null;
}

export async function getUserProfileFromFirestore(uid: string): Promise<FirestoreUserProfile | null> {
  if (!db || !uid) return null;
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return snap.data() as FirestoreUserProfile;
}

export async function createOrTouchUserProfile(
  fbUser: FirebaseUser,
  options: {
    fullName?: string;
    role?: 'player' | 'owner';
    phone?: string | null;
    businessName?: string | null;
    provider: 'google' | 'password';
    consentGranted: boolean;
  }
): Promise<FirestoreUserProfile> {
  if (!db) {
    throw new Error('Firebase Cloud Firestore is not configured.');
  }

  const ref = doc(db, 'users', fbUser.uid);
  const existingSnap = await getDoc(ref);

  if (existingSnap.exists()) {
    const existing = existingSnap.data() as FirestoreUserProfile;
    const patch: Record<string, any> = {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    // Backfill avatar only if previously empty
    if (!existing.photoURL && fbUser.photoURL) {
      patch.photoURL = fbUser.photoURL;
    }
    await updateDoc(ref, patch);
    return {
      ...existing,
      photoURL: existing.photoURL || fbUser.photoURL || null,
    };
  }

  if (!options.consentGranted) {
    throw new Error('User permission is required before creating an account.');
  }

  const email = (fbUser.email || '').trim().toLowerCase();
  const cleanName = (options.fullName || fbUser.displayName || email.split('@')[0] || 'Player').trim().slice(0, 120);
  if (cleanName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }

  const safeRole: 'player' | 'owner' = options.role === 'owner' ? 'owner' : 'player';
  const payload = {
    uid: fbUser.uid,
    fullName: cleanName,
    email,
    photoURL: fbUser.photoURL || null,
    role: safeRole,
    phone: options.phone?.trim().slice(0, 32) || null,
    businessName: safeRole === 'owner' ? (options.businessName?.trim().slice(0, 160) || `${cleanName} Sports`) : null,
    city: '',
    skillLevel: 'Intermediate',
    bio: '',
    provider: options.provider,
    consentGranted: true,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, payload);
  return payload as FirestoreUserProfile;
}

export async function updateUserProfileInFirestore(
  uid: string,
  updates: ProfileUpdatePayload
): Promise<void> {
  if (!db) {
    throw new Error('Firebase Cloud Firestore is not configured.');
  }
  const ref = doc(db, 'users', uid);
  const sanitized: Record<string, any> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.fullName !== undefined) {
    const trimmed = updates.fullName.trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      throw new Error('Full name must be between 2 and 120 characters.');
    }
    sanitized.fullName = trimmed;
  }
  if (updates.phone !== undefined) {
    sanitized.phone = updates.phone ? updates.phone.trim().slice(0, 32) : null;
  }
  if (updates.city !== undefined) {
    sanitized.city = updates.city.trim().slice(0, 100);
  }
  if (updates.skillLevel !== undefined) {
    sanitized.skillLevel = updates.skillLevel.trim().slice(0, 50);
  }
  if (updates.bio !== undefined) {
    sanitized.bio = updates.bio.trim().slice(0, 600);
  }
  if (updates.businessName !== undefined) {
    sanitized.businessName = updates.businessName ? updates.businessName.trim().slice(0, 160) : null;
  }

  await updateDoc(ref, sanitized);
}

export function formatFirestoreDate(val: Timestamp | string | null | undefined): string {
  if (!val) return '';
  try {
    if (typeof val === 'string') return new Date(val).toLocaleDateString();
    if (typeof (val as Timestamp).toDate === 'function') {
      return (val as Timestamp).toDate().toLocaleDateString();
    }
  } catch {}
  return '';
}
