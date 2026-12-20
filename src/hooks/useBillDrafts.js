import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { billingApi } from '../api/billingApi';
import { canAccessBilling, classifyBillingError } from '../utils/billingHelpers';

export const DEFAULT_DRAFTS_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 300;

function createInitialPagination(limit = DEFAULT_DRAFTS_LIMIT) {
  return {
    page: 1,
    limit,
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  };
}

function normalizePaginationMeta(meta = {}, fallbackPage = 1, fallbackLimit = DEFAULT_DRAFTS_LIMIT) {
  const limit = Math.max(1, Number(meta?.limit) || fallbackLimit);
  const total = Math.max(0, Number(meta?.total) || 0);
  const totalPages = Math.max(1, Number(meta?.totalPages) || Math.ceil(total / limit) || 1);
  const page = Math.min(totalPages, Math.max(1, Number(meta?.page) || fallbackPage));

  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: typeof meta?.hasNext === 'boolean' ? meta.hasNext : page < totalPages,
    hasPrev: typeof meta?.hasPrev === 'boolean' ? meta.hasPrev : page > 1,
  };
}

/**
 * React Native hook to manage store-scoped Bill Draft listing, filters,
 * pagination, creation, and confirmed discard.
 */
export function useBillDrafts({
  initialBillType = 'all',
  defaultLimit = DEFAULT_DRAFTS_LIMIT,
  enabled = true,
} = {}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const userRole = user?.role || null;
  const hasBillingAccess = canAccessBilling(user);
  const canQuery = Boolean(enabled && currentStoreId && hasBillingAccess);

  const [listState, setListState] = useState(() => ({
    storeId: currentStoreId,
    drafts: [],
    loading: Boolean(canQuery),
    error: null,
    pagination: createInitialPagination(defaultLimit),
  }));

  const [filters, setFilters] = useState({
    billType: initialBillType,
    search: '',
    showDiscarded: false,
    ownerId: 'all',
  });

  const [discardState, setDiscardState] = useState({
    storeId: currentStoreId,
    draft: null,
    isDiscarding: false,
    error: null,
  });
  const [isCreating, setIsCreating] = useState(false);

  const activeStoreIdRef = useRef(currentStoreId);
  const canQueryRef = useRef(canQuery);
  const filtersRef = useRef(filters);
  const paginationRef = useRef(listState.pagination);

  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const isMountedRef = useRef(true);
  const creatingPromiseRef = useRef(null);
  const discardingInFlightRef = useRef(false);

  // Scope derived UI state to the active store synchronously during render to prevent cross-store flash
  const isStoreSynced = listState.storeId === currentStoreId;
  const drafts = isStoreSynced ? listState.drafts : [];
  const loading = canQuery
    ? isStoreSynced
      ? listState.loading
      : true
    : false;
  const error = isStoreSynced ? listState.error : null;
  const pagination = isStoreSynced
    ? listState.pagination
    : createInitialPagination(defaultLimit);

  const discardingDraft =
    discardState.storeId === currentStoreId ? discardState.draft : null;
  const isDiscarding =
    discardState.storeId === currentStoreId ? discardState.isDiscarding : false;
  const discardError =
    discardState.storeId === currentStoreId ? discardState.error : null;

  useEffect(() => {
    activeStoreIdRef.current = currentStoreId;
    canQueryRef.current = canQuery;
    filtersRef.current = filters;
    paginationRef.current = pagination;
  }, [currentStoreId, canQuery, filters, pagination]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const loadPage = useCallback(
    async (
      pageToLoad = paginationRef.current.page,
      activeFilters = filtersRef.current,
      limitToLoad = paginationRef.current.limit,
      explicitStoreId
    ) => {
      const requestStoreId = explicitStoreId ?? activeStoreIdRef.current;
      if (!canQueryRef.current || !requestStoreId) {
        if (isMountedRef.current) {
          setListState((prev) => ({
            ...prev,
            storeId: requestStoreId,
            drafts: [],
            loading: false,
            error: null,
          }));
        }
        return null;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      const requestSeq = ++requestSeqRef.current;
      setListState((prev) => ({
        storeId: requestStoreId,
        drafts: prev.storeId === requestStoreId ? prev.drafts : [],
        loading: true,
        error: null,
        pagination:
          prev.storeId === requestStoreId
            ? prev.pagination
            : createInitialPagination(limitToLoad),
      }));

      try {
        const res = await billingApi.getDrafts(
          {
            page: pageToLoad,
            limit: limitToLoad,
            search: activeFilters.search,
            billType: activeFilters.billType,
            status: activeFilters.showDiscarded ? 'all' : 'open',
            ownerId: activeFilters.ownerId,
          },
          controller ? { signal: controller.signal } : {}
        );

        if (
          !isMountedRef.current ||
          requestSeq !== requestSeqRef.current ||
          activeStoreIdRef.current !== requestStoreId
        ) {
          return null;
        }

        if (res && res.success === false) {
          throw new Error(res.message || 'Failed to fetch bill drafts');
        }

        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        const nextPagination = res?.pagination
          ? normalizePaginationMeta(res.pagination, pageToLoad, limitToLoad)
          : {
              ...paginationRef.current,
              page: pageToLoad,
              limit: limitToLoad,
            };

        paginationRef.current = nextPagination;
        setListState({
          storeId: requestStoreId,
          drafts: list,
          loading: false,
          error: null,
          pagination: nextPagination,
        });
        return res;
      } catch (err) {
        const classified = classifyBillingError(err, 'Failed to fetch bill drafts');
        if (
          classified.isCanceled ||
          !isMountedRef.current ||
          requestSeq !== requestSeqRef.current ||
          activeStoreIdRef.current !== requestStoreId
        ) {
          return null;
        }
        setListState((prev) => ({
          ...prev,
          storeId: requestStoreId,
          loading: false,
          error: classified.message,
        }));
        return null;
      }
    },
    []
  );

  // Trigger initial/store-scoped fetch asynchronously without synchronous setState in effect
  useEffect(() => {
    activeStoreIdRef.current = currentStoreId;
    canQueryRef.current = canQuery;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    requestSeqRef.current += 1;

    if (!canQuery || !currentStoreId) {
      return undefined;
    }

    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled && isMountedRef.current) {
        loadPage(1, filtersRef.current, defaultLimit, currentStoreId);
      }
    });

    return () => {
      canceled = true;
    };
  }, [currentStoreId, canQuery, defaultLimit, loadPage]);

  const updateFilter = useCallback(
    (key, value, { debounced = false } = {}) => {
      recordActivity?.();
      const next = { ...filtersRef.current, [key]: value };
      filtersRef.current = next;
      setFilters(next);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (debounced) {
        debounceTimerRef.current = setTimeout(() => {
          loadPage(1, next, paginationRef.current.limit);
        }, SEARCH_DEBOUNCE_MS);
      } else {
        loadPage(1, next, paginationRef.current.limit);
      }
    },
    [loadPage, recordActivity]
  );

  const setBillType = useCallback(
    (billType) => updateFilter('billType', billType),
    [updateFilter]
  );

  const setSearch = useCallback(
    (search) => updateFilter('search', search, { debounced: true }),
    [updateFilter]
  );

  const setShowDiscarded = useCallback(
    (showDiscarded) => updateFilter('showDiscarded', Boolean(showDiscarded)),
    [updateFilter]
  );

  const setPage = useCallback(
    (nextPage) => {
      const clamped = Math.min(
        paginationRef.current.totalPages,
        Math.max(1, Number(nextPage) || 1)
      );
      if (clamped === paginationRef.current.page) return;
      recordActivity?.();
      loadPage(clamped, filtersRef.current, paginationRef.current.limit);
    },
    [loadPage, recordActivity]
  );

  const setLimit = useCallback(
    (nextLimit) => {
      const safeLimit = Math.max(1, Number(nextLimit) || DEFAULT_DRAFTS_LIMIT);
      recordActivity?.();
      loadPage(1, filtersRef.current, safeLimit);
    },
    [loadPage, recordActivity]
  );

  const fetchDrafts = useCallback(() => {
    recordActivity?.();
    return loadPage(
      paginationRef.current.page,
      filtersRef.current,
      paginationRef.current.limit
    );
  }, [loadPage, recordActivity]);

  const openDiscardDialog = useCallback(
    (draft) => {
      recordActivity?.();
      setDiscardState({
        storeId: activeStoreIdRef.current,
        draft,
        isDiscarding: false,
        error: null,
      });
    },
    [recordActivity]
  );

  const closeDiscardDialog = useCallback(() => {
    setDiscardState({
      storeId: activeStoreIdRef.current,
      draft: null,
      isDiscarding: false,
      error: null,
    });
  }, []);

  const confirmDiscard = useCallback(async () => {
    if (!discardingDraft || discardingInFlightRef.current) return null;
    const targetDraft = discardingDraft;
    const requestStoreId = activeStoreIdRef.current;

    discardingInFlightRef.current = true;
    setDiscardState({
      storeId: requestStoreId,
      draft: targetDraft,
      isDiscarding: true,
      error: null,
    });
    recordActivity?.();

    try {
      const res = await billingApi.discardDraft(targetDraft.id, targetDraft.version);
      if (!isMountedRef.current || activeStoreIdRef.current !== requestStoreId) {
        return null;
      }
      setDiscardState({
        storeId: requestStoreId,
        draft: null,
        isDiscarding: false,
        error: null,
      });
      await loadPage(
        paginationRef.current.page,
        filtersRef.current,
        paginationRef.current.limit
      );
      return res;
    } catch (err) {
      const classified = classifyBillingError(err, 'Failed to discard draft');
      if (!isMountedRef.current || activeStoreIdRef.current !== requestStoreId) {
        return null;
      }
      setDiscardState({
        storeId: requestStoreId,
        draft: targetDraft,
        isDiscarding: false,
        error: classified.message,
      });
      if (classified.isConflict) {
        loadPage(
          paginationRef.current.page,
          filtersRef.current,
          paginationRef.current.limit
        );
      }
      return null;
    } finally {
      discardingInFlightRef.current = false;
    }
  }, [discardingDraft, loadPage, recordActivity]);

  const createDraft = useCallback(
    async (data = { billType: 'cash' }) => {
      if (creatingPromiseRef.current) {
        return creatingPromiseRef.current;
      }
      if (!canQueryRef.current || !activeStoreIdRef.current) {
        throw new Error('Select an active store before creating a draft.');
      }

      const requestStoreId = activeStoreIdRef.current;
      recordActivity?.();
      setIsCreating(true);

      const promise = billingApi
        .createDraft(data)
        .then((res) => {
          if (activeStoreIdRef.current !== requestStoreId) {
            const created = res?.data;
            if (created?.id) {
              billingApi
                .discardDraft(created.id, created.version, {
                  headers: { 'x-store-id': requestStoreId },
                })
                .catch(() => {});
            }
            const err = new Error('Active store changed while creating draft.');
            err.isStoreChanged = true;
            throw err;
          }
          return res;
        })
        .finally(() => {
          creatingPromiseRef.current = null;
          if (isMountedRef.current) {
            setIsCreating(false);
          }
        });

      creatingPromiseRef.current = promise;
      return promise;
    },
    [recordActivity]
  );

  return {
    userRole,
    hasBillingAccess,
    currentStoreId,
    drafts,
    pagination,
    filters,
    loading,
    error,
    isCreating,
    discardingDraft,
    isDiscarding,
    discardError,
    fetchDrafts,
    setPage,
    setLimit,
    setBillType,
    setSearch,
    setShowDiscarded,
    openDiscardDialog,
    closeDiscardDialog,
    confirmDiscard,
    createDraft,
  };
}

export default useBillDrafts;
