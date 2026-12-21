import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './useAuth';
import { salesApi } from '../api/salesApi';
import {
  canAccessSalesPrint,
  classifyBillingError,
} from '../utils/billingHelpers';
import {
  hasAnySalesFilter,
  INITIAL_SALES_FILTERS,
} from '../utils/salesHelpers';

const DEFAULT_PAGINATION = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 1,
  hasNext: false,
  hasPrev: false,
};

function normalizePagination(meta = {}, fallbackPage = 1, fallbackLimit = 20) {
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

export function useSalesInvoices({ enabled = true, externalRefreshNonce = 0 } = {}) {
  const { user, selectedStore, isAuthenticated, recordActivity } = useAuth();
  const userRole = user?.role || 'salesman';
  const isAdmin = userRole === 'admin';
  const hasSalesAccess = canAccessSalesPrint(user);
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const userId = user?.id || user?._id || null;
  const sessionKey =
    isAuthenticated && hasSalesAccess && currentStoreId
      ? `${userId || 'anon'}:${currentStoreId}`
      : null;

  const [filters, setFilters] = useState(() => ({ ...INITIAL_SALES_FILTERS }));
  const [pageState, setPageState] = useState({ page: 1, limit: 20 });
  const [listState, setListState] = useState({
    sessionKey: null,
    invoices: [],
    pagination: { ...DEFAULT_PAGINATION },
    loading: Boolean(enabled && sessionKey),
    refreshing: false,
    error: null,
    forbidden: false,
  });

  const isMountedRef = useRef(true);
  const sessionKeyRef = useRef(sessionKey);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const filtersRef = useRef(filters);
  const pageStateRef = useRef(pageState);
  const prevSearchRef = useRef(filters.search);

  useEffect(() => {
    sessionKeyRef.current = sessionKey;
    filtersRef.current = filters;
    pageStateRef.current = pageState;
  }, [sessionKey, filters, pageState]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort?.();
    };
  }, []);

  const executeFetch = useCallback(
    async ({
      explicitFilters = filtersRef.current,
      explicitPage = pageStateRef.current.page,
      explicitLimit = pageStateRef.current.limit,
      isRefresh = false,
      targetSessionKey = sessionKeyRef.current,
    } = {}) => {
      if (!enabled || !targetSessionKey) return null;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      const reqId = ++requestSeqRef.current;

      setListState((prev) => ({
        ...prev,
        sessionKey: targetSessionKey,
        loading: isRefresh ? prev.loading : true,
        refreshing: isRefresh,
        error: null,
        forbidden: false,
      }));

      try {
        const res = await salesApi.listInvoices(
          {
            page: explicitPage,
            limit: explicitLimit,
            search: explicitFilters.search,
            settlementStatus: explicitFilters.settlementStatus,
            billType: explicitFilters.billType,
            period: explicitFilters.period,
            fromDate: explicitFilters.fromDate,
            toDate: explicitFilters.toDate,
          },
          controller ? { signal: controller.signal } : {}
        );

        if (
          !isMountedRef.current ||
          reqId !== requestSeqRef.current ||
          sessionKeyRef.current !== targetSessionKey
        ) {
          return null;
        }

        if (res && res.success === false) {
          throw new Error(res.message || 'Unable to load sales invoices.');
        }

        const nextInvoices = Array.isArray(res?.data) ? res.data : [];
        const nextPagination = normalizePagination(
          res?.pagination,
          explicitPage,
          explicitLimit
        );

        setListState({
          sessionKey: targetSessionKey,
          invoices: nextInvoices,
          pagination: nextPagination,
          loading: false,
          refreshing: false,
          error: null,
          forbidden: false,
        });
        return res;
      } catch (err) {
        if (
          !isMountedRef.current ||
          reqId !== requestSeqRef.current ||
          sessionKeyRef.current !== targetSessionKey
        ) {
          return null;
        }

        const classified = classifyBillingError(err, 'Unable to load sales invoices.');
        if (classified.isCanceled) {
          setListState((prev) => ({
            ...prev,
            loading: false,
            refreshing: false,
          }));
          return null;
        }

        setListState((prev) => ({
          ...prev,
          sessionKey: targetSessionKey,
          loading: false,
          refreshing: false,
          error: classified.message,
          forbidden: classified.isForbidden,
        }));
        return null;
      }
    },
    [enabled]
  );

  // Trigger initial & filter/pagination fetches (debounce ONLY when search text changes)
  useEffect(() => {
    if (!enabled || !sessionKey) {
      abortControllerRef.current?.abort?.();
      return undefined;
    }

    const searchChanged = filters.search !== prevSearchRef.current;
    const delayMs =
      searchChanged && filters.search && filters.search.trim().length > 0 ? 300 : 0;

    const timer = setTimeout(() => {
      prevSearchRef.current = filters.search;
      executeFetch({
        explicitFilters: filters,
        explicitPage: pageState.page,
        explicitLimit: pageState.limit,
        targetSessionKey: sessionKey,
      });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    enabled,
    sessionKey,
    filters,
    pageState,
    externalRefreshNonce,
    executeFetch,
  ]);

  const updateFilter = useCallback(
    (key, value) => {
      recordActivity?.();
      setFilters((prev) => {
        const next = { ...prev, [key]: value };
        if (key === 'period' && (value === 'today' || value === 'week')) {
          next.fromDate = '';
          next.toDate = '';
        } else if ((key === 'fromDate' || key === 'toDate') && String(value || '').trim()) {
          next.period = 'all';
        }
        return next;
      });
      setPageState((prev) => ({ ...prev, page: 1 }));
    },
    [recordActivity]
  );

  const applyFilters = useCallback(
    (nextFilters, nextLimit) => {
      recordActivity?.();
      setFilters((prev) => {
        const merged = { ...prev, ...(nextFilters || {}) };
        if (merged.period === 'today' || merged.period === 'week') {
          merged.fromDate = '';
          merged.toDate = '';
        }
        return merged;
      });
      setPageState((prev) => ({
        page: 1,
        limit:
          typeof nextLimit === 'number' && Number.isFinite(nextLimit) && nextLimit > 0
            ? nextLimit
            : prev.limit,
      }));
    },
    [recordActivity]
  );

  const resetFilters = useCallback(() => {
    recordActivity?.();
    setFilters({ ...INITIAL_SALES_FILTERS });
    setPageState((prev) => ({ ...prev, page: 1 }));
  }, [recordActivity]);

  const setPage = useCallback(
    (nextPage) => {
      recordActivity?.();
      const clamped = Math.max(1, Number(nextPage) || 1);
      setPageState((prev) => ({ ...prev, page: clamped }));
    },
    [recordActivity]
  );

  const setLimit = useCallback(
    (nextLimit) => {
      recordActivity?.();
      const safeLimit = Math.max(1, Number(nextLimit) || 20);
      setPageState({ page: 1, limit: safeLimit });
    },
    [recordActivity]
  );

  const refresh = useCallback(() => {
    recordActivity?.();
    return executeFetch({
      explicitFilters: filtersRef.current,
      explicitPage: pageStateRef.current.page,
      explicitLimit: pageStateRef.current.limit,
      isRefresh: false,
      targetSessionKey: sessionKeyRef.current,
    });
  }, [executeFetch, recordActivity]);

  const pullToRefresh = useCallback(() => {
    recordActivity?.();
    return executeFetch({
      explicitFilters: filtersRef.current,
      explicitPage: pageStateRef.current.page,
      explicitLimit: pageStateRef.current.limit,
      isRefresh: true,
      targetSessionKey: sessionKeyRef.current,
    });
  }, [executeFetch, recordActivity]);

  const isStoreMatched = Boolean(sessionKey && listState.sessionKey === sessionKey);

  return {
    userRole,
    isAdmin,
    hasSalesAccess,
    currentStoreId,
    invoices: isStoreMatched ? listState.invoices : [],
    pagination: isStoreMatched ? listState.pagination : DEFAULT_PAGINATION,
    filters,
    limit: pageState.limit,
    loading: Boolean(enabled && sessionKey) && (!isStoreMatched || listState.loading),
    refreshing: isStoreMatched ? listState.refreshing : false,
    error: isStoreMatched ? listState.error : null,
    forbidden: isStoreMatched ? listState.forbidden : false,
    hasActiveFilters: hasAnySalesFilter(filters),
    updateFilter,
    applyFilters,
    resetFilters,
    setPage,
    setLimit,
    refresh,
    pullToRefresh,
  };
}

export default useSalesInvoices;
