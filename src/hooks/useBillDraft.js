import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { billingApi } from '../api/billingApi';
import {
  canViewFinancialDetails,
  classifyBillingError,
  formatTimeString,
} from '../utils/billingHelpers';

export const APPROVAL_POLL_INTERVAL_MS = 5000;

function createEmptyDraftState(sessionKey) {
  return {
    sessionKey,
    draft: null,
    loading: Boolean(sessionKey),
    error: null,
    savingStatus: 'saved',
    lastSavedTime: null,
    isStale: false,
    matchSummary: null,
  };
}

/**
 * React Native hook to manage a single Bill Draft with:
 * - Store/draft session isolation (prevents cross-store data leakage)
 * - Strictly serialized mutations using expectedVersion
 * - 409 stale draft & version mismatch recovery
 * - AppState-aware 5s polling strictly for pending approvals while editor is active
 */
export function useBillDraft(draftId, { isActive = true } = {}) {
  const { user, selectedStore, isAuthenticated, recordActivity } = useAuth();
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const userRole = user?.role || 'salesman';
  const canViewPrices = canViewFinancialDetails(user);
  const sessionKey =
    draftId && currentStoreId && isAuthenticated ? `${currentStoreId}:${draftId}` : null;

  const [draftState, setDraftState] = useState(() => createEmptyDraftState(sessionKey));
  const [toast, setToast] = useState(null);
  const [appState, setAppState] = useState(() => AppState?.currentState || 'active');

  const isSessionSynced = draftState.sessionKey === sessionKey;
  const draft = isSessionSynced ? draftState.draft : null;
  const loading = sessionKey
    ? isSessionSynced
      ? draftState.loading
      : true
    : false;
  const error = isSessionSynced ? draftState.error : null;
  const savingStatus = isSessionSynced ? draftState.savingStatus : 'saved';
  const lastSavedTime = isSessionSynced ? draftState.lastSavedTime : null;
  const isStale = isSessionSynced ? draftState.isStale : false;
  const matchSummary = isSessionSynced ? draftState.matchSummary : null;

  const queueRef = useRef(Promise.resolve());
  const draftRef = useRef(draft);
  const sessionKeyRef = useRef(sessionKey);
  const storeIdRef = useRef(currentStoreId);

  const loadSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const toastTimeoutRef = useRef(null);
  const isMountedRef = useRef(true);
  const isPollingInFlightRef = useRef(false);

  useEffect(() => {
    draftRef.current = draft;
    sessionKeyRef.current = sessionKey;
    storeIdRef.current = currentStoreId;
  }, [draft, sessionKey, currentStoreId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Track foreground vs background AppState for approval polling
  useEffect(() => {
    if (!AppState || typeof AppState.addEventListener !== 'function') {
      return undefined;
    }
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState || 'active');
    });
    return () => {
      subscription?.remove?.();
    };
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    if (isMountedRef.current) {
      setToast(null);
    }
  }, []);

  const showToast = useCallback((message, type = 'info') => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    if (!isMountedRef.current) return;
    setToast({ message, type });
    toastTimeoutRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setToast(null);
      }
    }, 4000);
  }, []);

  const setMatchSummary = useCallback((nextSummary) => {
    setDraftState((prev) => ({
      ...prev,
      matchSummary: nextSummary,
    }));
  }, []);

  const loadDraft = useCallback(
    async ({ preserveStaleOnError = false, explicitSessionKey } = {}) => {
      const targetSessionKey = explicitSessionKey ?? sessionKeyRef.current;
      const targetDraftId = draftId;
      if (!targetSessionKey || !targetDraftId) {
        if (isMountedRef.current) {
          setDraftState(createEmptyDraftState(targetSessionKey));
        }
        return null;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      const requestSeq = ++loadSeqRef.current;
      setDraftState((prev) => ({
        ...(prev.sessionKey === targetSessionKey
          ? prev
          : createEmptyDraftState(targetSessionKey)),
        sessionKey: targetSessionKey,
        loading: true,
        error: null,
        isStale: preserveStaleOnError
          ? prev.sessionKey === targetSessionKey && prev.isStale
          : false,
      }));

      try {
        const res = await billingApi.getDraftById(
          targetDraftId,
          controller ? { signal: controller.signal } : {}
        );

        if (
          !isMountedRef.current ||
          requestSeq !== loadSeqRef.current ||
          sessionKeyRef.current !== targetSessionKey
        ) {
          return null;
        }

        if (res && res.success === false) {
          throw new Error(res.message || 'Draft not found');
        }

        const loadedDraft = res?.data || res?.draft;
        if (!loadedDraft) {
          throw new Error('Draft not found');
        }

        draftRef.current = loadedDraft;
        setDraftState((prev) => ({
          ...(prev.sessionKey === targetSessionKey
            ? prev
            : createEmptyDraftState(targetSessionKey)),
          sessionKey: targetSessionKey,
          draft: loadedDraft,
          loading: false,
          error: null,
          isStale: false,
          savingStatus: 'saved',
          lastSavedTime: formatTimeString(new Date(loadedDraft.updatedAt || Date.now())),
        }));
        return loadedDraft;
      } catch (err) {
        const classified = classifyBillingError(err, 'Failed to load bill draft');
        if (
          classified.isCanceled ||
          !isMountedRef.current ||
          requestSeq !== loadSeqRef.current ||
          sessionKeyRef.current !== targetSessionKey
        ) {
          return null;
        }
        setDraftState((prev) => ({
          ...(prev.sessionKey === targetSessionKey
            ? prev
            : createEmptyDraftState(targetSessionKey)),
          sessionKey: targetSessionKey,
          loading: false,
          error: classified.message,
          isStale: preserveStaleOnError ? true : prev.isStale,
        }));
        return null;
      }
    },
    [draftId]
  );

  // Trigger session-scoped load asynchronously whenever draftId, storeId, or auth changes
  useEffect(() => {
    sessionKeyRef.current = sessionKey;
    storeIdRef.current = currentStoreId;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    loadSeqRef.current += 1;
    isPollingInFlightRef.current = false;
    draftRef.current = null;

    if (!sessionKey) {
      return undefined;
    }

    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled && isMountedRef.current && sessionKeyRef.current === sessionKey) {
        loadDraft({ explicitSessionKey: sessionKey });
      }
    });

    return () => {
      canceled = true;
    };
  }, [sessionKey, currentStoreId, loadDraft]);

  const runSerialized = useCallback(
    (fn) => {
      const queuedSessionKey = sessionKeyRef.current;
      return new Promise((resolve) => {
        queueRef.current = queueRef.current
          .then(async () => {
            if (
              !isMountedRef.current ||
              !queuedSessionKey ||
              sessionKeyRef.current !== queuedSessionKey
            ) {
              resolve({ success: false, canceled: true });
              return;
            }

            setDraftState((prev) => ({
              ...prev,
              savingStatus: 'saving',
            }));
            recordActivity?.();

            try {
              const result = await fn();
              if (!isMountedRef.current || sessionKeyRef.current !== queuedSessionKey) {
                resolve({ success: false, canceled: true });
                return;
              }
              setDraftState((prev) => ({
                ...prev,
                savingStatus: 'saved',
                lastSavedTime: formatTimeString(new Date()),
              }));
              resolve(result);
            } catch (err) {
              if (!isMountedRef.current || sessionKeyRef.current !== queuedSessionKey) {
                resolve({ success: false, canceled: true });
                return;
              }

              const classified = classifyBillingError(err, 'Operation failed');
              setDraftState((prev) => ({
                ...prev,
                savingStatus: 'error',
                isStale:
                  classified.isVersionMismatch ||
                  classified.isStaleDraft ||
                  classified.isConflict
                    ? true
                    : prev.isStale,
              }));

              if (classified.isVersionMismatch) {
                showToast('Draft changed elsewhere. Reloading latest version...', 'warning');
                await loadDraft({ preserveStaleOnError: true });
              } else if (classified.isApprovalInvalidated) {
                showToast(
                  'Approval expired or invalidated. Re-request or post at original total.',
                  'error'
                );
                await loadDraft({ preserveStaleOnError: true });
              } else if (classified.isStaleDraft || classified.isConflict) {
                showToast('Draft is out of sync. Please reload to continue.', 'warning');
              } else if (!classified.isCanceled) {
                showToast(classified.message, 'error');
              }

              resolve({ success: false, error: err, message: classified.message });
            }
          })
          .catch(() => {
            resolve({ success: false, canceled: true });
          });
      });
    },
    [loadDraft, recordActivity, showToast]
  );

  // Silent polling ONLY when a discount/credit override decision is pending
  const pollDraftStatus = useCallback(async () => {
    const targetSessionKey = sessionKeyRef.current;
    const targetDraftId = draftId;
    if (!targetSessionKey || !targetDraftId || isPollingInFlightRef.current) {
      return;
    }

    isPollingInFlightRef.current = true;
    try {
      const res = await billingApi.getDraftById(targetDraftId);
      const fetched = res?.data || res?.draft;
      const current = draftRef.current;

      if (
        !isMountedRef.current ||
        sessionKeyRef.current !== targetSessionKey ||
        !res ||
        res.success === false ||
        !fetched ||
        !current
      ) {
        return;
      }

      if (
        typeof fetched.version === 'number' &&
        typeof current.version === 'number' &&
        fetched.version < current.version
      ) {
        return;
      }

      const discountChanged = fetched.discountStatus !== current.discountStatus;
      const creditChanged = fetched.creditOverrideStatus !== current.creditOverrideStatus;
      const versionAdvanced =
        typeof fetched.version === 'number' &&
        typeof current.version === 'number' &&
        fetched.version > current.version;

      if (discountChanged || creditChanged || versionAdvanced) {
        draftRef.current = fetched;
        setDraftState((prev) => ({
          ...prev,
          sessionKey: targetSessionKey,
          draft: fetched,
          isStale: false,
          lastSavedTime: formatTimeString(new Date(fetched.updatedAt || Date.now())),
        }));
      }
    } catch {
      // Ignore transient background polling errors so editor stays usable
    } finally {
      isPollingInFlightRef.current = false;
    }
  }, [draftId]);

  const hasPendingApproval = Boolean(
    (!draft?.status || draft.status === 'open') &&
      (draft?.discountStatus === 'pending' || draft?.creditOverrideStatus === 'pending')
  );

  const isAppActive = appState === 'active';
  const prevAppActiveRef = useRef(isAppActive);

  useEffect(() => {
    const resumedToActive = !prevAppActiveRef.current && isAppActive;
    prevAppActiveRef.current = isAppActive;

    if (!sessionKey || !isActive || !isAppActive || !hasPendingApproval) {
      return undefined;
    }

    if (resumedToActive) {
      Promise.resolve().then(() => {
        pollDraftStatus();
      });
    }

    const intervalId = setInterval(() => {
      pollDraftStatus();
    }, APPROVAL_POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [sessionKey, isActive, isAppActive, hasPendingApproval, pollDraftStatus]);

  const reloadDraft = useCallback(async () => {
    recordActivity?.();
    return loadDraft();
  }, [loadDraft, recordActivity]);

  const applyDraftMutationResult = useCallback((res) => {
    const nextDraft = res?.data || res?.draft;
    const summaryUpdate = res?.parsedSummary || res?.parseSummary;
    if (nextDraft || summaryUpdate) {
      if (nextDraft) {
        draftRef.current = nextDraft;
      }
      setDraftState((prev) => ({
        ...prev,
        draft: nextDraft || prev.draft,
        isStale: nextDraft ? false : prev.isStale,
        matchSummary: summaryUpdate || prev.matchSummary,
      }));
    }
    return res;
  }, []);

  const updateHeader = useCallback(
    (data) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.updateDraft(draftId, {
          ...data,
          expectedVersion: current?.version,
        });
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const parseLines = useCallback(
    (text) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.parseLines(draftId, text, current?.version);
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const extractFromFile = useCallback(
    (fileOrFormData) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.extractFromFile(
          draftId,
          fileOrFormData,
          current?.version
        );
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const addLine = useCallback(
    (lineData) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.addLine(draftId, {
          ...lineData,
          expectedVersion: current?.version,
        });
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const updateLine = useCallback(
    (lineId, lineData) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.updateLine(draftId, lineId, {
          ...lineData,
          expectedVersion: current?.version,
        });
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const deleteLine = useCallback(
    (lineId) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.deleteLine(draftId, lineId, current?.version);
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const refreshPrices = useCallback(
    () =>
      runSerialized(async () => {
        const current = draftRef.current;
        const res = await billingApi.refreshPrices(draftId, current?.version);
        applyDraftMutationResult(res);
        if (res?.priceChanges && canViewPrices) {
          const { oldTotal, newTotal } = res.priceChanges;
          showToast(`Total updated from ₹${oldTotal} to ₹${newTotal}`, 'info');
        } else if (res?.priceChanges) {
          showToast('Draft prices refreshed from catalog.', 'info');
        }
        return res;
      }),
    [draftId, runSerialized, applyDraftMutationResult, canViewPrices, showToast]
  );

  const discardDraft = useCallback(async () => {
    const current = draftRef.current;
    const ownerStoreId = storeIdRef.current;
    recordActivity?.();
    return billingApi.discardDraft(
      draftId,
      current?.version,
      ownerStoreId ? { headers: { 'x-store-id': ownerStoreId } } : {}
    );
  }, [draftId, recordActivity]);

  const requestDiscount = useCallback(
    (payload) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const expectedVersion = current?.version ?? 1;
        const res = await billingApi.requestDiscount(draftId, {
          ...payload,
          expectedVersion,
        });
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const cancelDiscount = useCallback(
    () =>
      runSerialized(async () => {
        const current = draftRef.current;
        const expectedVersion = current?.version ?? 1;
        const res = await billingApi.cancelDiscount(draftId, expectedVersion);
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const requestCreditOverride = useCallback(
    (payload) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const expectedVersion = current?.version ?? 1;
        const body =
          typeof payload === 'string'
            ? { reason: payload, expectedVersion }
            : { ...payload, expectedVersion };
        const res = await billingApi.requestCreditOverride(draftId, body);
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const cancelCreditOverride = useCallback(
    () =>
      runSerialized(async () => {
        const current = draftRef.current;
        const expectedVersion = current?.version ?? 1;
        const res = await billingApi.cancelCreditOverride(draftId, expectedVersion);
        return applyDraftMutationResult(res);
      }),
    [draftId, runSerialized, applyDraftMutationResult]
  );

  const postDraft = useCallback(
    (paymentPayload) =>
      runSerialized(async () => {
        const current = draftRef.current;
        const expectedVersion = current?.version ?? 1;
        return billingApi.postDraftBill(draftId, {
          ...paymentPayload,
          expectedVersion,
        });
      }),
    [draftId, runSerialized]
  );

  return {
    userRole,
    canViewPrices,
    currentStoreId,
    draft,
    loading,
    error,
    savingStatus,
    lastSavedTime,
    isStale,
    hasPendingApproval,
    toast,
    matchSummary,
    setMatchSummary,
    reloadDraft,
    updateHeader,
    parseLines,
    extractFromFile,
    addLine,
    updateLine,
    deleteLine,
    refreshPrices,
    discardDraft,
    requestDiscount,
    cancelDiscount,
    requestCreditOverride,
    cancelCreditOverride,
    postDraft,
    showToast,
    dismissToast,
  };
}

export default useBillDraft;
