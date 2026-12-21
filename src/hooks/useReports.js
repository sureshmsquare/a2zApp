import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './useAuth';
import { reportsApi } from '../api/reportsApi';
import { classifyBillingError } from '../utils/billingHelpers';

const EMPTY_REPORT = {
  range: {
    preset: '30d',
    startDate: '',
    endDate: '',
    previousStartDate: '',
    previousEndDate: '',
    days: 30,
    timezone: 'Asia/Kolkata',
  },
  kpis: {
    totalRevenue: null,
    totalBilled: null,
    totalBilledPaise: null,
    netSales: null,
    netSalesPaise: null,
    taxTotal: null,
    taxTotalPaise: null,
    roundOffTotal: null,
    roundOffTotalPaise: null,
    cogs: null,
    cogsPaise: null,
    grossProfit: null,
    grossProfitPaise: null,
    grossMargin: null,
    totalBills: null,
    averageBill: null,
    averageBillPaise: null,
    costDataComplete: null,
    taxDataComplete: null,
    previous: {
      totalRevenue: null,
      totalBilled: null,
      totalBilledPaise: null,
      netSales: null,
      netSalesPaise: null,
      grossProfit: null,
      grossProfitPaise: null,
      totalBills: null,
      averageBill: null,
      averageBillPaise: null,
    },
    changes: {
      totalRevenuePct: null,
      totalBilledPct: null,
      netSalesPct: null,
      grossProfitPct: null,
      totalBillsPct: null,
      averageBillPct: null,
    },
  },
  revenueByDay: [],
  byCategory: [],
  heatmapData: [],
  comparisonData: null,
  topProducts: [],
  fullTotals: null,
  dataQuality: null,
};

const INITIAL_RANGE_SELECTION = {
  preset: '30d',
  startDate: '',
  endDate: '',
};

export function useReports({ enabled = true } = {}) {
  const { user, selectedStore, isAuthenticated, recordActivity } = useAuth();
  const userRole = user?.role || 'salesman';
  const isAdmin = userRole === 'admin';
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const userId = user?.id || user?._id || null;
  const sessionKey =
    isAuthenticated && isAdmin && currentStoreId
      ? `${userId || 'anon'}:${currentStoreId}`
      : null;

  const [rangeSelection, setRangeSelection] = useState(() => ({
    ...INITIAL_RANGE_SELECTION,
  }));
  const [reportState, setReportState] = useState({
    sessionKey: null,
    report: EMPTY_REPORT,
    loading: Boolean(enabled && sessionKey),
    refreshing: false,
    error: null,
    forbidden: false,
  });

  const isMountedRef = useRef(true);
  const sessionKeyRef = useRef(sessionKey);
  const rangeSelectionRef = useRef(rangeSelection);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    sessionKeyRef.current = sessionKey;
    rangeSelectionRef.current = rangeSelection;
  }, [sessionKey, rangeSelection]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort?.();
    };
  }, []);

  const executeFetch = useCallback(
    async ({
      selection = rangeSelectionRef.current,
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

      setReportState((prev) => ({
        ...prev,
        sessionKey: targetSessionKey,
        loading: isRefresh ? prev.loading : true,
        refreshing: isRefresh,
        error: null,
        forbidden: false,
      }));

      try {
        const params =
          selection.preset === 'custom' &&
          selection.startDate &&
          selection.endDate
            ? { startDate: selection.startDate, endDate: selection.endDate }
            : { range: selection.preset || '30d' };

        const res = await reportsApi.getSummary(
          params,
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
          throw new Error(res.message || 'Failed to load reports summary.');
        }

        const payload = res?.data || res || {};
        const nextReport = {
          range: payload.range || EMPTY_REPORT.range,
          kpis: payload.kpis || EMPTY_REPORT.kpis,
          revenueByDay: Array.isArray(payload.revenueByDay)
            ? payload.revenueByDay
            : [],
          byCategory: Array.isArray(payload.byCategory) ? payload.byCategory : [],
          heatmapData: Array.isArray(payload.heatmapData)
            ? payload.heatmapData
            : [],
          comparisonData: payload.comparisonData || null,
          topProducts: Array.isArray(payload.topProducts)
            ? payload.topProducts
            : [],
          fullTotals: payload.fullTotals || null,
          dataQuality: payload.dataQuality || null,
        };

        setReportState({
          sessionKey: targetSessionKey,
          report: nextReport,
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

        const classified = classifyBillingError(
          err,
          'Failed to load reports summary.'
        );
        if (classified.isCanceled) {
          setReportState((prev) => ({
            ...prev,
            loading: false,
            refreshing: false,
          }));
          return null;
        }

        setReportState((prev) => ({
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

  useEffect(() => {
    if (!enabled || !sessionKey) {
      abortControllerRef.current?.abort?.();
      return undefined;
    }

    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled && isMountedRef.current) {
        executeFetch({
          selection: rangeSelection,
          targetSessionKey: sessionKey,
        });
      }
    });

    return () => {
      canceled = true;
    };
  }, [enabled, sessionKey, rangeSelection, executeFetch]);

  const applyPresetRange = useCallback(
    (preset) => {
      recordActivity?.();
      const nextPreset = ['7d', '30d', '90d'].includes(preset) ? preset : '30d';
      setRangeSelection({
        preset: nextPreset,
        startDate: '',
        endDate: '',
      });
    },
    [recordActivity]
  );

  const applyCustomRange = useCallback(
    ({ startDate, endDate }) => {
      recordActivity?.();
      setRangeSelection({
        preset: 'custom',
        startDate: String(startDate || '').trim(),
        endDate: String(endDate || '').trim(),
      });
    },
    [recordActivity]
  );

  const refresh = useCallback(() => {
    recordActivity?.();
    return executeFetch({
      selection: rangeSelectionRef.current,
      isRefresh: false,
      targetSessionKey: sessionKeyRef.current,
    });
  }, [executeFetch, recordActivity]);

  const pullToRefresh = useCallback(() => {
    recordActivity?.();
    return executeFetch({
      selection: rangeSelectionRef.current,
      isRefresh: true,
      targetSessionKey: sessionKeyRef.current,
    });
  }, [executeFetch, recordActivity]);

  const isStoreMatched = Boolean(sessionKey && reportState.sessionKey === sessionKey);

  return {
    userRole,
    isAdmin,
    currentStoreId,
    storeTimezone: selectedStore?.timezone || reportState.report?.range?.timezone || 'Asia/Kolkata',
    rangeSelection,
    report: isStoreMatched ? reportState.report : EMPTY_REPORT,
    loading:
      Boolean(enabled && sessionKey) && (!isStoreMatched || reportState.loading),
    refreshing: isStoreMatched ? reportState.refreshing : false,
    error: isStoreMatched ? reportState.error : null,
    forbidden: isStoreMatched ? reportState.forbidden : false,
    applyPresetRange,
    applyCustomRange,
    refresh,
    pullToRefresh,
  };
}

export default useReports;

