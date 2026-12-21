import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, View } from 'react-native';
import { useAuth } from '../hooks/useAuth';
import { createApprovalsService } from '../utils/approvalsService';
import {
  canAccessApprovals,
  checkPage,
  defaults,
  filters,
  getAllowedApprovalTypes,
  pageCount,
  updateQuery,
  visibility,
} from '../utils/approvalsModel';
import { Bar, c, Center, Notice, RequestCard, s, T } from '../components/approvals/ApprovalsUi';
import { Controls, Pagination } from '../components/approvals/ApprovalsQueueControls';
import { ApprovalReviewView } from '../components/approvals/ApprovalReviewView';

const PAGE_SIZES = [10, 15, 25, 50];

/**
 * Store-scoped Approvals screen mounted inside AppShell's single scroll container.
 * Uses AppShell's stickyFooter slot and pull-to-refresh configuration.
 */
export default function ApprovalsScreen({
  onBackToDashboard,
  onDecided,
  onStickyBarChange,
  onRefreshConfigChange,
  registerLeaveGuard,
  onRegisterLeaveGuard,
  getScrollOffset,
  onScrollToY,
  onScrollToEnd,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const storeId = selectedStore?.id ? String(selectedStore.id) : null;
  const storeName = selectedStore?.name || '';
  const timeZone = selectedStore?.timezone || 'Asia/Kolkata';
  const sessionKey = user?.id || user?._id || user?.email || user?.name || '';
  const isAdmin = canAccessApprovals(user);
  const allowedTypes = useMemo(() => getAllowedApprovalTypes(user), [user]);
  const tabs = useMemo(() => visibility(allowedTypes), [allowedTypes]);
  const guardRegistrar = registerLeaveGuard || onRegisterLeaveGuard;

  const service = useMemo(
    () =>
      createApprovalsService({
        timeZone,
        canDecide: isAdmin,
      }),
    [timeZone, isAdmin]
  );

  if (!sessionKey || !storeId || !tabs.length || !isAdmin) {
    return (
      <View style={s.pad}>
        <Bar title="Approvals" subtitle={storeName || undefined} back={onBackToDashboard} />
        <Center
          locked
          title="Approvals restricted"
          sub="Only store Administrators can review discount and credit override approvals."
          action={onBackToDashboard ? 'Back to Dashboard' : undefined}
          onPress={onBackToDashboard}
        />
      </View>
    );
  }

  return (
    <ApprovalsQueue
      key={`${sessionKey}:${storeId}`}
      storeId={storeId}
      storeName={storeName}
      tabs={tabs}
      service={service}
      onBack={onBackToDashboard}
      onDecided={onDecided}
      onStickyBarChange={onStickyBarChange}
      onRefreshConfigChange={onRefreshConfigChange}
      registerLeaveGuard={guardRegistrar}
      getScrollOffset={getScrollOffset}
      onScrollToY={onScrollToY}
      onScrollToEnd={onScrollToEnd}
      recordActivity={recordActivity}
    />
  );
}

function ApprovalsQueue({
  storeId,
  storeName,
  tabs,
  service,
  onBack,
  onDecided,
  onStickyBarChange,
  onRefreshConfigChange,
  registerLeaveGuard,
  getScrollOffset,
  onScrollToY,
  onScrollToEnd,
  recordActivity,
}) {
  const [q, setQuery] = useState(() => defaults(tabs[0], 15));
  const [search, setSearch] = useState('');
  const [generation, setGeneration] = useState(0);
  const [detail, setDetail] = useState(null);
  const [notice, setNotice] = useState('');
  const [restricted, setRestricted] = useState(false);
  const [response, setResponse] = useState(null);
  const [pendingCounts, setPendingCounts] = useState({
    pendingDiscounts: 0,
    pendingCreditOverrides: 0,
    pendingTotal: 0,
  });

  const lockRef = useRef(false);
  const leaveOffsetRef = useRef(0);
  const latestOnScrollToYRef = useRef(onScrollToY);
  useEffect(() => {
    latestOnScrollToYRef.current = onScrollToY;
  });

  const typing = search.trim() !== q.search;
  const key = JSON.stringify([storeId, q, generation]);
  const latest = response?.key === key && !typing ? response : null;
  const busy = !latest;
  const isQueueRefreshing = Boolean(response && busy && !typing);
  const result = latest?.data;

  const denied = useCallback(() => {
    setResponse(null);
    setDetail(null);
    setRestricted(true);
    setNotice('');
  }, []);

  const change = useCallback(
    (patch) => {
      recordActivity?.();
      Keyboard.dismiss();
      if (patch.type) setSearch('');
      setNotice('');
      leaveOffsetRef.current = 0;
      setQuery((prev) => updateQuery(prev, patch));
      latestOnScrollToYRef.current?.(0);
    },
    [recordActivity]
  );

  const refresh = useCallback(() => {
    recordActivity?.();
    setGeneration((n) => n + 1);
    setNotice('');
    setRestricted(false);
    leaveOffsetRef.current = 0;
    latestOnScrollToYRef.current?.(0);
  }, [recordActivity]);

  // Debounced search updates
  useEffect(() => {
    if (!typing) return undefined;
    const timer = setTimeout(() => {
      setNotice('');
      leaveOffsetRef.current = 0;
      setQuery((prev) => updateQuery(prev, { search: search.trim() }));
    }, 260);
    return () => clearTimeout(timer);
  }, [search, typing]);

  // Load current list page + live pending counts
  useEffect(() => {
    if (detail || typing || restricted) return undefined;
    let active = true;
    const abort = new AbortController();
    const request = { storeId, ...q };

    Promise.resolve()
      .then(() =>
        Promise.all([
          service.list({ ...request, signal: abort.signal }),
          service
            .getPendingCounts({ storeId, signal: abort.signal })
            .catch(() => null),
        ])
      )
      .then(([res, counts]) => {
        if (!active) return;
        checkPage(res, request);
        const last = pageCount(res.total, q.size);
        if (q.page > last) {
          setQuery((prev) => ({ ...prev, page: last }));
          return;
        }
        if (counts) {
          setPendingCounts(counts);
        }
        setResponse({ key, data: res });
      })
      .catch((error) => {
        if (!active) return;
        if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return;
        if (error?.status === 403 || error?.status === 401) {
          denied();
        } else {
          setResponse({
            key,
            error: true,
            errorMessage: error?.userMessage || 'Check your connection and try again.',
          });
        }
      });

    return () => {
      active = false;
      abort.abort();
    };
  }, [q, key, storeId, service, detail, typing, restricted, denied]);

  // Restore scroll position when returning from Review
  useEffect(() => {
    if (detail || !result || !leaveOffsetRef.current) return undefined;
    const y = leaveOffsetRef.current;
    const handle = requestAnimationFrame(() => {
      onScrollToY?.(y);
      leaveOffsetRef.current = 0;
    });
    return () => cancelAnimationFrame(handle);
  }, [detail, result, onScrollToY]);

  // Android hardware back handler on Queue view
  useEffect(() => {
    const sub =
      Platform.OS === 'android' && !detail && onBack
        ? BackHandler.addEventListener('hardwareBackPress', () => {
            onBack();
            return true;
          })
        : null;
    return () => sub?.remove();
  }, [detail, onBack]);

  // Register navigation leave guard during in-flight decisions
  useEffect(() => {
    if (!registerLeaveGuard) return undefined;
    const guard = (proceed) => {
      if (!lockRef.current) {
        proceed?.();
      }
    };
    return registerLeaveGuard(guard);
  }, [registerLeaveGuard]);

  // Configure AppShell pull-to-refresh on Queue view using stabilized dependencies
  useEffect(() => {
    if (!onRefreshConfigChange) return undefined;
    if (detail) {
      onRefreshConfigChange(null);
      return undefined;
    }
    onRefreshConfigChange({
      refreshing: isQueueRefreshing,
      onRefresh: refresh,
    });
    return () => {
      onRefreshConfigChange(null);
    };
  }, [detail, isQueueRefreshing, refresh, onRefreshConfigChange]);

  function inspect(row) {
    recordActivity?.();
    Keyboard.dismiss();
    leaveOffsetRef.current = typeof getScrollOffset === 'function' ? getScrollOffset() || 0 : 0;
    setNotice('');
    setDetail({ storeId, type: q.type, id: row.id });
    onScrollToY?.(0);
  }

  function closeDetail() {
    setDetail(null);
    setGeneration((n) => n + 1);
  }

  function handleDecided(res) {
    leaveOffsetRef.current = 0;
    setDetail(null);
    setGeneration((n) => n + 1);
    const labelText = (filters[res.status] || res.status || 'updated').toLowerCase();
    setNotice(`${res.draft || 'Request'} ${labelText}.`);
    onDecided?.({
      storeId,
      type: res.type,
      id: res.id,
      draft: res.draft,
      status: res.status,
    });
  }

  const handleBusyLockChange = useCallback((busyFlag) => {
    lockRef.current = Boolean(busyFlag);
  }, []);

  if (detail) {
    return (
      <ApprovalReviewView
        ctx={detail}
        storeName={storeName}
        service={service}
        close={closeDetail}
        decision={handleDecided}
        denied={denied}
        onLockChange={handleBusyLockChange}
        onStickyBarChange={onStickyBarChange}
        onScrollToY={onScrollToY}
        onScrollToEnd={onScrollToEnd}
      />
    );
  }

  const count = result?.total || 0;
  const from = (q.page - 1) * q.size + 1;

  return (
    <View style={s.pad}>
      <Bar
        title="Approvals"
        subtitle={storeName || undefined}
        back={onBack}
        reload={refresh}
        busy={!restricted && busy && !typing}
      />

      {restricted ? (
        <Center
          title="Approvals access restricted"
          sub="Check your store and access permissions."
          locked
          action="Retry"
          onPress={refresh}
        />
      ) : (
        <>
          <Controls
            allowedTypes={tabs}
            q={q}
            change={change}
            search={search}
            setSearch={setSearch}
            pendingCounts={pendingCounts}
          />
          {!!notice && <Notice text={notice} />}

          {busy ? (
            <Center busy title={typing ? 'Searching…' : 'Loading requests…'} />
          ) : latest?.error ? (
            <Center
              title="Could not load requests"
              sub={latest?.errorMessage || 'Check your connection and try again.'}
              action="Retry"
              onPress={refresh}
            />
          ) : !count ? (
            <Center
              title={
                q.search
                  ? 'No matching requests'
                  : q.status === 'all'
                    ? 'No requests yet'
                    : `No ${filters[q.status].toLowerCase()} requests`
              }
              sub={
                q.search
                  ? 'Try another draft number, customer name, or mobile.'
                  : q.status === 'all'
                    ? 'Requests will appear here when submitted.'
                    : 'Use All to see the full request history.'
              }
              action={
                q.search
                  ? 'Reset search'
                  : q.status !== 'all'
                    ? 'View all requests'
                    : undefined
              }
              onPress={() => (q.search ? setSearch('') : change({ status: 'all' }))}
            />
          ) : (
            <>
              <View style={[s.row, { justifyContent: 'space-between', gap: 6 }]}>
                <T weight={700} size={15.5}>
                  {q.status === 'all' ? 'All requests' : `${filters[q.status]} requests`}
                </T>
                <T color={c.muted} weight={600} size={13}>
                  {from}
                  {result.rows.length > 1 ? `–${from + result.rows.length - 1}` : ''} of {count}
                </T>
              </View>

              {result.rows.map((item) => (
                <RequestCard key={item.id} item={item} onOpen={inspect} />
              ))}

              <Pagination q={q} total={count} change={change} sizes={PAGE_SIZES} />
            </>
          )}
        </>
      )}
    </View>
  );
}
