import { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../firebase.ts';
import { hasAdminCustomClaim, isVerifiedAuthUser } from '../utils/authHelpers.ts';

export interface AdminAccessState {
  hasAdminAccess: boolean;
  isCheckingAdmin: boolean;
}

/**
 * Lightweight admin-privilege check for marketplace navigation, post-login routing, and route guards
 * without hardcoding personal admin emails or probing restricted collections (zero PERMISSION_DENIED errors):
 * 1) Signed Firebase ID token custom claim (`admin: true` or `adminRole`)
 * 2) `/admins/{uid}` document lookup — explicitly readable by any verified user in firestore.rules
 */
export function useAdminAccess(firebaseUser: User | null, authReady: boolean): AdminAccessState {
  const [resolution, setResolution] = useState<{
    uid: string | null;
    isAdmin: boolean;
  }>({ uid: null, isAdmin: false });

  const eligibleUid =
    authReady && firebaseUser && isVerifiedAuthUser(firebaseUser) ? firebaseUser.uid : null;

  useEffect(() => {
    if (!authReady || !firebaseUser || !eligibleUid) {
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const tokenResult = await firebaseUser.getIdTokenResult();
        if (cancelled) return;
        if (hasAdminCustomClaim(tokenResult.claims)) {
          setResolution({ uid: eligibleUid, isAdmin: true });
          return;
        }
      } catch {
        // Continue to /admins/{uid} lookup
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', eligibleUid));
        if (cancelled) return;
        if (adminSnap.exists()) {
          setResolution({ uid: eligibleUid, isAdmin: true });
          return;
        }
      } catch {
        // Fail closed
      }

      if (!cancelled) {
        setResolution({ uid: eligibleUid, isAdmin: false });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, eligibleUid]);

  if (!authReady) {
    return { hasAdminAccess: false, isCheckingAdmin: true };
  }

  if (!eligibleUid) {
    return { hasAdminAccess: false, isCheckingAdmin: false };
  }

  if (resolution.uid !== eligibleUid) {
    return { hasAdminAccess: false, isCheckingAdmin: true };
  }

  return { hasAdminAccess: resolution.isAdmin, isCheckingAdmin: false };
}
