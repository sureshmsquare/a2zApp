import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Keyboard } from 'react-native';
import {
  subscribeUnauthorized,
} from '../api/apiClient';
import {
  loginRequest,
  logoutRequest,
  meRequest,
  refreshRequest,
} from '../api/authApi';
import {
  clearAuthSession,
  getAccessToken,
  getActiveStoreId,
  getLastActivityAt,
  isBiometricLockEnabled,
  setAccessToken,
  setActiveStoreId,
  setBiometricLockEnabled,
  setLastActivityAt,
} from '../utils/authStorage';
import { useBiometrics } from '../hooks/useBiometrics';

export const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes
export const SLIDING_REFRESH_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes
const TIMER_RESET_THROTTLE_MS = 1000;
const STORAGE_ACTIVITY_THROTTLE_MS = 15 * 1000;

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [selectedStore, setSelectedStore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [isBiometricLocked, setIsBiometricLocked] = useState(false);

  const biometrics = useBiometrics();

  const userRef = useRef(null);
  const selectedStoreRef = useRef(null);
  const isBiometricLockedRef = useRef(false);
  const biometricEnabledRef = useRef(false);
  const biometricAvailableRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
    selectedStoreRef.current = selectedStore;
    isBiometricLockedRef.current = isBiometricLocked;
    biometricEnabledRef.current = biometricEnabled;
    biometricAvailableRef.current = biometrics.isAvailable;
  }, [user, selectedStore, isBiometricLocked, biometricEnabled, biometrics.isAvailable]);

  const biometricPromptInFlightRef = useRef(false);
  const inactivityTimerRef = useRef(null);
  const lastActivityMsRef = useRef(0);
  const lastTimerResetRef = useRef(0);
  const lastPersistedActivityRef = useRef(0);
  const lastTokenRefreshRef = useRef(0);
  const refreshInFlightRef = useRef(false);
  const appStateRef = useRef(AppState.currentState || 'active');

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const resetLocalSessionState = useCallback(
    async ({ notice = '', clearBiometricPref = true } = {}) => {
      clearInactivityTimer();
      await clearAuthSession({ clearBiometricPref });
      setUser(null);
      setSelectedStore(null);
      setIsBiometricLocked(false);
      if (clearBiometricPref) {
        setBiometricEnabledState(false);
      }
      if (notice) {
        setSessionNotice(notice);
      }
    },
    [clearInactivityTimer]
  );

  const logout = useCallback(
    async ({ notice = '', clearBiometricPref = true } = {}) => {
      try {
        const token = await getAccessToken();
        if (token) {
          await logoutRequest();
        }
      } catch {
        // Proceed with full local cleanup even if offline
      } finally {
        await resetLocalSessionState({ notice, clearBiometricPref });
      }
    },
    [resetLocalSessionState]
  );

  const scheduleInactivityTimer = useCallback(
    (delayMs = INACTIVITY_TIMEOUT_MS) => {
      clearInactivityTimer();
      if (!userRef.current) return;

      inactivityTimerRef.current = setTimeout(() => {
        logout({
          notice: 'Session expired after 60 minutes of inactivity. Please sign in again.',
        });
      }, Math.max(0, delayMs));
    },
    [clearInactivityTimer, logout]
  );

  const checkInactivityExpired = useCallback(async () => {
    if (!userRef.current) return false;
    const now = Date.now();
    const persisted = await getLastActivityAt();
    const effectiveLastActivity =
      persisted && lastActivityMsRef.current
        ? Math.max(lastActivityMsRef.current, persisted)
        : persisted || lastActivityMsRef.current || now;

    if (now - effectiveLastActivity >= INACTIVITY_TIMEOUT_MS) {
      await logout({
        notice: 'Session expired after 60 minutes of inactivity. Please sign in again.',
      });
      return true;
    }
    return false;
  }, [logout]);

  const recordActivity = useCallback(() => {
    if (!userRef.current || isBiometricLockedRef.current) return;

    const now = Date.now();
    if (
      lastActivityMsRef.current > 0 &&
      now - lastActivityMsRef.current >= INACTIVITY_TIMEOUT_MS
    ) {
      logout({
        notice: 'Session expired after 60 minutes of inactivity. Please sign in again.',
      });
      return;
    }

    lastActivityMsRef.current = now;

    if (now - lastTimerResetRef.current >= TIMER_RESET_THROTTLE_MS) {
      lastTimerResetRef.current = now;
      scheduleInactivityTimer(INACTIVITY_TIMEOUT_MS);
    }

    if (now - lastPersistedActivityRef.current >= STORAGE_ACTIVITY_THROTTLE_MS) {
      lastPersistedActivityRef.current = now;
      setLastActivityAt(now);
    }

    if (
      !refreshInFlightRef.current &&
      lastTokenRefreshRef.current > 0 &&
      now - lastTokenRefreshRef.current >= SLIDING_REFRESH_INTERVAL_MS
    ) {
      refreshInFlightRef.current = true;
      (async () => {
        try {
          const fresh = await refreshRequest();
          if (fresh?.success && fresh.token) {
            await setAccessToken(fresh.token);
            lastTokenRefreshRef.current = Date.now();
          }
        } catch {
          // 401 is handled centrally by apiClient interceptor
        } finally {
          refreshInFlightRef.current = false;
        }
      })();
    }
  }, [logout, scheduleInactivityTimer]);

  const resolveInitialStoreForHydration = useCallback(async (nextUser) => {
    const stores = nextUser?.stores || [];
    const savedStoreId = await getActiveStoreId();
    const matched = stores.find((s) => s.id === savedStoreId);

    if (matched) {
      setSelectedStore(matched);
      await setActiveStoreId(matched.id);
      return matched;
    }

    if (stores.length === 1) {
      setSelectedStore(stores[0]);
      await setActiveStoreId(stores[0].id);
      return stores[0];
    }

    setSelectedStore(null);
    await setActiveStoreId(null);
    return null;
  }, []);

  // Hydrate secure session on cold startup + subscribe to centralized 401 events
  useEffect(() => {
    let mounted = true;

    async function hydrateOnLaunch() {
      try {
        const token = await getAccessToken();
        if (!token) {
          return;
        }

        const lastActivity = await getLastActivityAt();
        if (lastActivity && Date.now() - lastActivity >= INACTIVITY_TIMEOUT_MS) {
          await clearAuthSession({ clearBiometricPref: false });
          if (mounted) {
            setSessionNotice(
              'Session expired after 60 minutes of inactivity. Please sign in again.'
            );
          }
          return;
        }

        const [meData, bioPref, bioCaps] = await Promise.all([
          meRequest(),
          isBiometricLockEnabled(),
          biometrics.refreshCapabilities(),
        ]);

        if (!mounted) return;

        if (meData?.success && meData.user) {
          setUser(meData.user);
          await resolveInitialStoreForHydration(meData.user);

          const now = Date.now();
          lastActivityMsRef.current = now;
          lastTimerResetRef.current = now;
          lastPersistedActivityRef.current = now;
          lastTokenRefreshRef.current = now;
          await setLastActivityAt(now);

          const canUseBio = bioPref && bioCaps.hasHardware && bioCaps.isEnrolled;
          setBiometricEnabledState(bioPref);
          setIsBiometricLocked(canUseBio);
        } else {
          await clearAuthSession({ clearBiometricPref: false });
        }
      } catch {
        await clearAuthSession({ clearBiometricPref: false });
        if (mounted) {
          setUser(null);
          setSelectedStore(null);
          setIsBiometricLocked(false);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    hydrateOnLaunch();

    const unsubscribe = subscribeUnauthorized(() => {
      resetLocalSessionState({
        notice: 'Your session expired. Please sign in again.',
        clearBiometricPref: false,
      });
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
    // Run once on provider mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Monitor inactivity timer, keyboard events, and AppState background/foreground transitions
  useEffect(() => {
    if (!user) {
      clearInactivityTimer();
      return undefined;
    }

    if (!lastActivityMsRef.current) {
      lastActivityMsRef.current = Date.now();
    }
    if (!lastTokenRefreshRef.current) {
      lastTokenRefreshRef.current = Date.now();
    }

    if (!isBiometricLocked) {
      const remaining = Math.max(
        0,
        INACTIVITY_TIMEOUT_MS - (Date.now() - lastActivityMsRef.current)
      );
      scheduleInactivityTimer(remaining);
    } else {
      clearInactivityTimer();
    }

    const keyboardShowSub = Keyboard.addListener('keyboardDidShow', recordActivity);
    const keyboardHideSub = Keyboard.addListener('keyboardDidHide', recordActivity);

    const appStateSub = AppState.addEventListener('change', async (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'background' || nextState === 'inactive') {
        if (!biometricPromptInFlightRef.current) {
          const expired = await checkInactivityExpired();
          if (!expired) {
            await setLastActivityAt(lastActivityMsRef.current);
          }
        }
        return;
      }

      if (nextState === 'active' && (prevState === 'background' || prevState === 'inactive')) {
        const expired = await checkInactivityExpired();
        if (expired) {
          return;
        }

        // Only require biometric unlock when returning from full background and not from the OS prompt itself
        if (
          prevState === 'background' &&
          !biometricPromptInFlightRef.current &&
          biometricEnabledRef.current &&
          biometricAvailableRef.current
        ) {
          clearInactivityTimer();
          setIsBiometricLocked(true);
          return;
        }

        if (!isBiometricLockedRef.current) {
          const baseTs = lastActivityMsRef.current || Date.now();
          const remaining = Math.max(0, INACTIVITY_TIMEOUT_MS - (Date.now() - baseTs));
          scheduleInactivityTimer(remaining);
        }
      }
    });

    return () => {
      clearInactivityTimer();
      keyboardShowSub.remove();
      keyboardHideSub.remove();
      appStateSub.remove();
    };
  }, [
    user,
    isBiometricLocked,
    checkInactivityExpired,
    clearInactivityTimer,
    recordActivity,
    scheduleInactivityTimer,
  ]);

  const login = useCallback(
    async (identifier, password) => {
      setSessionNotice('');
      const data = await loginRequest(identifier, password);

      if (!data?.success || !data.token || !data.user) {
        throw new Error(data?.message || 'Login failed. Please check your credentials.');
      }

      await setAccessToken(data.token);
      const now = Date.now();
      lastActivityMsRef.current = now;
      lastTimerResetRef.current = now;
      lastPersistedActivityRef.current = now;
      lastTokenRefreshRef.current = now;
      await setLastActivityAt(now);

      const bioPref = await isBiometricLockEnabled();
      setBiometricEnabledState(bioPref);
      setIsBiometricLocked(false);
      setUser(data.user);

      const userStores = data.user.stores || [];
      if (userStores.length === 1) {
        const autoStore = userStores[0];
        setSelectedStore(autoStore);
        await setActiveStoreId(autoStore.id);
        return {
          ...data,
          selectedStore: autoStore,
          requiresStoreSelection: false,
        };
      }

      // Multi-store or 0-store login opens StoreSelectScreen before entering dashboard
      setSelectedStore(null);
      await setActiveStoreId(null);
      return {
        ...data,
        selectedStore: null,
        requiresStoreSelection: userStores.length > 1,
      };
    },
    []
  );

  const selectStore = useCallback(
    async (storeOrId) => {
      const stores = user?.stores || [];
      const target =
        typeof storeOrId === 'object' && storeOrId !== null
          ? storeOrId
          : stores.find((s) => s.id === storeOrId);

      if (!target) {
        return null;
      }

      setSelectedStore(target);
      await setActiveStoreId(target.id);
      recordActivity();
      return target;
    },
    [user, recordActivity]
  );

  const clearSelectedStore = useCallback(async () => {
    setSelectedStore(null);
    await setActiveStoreId(null);
    recordActivity();
  }, [recordActivity]);

  const syncSelectedStoreDetails = useCallback((storePatch) => {
    if (!storePatch || typeof storePatch !== 'object') return null;

    let mergedStore = null;
    setSelectedStore((prev) => {
      if (!prev) return prev;
      mergedStore = {
        ...prev,
        ...storePatch,
        id: prev.id,
      };
      selectedStoreRef.current = mergedStore;
      return mergedStore;
    });

    setUser((prevUser) => {
      if (!prevUser || !Array.isArray(prevUser.stores)) return prevUser;
      const targetId = selectedStoreRef.current?.id;
      if (!targetId) return prevUser;
      let changed = false;
      const nextStores = prevUser.stores.map((s) => {
        if (String(s.id) !== String(targetId)) return s;
        changed = true;
        return {
          ...s,
          ...storePatch,
          id: s.id,
        };
      });
      return changed ? { ...prevUser, stores: nextStores } : prevUser;
    });

    return mergedStore;
  }, []);

  const toggleBiometricLock = useCallback(
    async (nextEnabled) => {
      if (nextEnabled) {
        const caps = await biometrics.refreshCapabilities();
        if (!caps.hasHardware || !caps.isEnrolled) {
          return {
            success: false,
            error: 'No fingerprint or Face ID is enrolled on this device.',
          };
        }

        biometricPromptInFlightRef.current = true;
        try {
          const verification = await biometrics.authenticate(
            'Verify your identity to enable biometric unlock'
          );
          if (!verification.success) {
            return verification;
          }
        } finally {
          biometricPromptInFlightRef.current = false;
        }
      }

      await setBiometricLockEnabled(Boolean(nextEnabled));
      setBiometricEnabledState(Boolean(nextEnabled));
      recordActivity();
      return { success: true };
    },
    [biometrics, recordActivity]
  );

  const unlockWithBiometrics = useCallback(async () => {
    const expired = await checkInactivityExpired();
    if (expired) {
      return { success: false, error: 'Session expired after 60 minutes of inactivity.' };
    }

    biometricPromptInFlightRef.current = true;
    try {
      const result = await biometrics.authenticate('Unlock RetailA2Z workspace');
      if (result.success) {
        const now = Date.now();
        lastActivityMsRef.current = now;
        lastTimerResetRef.current = now;
        lastPersistedActivityRef.current = now;
        await setLastActivityAt(now);
        setIsBiometricLocked(false);
        scheduleInactivityTimer(INACTIVITY_TIMEOUT_MS);
      }
      return result;
    } finally {
      biometricPromptInFlightRef.current = false;
    }
  }, [biometrics, checkInactivityExpired, scheduleInactivityTimer]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      stores: user?.stores || [],
      permissions: user?.permissions || [],
      selectedStore,
      loading,
      isAuthenticated: Boolean(user),
      sessionNotice,
      biometricEnabled,
      biometricAvailable: biometrics.isAvailable,
      biometricLabel: biometrics.label,
      isBiometricLocked,
      login,
      logout,
      selectStore,
      clearSelectedStore,
      syncSelectedStoreDetails,
      recordActivity,
      toggleBiometricLock,
      unlockWithBiometrics,
      clearSessionNotice,
    }),
    [
      user,
      selectedStore,
      loading,
      sessionNotice,
      biometricEnabled,
      biometrics.isAvailable,
      biometrics.label,
      isBiometricLocked,
      login,
      logout,
      selectStore,
      clearSelectedStore,
      syncSelectedStoreDetails,
      recordActivity,
      toggleBiometricLock,
      unlockWithBiometrics,
      clearSessionNotice,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
