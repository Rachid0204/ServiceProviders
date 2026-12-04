import { useState, useEffect } from 'react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../firebase';
import { hasAdminCustomClaim, isVerifiedAuthUser } from '../utils/authHelpers';

export interface AdminAccessState {
  hasAdminAccess: boolean;
  isCheckingAdmin: boolean;
}

/**
 * Lightweight admin-privilege check for marketplace navigation, post-login routing, and route guards
 * without hardcoding personal admin emails in client bundles:
 * 1) Signed Firebase ID token custom claim (`admin: true`)
 * 2) `/admins/{uid}` document lookup
 * 3) Server-enforced Firestore Rules check (`admin_audit_logs` limit 1), which succeeds for
 *    bootstrapped Super Admin accounts (`isBootstrappedAdmin()`) on both Cloud Run and static Vercel hosts.
 */
export function useAdminAccess(firebaseUser: User | null, authReady: boolean): AdminAccessState {
  const [hasAdminAccess, setHasAdminAccess] = useState(false);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(true);

  useEffect(() => {
    if (!authReady) {
      setIsCheckingAdmin(true);
      return;
    }

    if (!firebaseUser || !isVerifiedAuthUser(firebaseUser)) {
      setHasAdminAccess(false);
      setIsCheckingAdmin(false);
      return;
    }

    let cancelled = false;
    setIsCheckingAdmin(true);

    (async () => {
      try {
        const tokenResult = await firebaseUser.getIdTokenResult();
        if (cancelled) return;
        if (hasAdminCustomClaim(tokenResult.claims)) {
          setHasAdminAccess(true);
          setIsCheckingAdmin(false);
          return;
        }
      } catch {
        // Fallback to /admins/{uid} lookup
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (cancelled) return;
        if (adminSnap.exists()) {
          setHasAdminAccess(true);
          setIsCheckingAdmin(false);
          return;
        }
      } catch {
        // Continue to rules-verified admin probe
      }

      try {
        await getDocs(query(collection(db, 'admin_audit_logs'), limit(1)));
        if (!cancelled) {
          setHasAdminAccess(true);
          setIsCheckingAdmin(false);
        }
        return;
      } catch {
        // Not an admin according to Firestore Rules
      }

      if (!cancelled) {
        setHasAdminAccess(false);
        setIsCheckingAdmin(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser]);

  return { hasAdminAccess, isCheckingAdmin };
}
