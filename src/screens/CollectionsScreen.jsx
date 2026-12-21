import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { collectionsApi } from '../api/collectionsApi';
import { customerApi } from '../api/customerApi';
import {
  canAccessCollections,
  canExportCollections,
  canFetchCustomerCreditDetails,
  classifyCollectionsError,
  formatPaise,
  normalizeCollectionCustomer,
  normalizeCollectionsSummary,
  normalizeCreditProfileFromCustomer,
  normalizeOpenInvoice,
  sortOpenInvoicesOldestFirst,
} from '../utils/collectionsModel';
import { exportAndShareCollectionsExcel } from '../utils/collectionsExportShare';
import {
  COLL_COLORS,
  CollectionsEmptyOrError,
  CollectionsHeader,
  CollectionsNotice,
  CollectionsSummaryCards,
  CustomerCollectionCard,
} from '../components/collections/CollectionsUi';
import CustomerLedgerView from '../components/collections/CustomerLedgerView';
import RecordPaymentSheet from '../components/collections/RecordPaymentSheet';
import ReceiptConfirmationModal from '../components/collections/ReceiptConfirmationModal';

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const SEARCH_DEBOUNCE_MS = 300;

export default function CollectionsScreen({
  onBackToDashboard,
  onReceiptRecorded,
  onStickyBarChange,
  onRefreshConfigChange,
  registerLeaveGuard,
  getScrollOffset,
  onScrollToY,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const storeId = selectedStore?.id ? String(selectedStore.id) : null;
  const sessionKey = user?.id || user?._id || user?.email || user?.name || '';
  const hasAccess = canAccessCollections(user);

  if (!sessionKey || !storeId || !hasAccess) {
    return (
      <View style={styles.rootPad}>
        <CollectionsHeader
          title="Credit & Collections"
          subtitle={selectedStore?.name || undefined}
          back={onBackToDashboard}
        />
        <CollectionsEmptyOrError
          isLocked
          title="Collections restricted"
          subtitle="You do not have permission to access Credit & Collections."
          actionLabel={onBackToDashboard ? 'Back to Dashboard' : undefined}
          onAction={onBackToDashboard}
        />
      </View>
    );
  }

  return (
    <CollectionsContent
      key={`${sessionKey}:${storeId}`}
      user={user}
      store={selectedStore}
      storeId={storeId}
      recordActivity={recordActivity}
      onBackToDashboard={onBackToDashboard}
      onReceiptRecorded={onReceiptRecorded}
      onStickyBarChange={onStickyBarChange}
      onRefreshConfigChange={onRefreshConfigChange}
      registerLeaveGuard={registerLeaveGuard}
      getScrollOffset={getScrollOffset}
      onScrollToY={onScrollToY}
    />
  );
}

function CollectionsContent({
  user,
  store,
  storeId,
  recordActivity,
  onBackToDashboard,
  onReceiptRecorded,
  onStickyBarChange,
  onRefreshConfigChange,
  registerLeaveGuard,
  getScrollOffset,
  onScrollToY,
}) {
  const timeZone = store?.timezone || 'Asia/Kolkata';
  const storeName = store?.name || '';
  const canExport = canExportCollections(user);
  const canFetchCredit = canFetchCustomerCreditDetails(user);

  // List state
  const [query, setQuery] = useState({
    page: 1,
    limit: 20,
    search: '',
    overdueOnly: false,
  });
  const [searchInput, setSearchInput] = useState('');
  const [generation, setGeneration] = useState(0);
  const [listResponse, setListResponse] = useState(null);
  const [restrictedError, setRestrictedError] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [pageSizeOpen, setPageSizeOpen] = useState(false);
  const [banner, setBanner] = useState(null); // { tone, text }

  // Ledger / Payment / Receipt state
  const [activeCustomer, setActiveCustomer] = useState(null);
  const [ledgerGeneration, setLedgerGeneration] = useState(0);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [creditProfile, setCreditProfile] = useState(null);
  const [paymentCustomerOverride, setPaymentCustomerOverride] = useState(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [sessionReceipts, setSessionReceipts] = useState([]);
  const [activeReceiptModalEntry, setActiveReceiptModalEntry] = useState(null);

  const mountedRef = useRef(true);
  const activeStoreRef = useRef(storeId);
  const paymentInFlightRef = useRef(false);
  const leaveScrollOffsetRef = useRef(0);
  const listAbortRef = useRef(null);
  const ledgerAbortRef = useRef(null);
  const listSeqRef = useRef(0);
  const ledgerSeqRef = useRef(0);
  const latestOnScrollToYRef = useRef(onScrollToY);

  useEffect(() => {
    mountedRef.current = true;
    activeStoreRef.current = storeId;
    return () => {
      mountedRef.current = false;
      listAbortRef.current?.abort?.();
      ledgerAbortRef.current?.abort?.();
    };
  }, [storeId]);

  useEffect(() => {
    latestOnScrollToYRef.current = onScrollToY;
  });

  const typing = searchInput.trim() !== query.search;
  const queryKey = JSON.stringify([storeId, query, generation]);
  const latestList = listResponse?.key === queryKey && !typing ? listResponse : null;
  const listLoading = !latestList;
  const isListRefreshing = Boolean(listResponse && listLoading && !typing);

  // Debounce search query
  useEffect(() => {
    if (!typing) return undefined;
    const timer = setTimeout(() => {
      setBanner(null);
      leaveScrollOffsetRef.current = 0;
      setQuery((prev) => ({
        ...prev,
        search: searchInput.trim(),
        page: 1,
      }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, typing]);

  // Fetch customer receivables list
  useEffect(() => {
    if (activeCustomer || typing || restrictedError) return undefined;
    listAbortRef.current?.abort?.();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    listAbortRef.current = controller;
    const seq = ++listSeqRef.current;
    const requestedStoreId = storeId;

    Promise.resolve()
      .then(() =>
        collectionsApi.getCustomers(
          {
            page: query.page,
            limit: query.limit,
            search: query.search,
            overdueOnly: query.overdueOnly,
          },
          { signal: controller?.signal }
        )
      )
      .then((res) => {
        if (!mountedRef.current || activeStoreRef.current !== requestedStoreId || listSeqRef.current !== seq) {
          return;
        }
        const rows = Array.isArray(res?.data)
          ? res.data.map(normalizeCollectionCustomer)
          : [];
        const summary = normalizeCollectionsSummary(res?.summary, rows);
        const pagRaw = res?.pagination || {};
        const total = Math.max(rows.length, Number(pagRaw.total) || rows.length);
        const totalPages = Math.max(1, Number(pagRaw.totalPages) || Math.ceil(total / query.limit) || 1);
        if (query.page > totalPages && rows.length === 0 && total > 0) {
          setQuery((prev) => ({ ...prev, page: totalPages }));
          return;
        }
        setListResponse({
          key: queryKey,
          data: rows,
          summary,
          pagination: {
            page: Number(pagRaw.page) || query.page,
            limit: Number(pagRaw.limit) || query.limit,
            total,
            totalPages,
          },
        });
      })
      .catch((err) => {
        if (!mountedRef.current || activeStoreRef.current !== requestedStoreId || listSeqRef.current !== seq) {
          return;
        }
        const classified = classifyCollectionsError(
          err,
          'Unable to load customer outstanding balances.'
        );
        if (classified.isCanceled) return;
        if (classified.isUnauthorized || classified.isForbidden) {
          setRestrictedError(classified.userMessage);
          return;
        }
        setListResponse({
          key: queryKey,
          error: classified.userMessage,
        });
      });

    return () => {
      controller?.abort?.();
    };
  }, [activeCustomer, typing, restrictedError, storeId, query, queryKey]);

  // Restore scroll position returning from Customer Ledger
  useEffect(() => {
    if (activeCustomer || !latestList?.data || !leaveScrollOffsetRef.current) return undefined;
    const y = leaveScrollOffsetRef.current;
    const handle = requestAnimationFrame(() => {
      latestOnScrollToYRef.current?.(y);
      leaveScrollOffsetRef.current = 0;
    });
    return () => cancelAnimationFrame(handle);
  }, [activeCustomer, latestList]);

  // Fetch customer open invoices & optional credit details when inside Customer Ledger
  const activeCustomerId = activeCustomer?.customerId || null;

  useEffect(() => {
    if (!activeCustomerId) return undefined;
    ledgerAbortRef.current?.abort?.();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    ledgerAbortRef.current = controller;
    const seq = ++ledgerSeqRef.current;
    const requestedStoreId = storeId;

    Promise.resolve()
      .then(() => {
        if (!mountedRef.current || ledgerSeqRef.current !== seq) return null;
        setLedgerLoading(true);
        setLedgerError('');
        return Promise.all([
          collectionsApi.getCustomerInvoices(activeCustomerId, { signal: controller?.signal }),
          canFetchCredit
            ? customerApi
                .getCustomerById(activeCustomerId, { signal: controller?.signal })
                .catch(() => null)
            : Promise.resolve(null),
        ]);
      })
      .then((tuple) => {
        if (
          !tuple ||
          !mountedRef.current ||
          activeStoreRef.current !== requestedStoreId ||
          ledgerSeqRef.current !== seq
        ) {
          return;
        }
        const [invRes, custRes] = tuple;
        const normalizedInvoices = sortOpenInvoicesOldestFirst(
          (Array.isArray(invRes?.data) ? invRes.data : []).map(normalizeOpenInvoice)
        );
        setInvoices(normalizedInvoices);
        setSelectedIds(normalizedInvoices.map((inv) => inv.invoiceId));

        const updatedCustomer = invRes?.customer
          ? normalizeCollectionCustomer(invRes.customer)
          : null;
        if (updatedCustomer) {
          setActiveCustomer((prev) =>
            prev && prev.customerId === updatedCustomer.customerId ? updatedCustomer : prev
          );
        }

        const profileDto = custRes?.data || null;
        const outstanding = updatedCustomer?.totalOutstandingPaise ?? 0;
        setCreditProfile(
          profileDto ? normalizeCreditProfileFromCustomer(profileDto, outstanding) : null
        );
        setLedgerLoading(false);
      })
      .catch((err) => {
        if (!mountedRef.current || activeStoreRef.current !== requestedStoreId || ledgerSeqRef.current !== seq) {
          return;
        }
        const classified = classifyCollectionsError(err, 'Unable to load customer open invoices.');
        if (classified.isCanceled) return;
        setLedgerLoading(false);
        setLedgerError(classified.userMessage);
      });

    return () => {
      controller?.abort?.();
    };
  }, [activeCustomerId, ledgerGeneration, canFetchCredit, storeId]);

  const handleRefresh = useCallback(() => {
    recordActivity?.();
    setBanner(null);
    setRestrictedError('');
    if (activeCustomerId) {
      setLedgerGeneration((n) => n + 1);
    } else {
      leaveScrollOffsetRef.current = 0;
      setGeneration((n) => n + 1);
      latestOnScrollToYRef.current?.(0);
    }
  }, [activeCustomerId, recordActivity]);

  // Configure AppShell pull-to-refresh
  useEffect(() => {
    if (!onRefreshConfigChange) return undefined;
    if (paymentModalOpen || activeReceiptModalEntry) {
      onRefreshConfigChange(null);
      return undefined;
    }
    onRefreshConfigChange({
      refreshing: activeCustomerId ? ledgerLoading : isListRefreshing,
      onRefresh: handleRefresh,
    });
    return () => {
      onRefreshConfigChange(null);
    };
  }, [
    activeCustomerId,
    ledgerLoading,
    isListRefreshing,
    paymentModalOpen,
    activeReceiptModalEntry,
    handleRefresh,
    onRefreshConfigChange,
  ]);

  // Register navigation leave guard during in-flight receipt POST
  useEffect(() => {
    if (!registerLeaveGuard) return undefined;
    const guard = (proceed) => {
      if (!paymentInFlightRef.current) {
        proceed?.();
      }
    };
    return registerLeaveGuard(guard);
  }, [registerLeaveGuard]);

  // Sync sticky footer bar inside Ledger view
  const batchSelectedInvoices = useMemo(
    () => invoices.filter((inv) => selectedIds.includes(inv.invoiceId)),
    [invoices, selectedIds]
  );

  const batchSelectedAmountPaise = useMemo(
    () =>
      batchSelectedInvoices.reduce(
        (sum, inv) => sum + Math.max(0, Math.round(Number(inv.balanceDuePaise) || 0)),
        0
      ),
    [batchSelectedInvoices]
  );

  const selectedInvoices = useMemo(
    () => (paymentCustomerOverride ? [paymentCustomerOverride] : batchSelectedInvoices),
    [paymentCustomerOverride, batchSelectedInvoices]
  );

  const handleOpenBatchPayment = useCallback(() => {
    recordActivity?.();
    setPaymentCustomerOverride(null);
    setPaymentModalOpen(true);
  }, [recordActivity]);

  useEffect(() => {
    if (!onStickyBarChange) return undefined;
    if (
      activeCustomerId &&
      !ledgerLoading &&
      !ledgerError &&
      invoices.length > 0 &&
      !paymentModalOpen &&
      !activeReceiptModalEntry
    ) {
      onStickyBarChange({
        selectedCount: batchSelectedInvoices.length,
        selectedAmountPaise: batchSelectedAmountPaise,
        disabled: ledgerLoading,
        onCollect: handleOpenBatchPayment,
      });
    } else {
      onStickyBarChange(null);
    }
    return () => {
      onStickyBarChange(null);
    };
  }, [
    activeCustomerId,
    ledgerLoading,
    ledgerError,
    invoices.length,
    batchSelectedInvoices.length,
    batchSelectedAmountPaise,
    paymentModalOpen,
    activeReceiptModalEntry,
    handleOpenBatchPayment,
    onStickyBarChange,
  ]);

  // Hardware Back navigation
  const handleBackStep = useCallback(() => {
    recordActivity?.();
    if (paymentModalOpen) {
      if (!paymentInFlightRef.current) {
        setPaymentModalOpen(false);
        setPaymentCustomerOverride(null);
      }
      return true;
    }
    if (activeReceiptModalEntry) {
      setActiveReceiptModalEntry(null);
      return true;
    }
    if (activeCustomerId) {
      setActiveCustomer(null);
      setInvoices([]);
      setSelectedIds([]);
      setCreditProfile(null);
      setLedgerError('');
      setSessionReceipts([]);
      setGeneration((n) => n + 1);
      return true;
    }
    onBackToDashboard?.();
    return true;
  }, [
    recordActivity,
    paymentModalOpen,
    activeReceiptModalEntry,
    activeCustomerId,
    onBackToDashboard,
  ]);

  const latestBackRef = useRef(handleBackStep);
  useEffect(() => {
    latestBackRef.current = handleBackStep;
  });

  useEffect(() => {
    const sub = BackHandler?.addEventListener?.('hardwareBackPress', () =>
      latestBackRef.current()
    );
    return () => sub?.remove?.();
  }, []);

  const handleOpenCustomer = (cust) => {
    recordActivity?.();
    Keyboard.dismiss();
    leaveScrollOffsetRef.current =
      typeof getScrollOffset === 'function' ? getScrollOffset() || 0 : 0;
    setBanner(null);
    setSessionReceipts([]);
    setInvoices([]);
    setSelectedIds([]);
    setCreditProfile(null);
    setLedgerError('');
    setActiveCustomer(cust);
    setLedgerGeneration((n) => n + 1);
    latestOnScrollToYRef.current?.(0);
  };

  const handleExportExcel = async () => {
    if (exportBusy || !canExport) return;
    recordActivity?.();
    setExportBusy(true);
    setBanner(null);
    try {
      const res = await exportAndShareCollectionsExcel({
        search: query.search,
        overdueOnly: query.overdueOnly,
      });
      if (!mountedRef.current) return;
      setBanner({
        tone: 'success',
        text: res.shared
          ? `Exported ${res.filename}.`
          : `Saved ${res.filename} to cache.`,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const classified = classifyCollectionsError(err, 'Failed to export collections.');
      setBanner({ tone: 'error', text: classified.userMessage });
    } finally {
      if (mountedRef.current) {
        setExportBusy(false);
      }
    }
  };

  const handleToggleOne = (invoiceId) => {
    recordActivity?.();
    setSelectedIds((prev) =>
      prev.includes(invoiceId) ? prev.filter((id) => id !== invoiceId) : [...prev, invoiceId]
    );
  };

  const handleToggleAll = () => {
    recordActivity?.();
    if (selectedIds.length === invoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(invoices.map((inv) => inv.invoiceId));
    }
  };

  const handleQuickCollectInvoice = (inv) => {
    recordActivity?.();
    setPaymentCustomerOverride(inv);
    setPaymentModalOpen(true);
  };

  const handleSubmitReceipt = async (payload) => {
    paymentInFlightRef.current = true;
    try {
      const res = await collectionsApi.recordReceipt(payload);
      if (!mountedRef.current) return;
      if (res && res.success === false) {
        throw new Error(res.message || 'Failed to record receipt.');
      }
      const receipt = res?.data || {};
      const updatedInvoices = Array.isArray(res?.updatedInvoices) ? res.updatedInvoices : [];
      const entry = { receipt, updatedInvoices };

      setPaymentModalOpen(false);
      setPaymentCustomerOverride(null);
      setSessionReceipts((prev) => [entry, ...prev]);
      setActiveReceiptModalEntry(entry);
      setBanner({
        tone: 'success',
        text: `Receipt ${receipt.receiptNumber || ''} recorded (${formatPaise(receipt.amountPaise)}).`,
      });
      // Refresh authoritative server balances & notify parent (e.g. Sales & Invoices)
      setLedgerGeneration((n) => n + 1);
      setGeneration((n) => n + 1);
      onReceiptRecorded?.(receipt, activeCustomer);
    } finally {
      paymentInFlightRef.current = false;
    }
  };

  const handleRefreshBalancesFromSheet = async () => {
    setPaymentModalOpen(false);
    setPaymentCustomerOverride(null);
    setLedgerGeneration((n) => n + 1);
    setGeneration((n) => n + 1);
  };

  const computedRemainingOutstanding = useMemo(() => {
    if (!activeCustomer) return null;
    if (invoices.length > 0) {
      return invoices.reduce((sum, inv) => sum + (inv.balanceDuePaise || 0), 0);
    }
    return activeCustomer.totalOutstandingPaise ?? 0;
  }, [activeCustomer, invoices]);

  if (activeCustomer) {
    return (
      <View style={styles.rootPad}>
        {!!banner && <CollectionsNotice tone={banner.tone} text={banner.text} />}
        <CustomerLedgerView
          customer={activeCustomer}
          creditProfile={creditProfile}
          invoices={invoices}
          selectedIds={selectedIds}
          sessionReceipts={sessionReceipts}
          loading={ledgerLoading}
          error={ledgerError}
          timeZone={timeZone}
          storeName={storeName}
          onBack={() => handleBackStep()}
          onRefresh={handleRefresh}
          onToggleOne={handleToggleOne}
          onToggleAll={handleToggleAll}
          onQuickCollectInvoice={handleQuickCollectInvoice}
          onOpenSessionReceipt={(entry) => setActiveReceiptModalEntry(entry)}
        />

        <RecordPaymentSheet
          visible={paymentModalOpen}
          customer={activeCustomer}
          selectedInvoices={selectedInvoices}
          timeZone={timeZone}
          onClose={() => {
            setPaymentModalOpen(false);
            setPaymentCustomerOverride(null);
          }}
          onSubmitReceipt={handleSubmitReceipt}
          onRefreshBalances={handleRefreshBalancesFromSheet}
        />

        <ReceiptConfirmationModal
          visible={Boolean(activeReceiptModalEntry)}
          receiptEntry={activeReceiptModalEntry}
          customer={activeCustomer}
          store={store}
          remainingOutstandingPaise={computedRemainingOutstanding}
          onClose={() => setActiveReceiptModalEntry(null)}
        />
      </View>
    );
  }

  const customers = latestList?.data || [];
  const summary = latestList?.summary || {
    totalOutstandingPaise: 0,
    totalOverduePaise: 0,
    customersWithOverdueCount: 0,
    totalCustomersCount: 0,
  };
  const pagination = latestList?.pagination || {
    page: query.page,
    limit: query.limit,
    total: 0,
    totalPages: 1,
  };
  const fromIdx = (pagination.page - 1) * pagination.limit + 1;

  return (
    <View style={styles.rootPad}>
      <CollectionsHeader
        title="Credit & Collections"
        subtitle={storeName || undefined}
        back={onBackToDashboard}
        onRefresh={handleRefresh}
        refreshBusy={!restrictedError && listLoading && !typing}
        canExport={canExport && !restrictedError && customers.length > 0}
        exportBusy={exportBusy}
        onExport={handleExportExcel}
      />

      {!!banner && <CollectionsNotice tone={banner.tone} text={banner.text} />}

      {restrictedError ? (
        <CollectionsEmptyOrError
          isLocked
          title="Collections unavailable"
          subtitle={restrictedError}
          actionLabel="Retry"
          onAction={handleRefresh}
        />
      ) : (
        <>
          <CollectionsSummaryCards summary={summary} />

          {/* Search & Overdue Filter Bar */}
          <View style={styles.filterCard}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color="#778396" />
              <TextInput
                style={styles.searchInput}
                accessibilityLabel="Search customers"
                placeholder="Search customer name, mobile, or code"
                placeholderTextColor="#788290"
                autoCorrect={false}
                autoCapitalize="none"
                value={searchInput}
                onChangeText={setSearchInput}
                returnKeyType="search"
                onSubmitEditing={() => Keyboard.dismiss()}
              />
              {!!searchInput && (
                <Pressable
                  onPress={() => setSearchInput('')}
                  accessibilityLabel="Clear search"
                  hitSlop={6}
                  style={styles.clearBtn}
                >
                  <Ionicons name="close" size={17} color={COLL_COLORS.muted} />
                </Pressable>
              )}
            </View>

            <View style={styles.filterChipsRow}>
              <Pressable
                onPress={() => {
                  if (query.overdueOnly) {
                    recordActivity?.();
                    setQuery((prev) => ({ ...prev, overdueOnly: false, page: 1 }));
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: !query.overdueOnly }}
                style={[
                  styles.modeChip,
                  !query.overdueOnly && styles.modeChipOrange,
                ]}
              >
                <Text
                  style={[
                    styles.modeChipText,
                    !query.overdueOnly && styles.modeChipTextActive,
                  ]}
                >
                  All Accounts
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (!query.overdueOnly) {
                    recordActivity?.();
                    setQuery((prev) => ({ ...prev, overdueOnly: true, page: 1 }));
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: query.overdueOnly }}
                style={[
                  styles.modeChip,
                  query.overdueOnly && styles.modeChipRed,
                ]}
              >
                <Text
                  style={[
                    styles.modeChipText,
                    query.overdueOnly && styles.modeChipTextActive,
                  ]}
                >
                  Overdue Only
                </Text>
              </Pressable>
            </View>
          </View>

          {listLoading ? (
            <CollectionsEmptyOrError
              loading
              title={typing ? 'Searching accounts…' : 'Loading receivables…'}
            />
          ) : latestList?.error ? (
            <CollectionsEmptyOrError
              iconName="alert-circle-outline"
              title="Could not load receivables"
              subtitle={latestList.error}
              actionLabel="Try Again"
              onAction={handleRefresh}
            />
          ) : customers.length === 0 ? (
            <CollectionsEmptyOrError
              iconName="checkmark-done-circle-outline"
              title="No outstanding balances found"
              subtitle={
                query.search || query.overdueOnly
                  ? 'No customers match your current search or overdue filter.'
                  : 'All customer credit invoices are currently settled.'
              }
              actionLabel={
                query.search
                  ? 'Clear Search'
                  : query.overdueOnly
                    ? 'Show All Accounts'
                    : undefined
              }
              onAction={() => {
                if (query.search) {
                  setSearchInput('');
                } else if (query.overdueOnly) {
                  setQuery((prev) => ({ ...prev, overdueOnly: false, page: 1 }));
                }
              }}
            />
          ) : (
            <>
              <View style={styles.countHeader}>
                <Text style={styles.countHeading}>
                  {query.overdueOnly ? 'Overdue Customers' : 'Customer Receivables'}
                </Text>
                <Text style={styles.countMeta}>
                  {fromIdx}
                  {customers.length > 1 ? `–${fromIdx + customers.length - 1}` : ''} of{' '}
                  {pagination.total}
                </Text>
              </View>

              {customers.map((cust) => (
                <CustomerCollectionCard
                  key={cust.customerId}
                  customer={cust}
                  onOpen={handleOpenCustomer}
                />
              ))}

              {/* Pagination Controls */}
              <View style={styles.paginationWrap}>
                <Pressable
                  onPress={() => setPageSizeOpen((v) => !v)}
                  style={styles.pageSizeBtn}
                >
                  <Text style={styles.pageMetaText}>Rows: </Text>
                  <Text style={styles.pageBoldText}>{pagination.limit}</Text>
                  <Ionicons name="chevron-down" size={14} color={COLL_COLORS.muted} />
                </Pressable>

                <View style={styles.pageNavRow}>
                  <Pressable
                    disabled={pagination.page <= 1}
                    onPress={() =>
                      setQuery((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                    }
                    accessibilityLabel="Previous page"
                    style={[styles.pageIconBtn, pagination.page <= 1 && styles.disabled]}
                  >
                    <Ionicons name="chevron-back" size={18} color={COLL_COLORS.ink} />
                  </Pressable>
                  <Text style={styles.pageBoldText}>
                    {pagination.page} / {pagination.totalPages}
                  </Text>
                  <Pressable
                    disabled={pagination.page >= pagination.totalPages}
                    onPress={() =>
                      setQuery((prev) => ({
                        ...prev,
                        page: Math.min(pagination.totalPages, prev.page + 1),
                      }))
                    }
                    accessibilityLabel="Next page"
                    style={[
                      styles.pageIconBtn,
                      pagination.page >= pagination.totalPages && styles.disabled,
                    ]}
                  >
                    <Ionicons name="chevron-forward" size={18} color={COLL_COLORS.ink} />
                  </Pressable>
                </View>
              </View>

              {pageSizeOpen ? (
                <View style={styles.pageSizeDrawer}>
                  {PAGE_SIZE_OPTIONS.map((sz) => (
                    <Pressable
                      key={sz}
                      onPress={() => {
                        setPageSizeOpen(false);
                        setQuery((prev) => ({ ...prev, limit: sz, page: 1 }));
                      }}
                      style={[
                        styles.pageSizeOption,
                        pagination.limit === sz && styles.pageSizeOptionActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.pageBoldText,
                          pagination.limit === sz && { color: COLL_COLORS.orangeDeep },
                        ]}
                      >
                        {sz}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rootPad: {
    gap: 12,
    paddingBottom: 18,
  },
  filterCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    padding: 12,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FAF8F5',
    borderWidth: 1,
    borderColor: '#E3DFD8',
    borderRadius: 12,
    paddingLeft: 12,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLL_COLORS.ink,
    paddingVertical: 8,
    paddingRight: 8,
  },
  clearBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeChip: {
    flex: 1,
    minHeight: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  modeChipOrange: {
    backgroundColor: COLL_COLORS.orange,
    borderColor: COLL_COLORS.orange,
  },
  modeChipRed: {
    backgroundColor: COLL_COLORS.red,
    borderColor: COLL_COLORS.red,
  },
  modeChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  modeChipTextActive: {
    color: '#FFFFFF',
  },
  countHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  countHeading: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  countMeta: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  paginationWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  pageSizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLL_COLORS.surface,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
  },
  pageNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLL_COLORS.surface,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageMetaText: {
    fontSize: 12.5,
    color: COLL_COLORS.muted,
  },
  pageBoldText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.ink,
  },
  pageSizeDrawer: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    padding: 5,
  },
  pageSizeOption: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageSizeOptionActive: {
    backgroundColor: COLL_COLORS.orangeSoft,
  },
  disabled: {
    opacity: 0.45,
  },
});

