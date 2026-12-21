import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { useSalesInvoices } from '../hooks/useSalesInvoices';
import { canAccessBilling } from '../utils/billingHelpers';
import {
  countActiveSalesFilters,
  SALES_BILL_TYPE_OPTIONS,
  SALES_PERIOD_OPTIONS,
  SALES_STATUS_OPTIONS,
} from '../utils/salesHelpers';
import SalesSummaryCards from '../components/sales/SalesSummaryCards';
import InvoiceCard from '../components/sales/InvoiceCard';
import SalesFilterSheet from '../components/sales/SalesFilterSheet';
import InvoiceDetailModal from '../components/sales/InvoiceDetailModal';
import ReceiptPrintModal from '../components/billing/ReceiptPrintModal';
import { COLORS } from '../utils/theme';

function findOptionLabel(options, id) {
  return options.find((opt) => opt.id === id)?.label || id;
}

export default function SalesScreen({
  entryIntent = null,
  externalRefreshNonce = 0,
  onNewBill,
  onBackToDashboard,
  onRefreshConfigChange,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const canCreateBill = canAccessBilling(user);
  const windowDims = useWindowDimensions();
  const screenWidth = Number(windowDims?.width) || 390;
  const useTwoByTwoStatus = screenWidth < 340;

  const {
    hasSalesAccess,
    invoices,
    pagination,
    filters,
    limit,
    loading,
    refreshing,
    error,
    forbidden,
    hasActiveFilters,
    updateFilter,
    applyFilters,
    resetFilters,
    setPage,
    refresh,
    pullToRefresh,
  } = useSalesInvoices({
    enabled: true,
    externalRefreshNonce,
  });

  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null); // { invoiceId, initialInvoice }
  const [printTarget, setPrintTarget] = useState(null); // { invoiceId, initialInvoice }

  const handledIntentNonceRef = useRef(null);
  const isMountedRef = useRef(true);
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Clear open modals safely when store changes
  useEffect(() => {
    let canceled = false;
    Promise.resolve().then(() => {
      if (canceled || !isMountedRef.current) return;
      setDetailTarget(null);
      setPrintTarget(null);
      setFilterSheetOpen(false);
    });
    return () => {
      canceled = true;
    };
  }, [currentStoreId]);

  // Connect AppShell pull-to-refresh while SalesScreen is mounted
  useEffect(() => {
    if (typeof onRefreshConfigChange !== 'function') return undefined;
    onRefreshConfigChange(
      hasSalesAccess && !forbidden
        ? { refreshing, onRefresh: pullToRefresh }
        : null
    );
    return () => {
      onRefreshConfigChange(null);
    };
  }, [hasSalesAccess, forbidden, refreshing, pullToRefresh, onRefreshConfigChange]);

  // Handle Billing PostSuccess "View Invoice" navigation intent
  const intentNonce = entryIntent?.nonce ?? null;
  const intentInvoiceId = entryIntent?.openInvoiceId ?? null;
  const intentInitialInvoice = entryIntent?.initialInvoice ?? null;

  useEffect(() => {
    if (
      !intentNonce ||
      !intentInvoiceId ||
      handledIntentNonceRef.current === intentNonce ||
      !hasSalesAccess
    ) {
      return undefined;
    }
    handledIntentNonceRef.current = intentNonce;
    let canceled = false;
    Promise.resolve().then(() => {
      if (canceled || !isMountedRef.current) return;
      setDetailTarget({
        invoiceId: intentInvoiceId,
        initialInvoice: intentInitialInvoice,
      });
    });
    return () => {
      canceled = true;
    };
  }, [intentNonce, intentInvoiceId, intentInitialInvoice, hasSalesAccess]);

  // Android hardware back closes nested modals first, preserving filters & scroll offset
  useEffect(() => {
    if (!BackHandler || typeof BackHandler.addEventListener !== 'function') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (printTarget) {
        setPrintTarget(null);
        return true;
      }
      if (detailTarget) {
        setDetailTarget(null);
        return true;
      }
      if (filterSheetOpen) {
        setFilterSheetOpen(false);
        return true;
      }
      if (typeof onBackToDashboard === 'function') {
        onBackToDashboard();
        return true;
      }
      return false;
    });

    return () => {
      sub?.remove?.();
    };
  }, [printTarget, detailTarget, filterSheetOpen, onBackToDashboard]);

  const handleOpenView = (invoice) => {
    const id = invoice?.id || invoice?._id;
    if (!id) return;
    recordActivity?.();
    setDetailTarget({
      invoiceId: id,
      initialInvoice: invoice,
    });
  };

  const handleOpenPrint = (invoice) => {
    const id = invoice?.id || invoice?._id;
    if (!id) return;
    recordActivity?.();
    setPrintTarget({
      invoiceId: id,
      initialInvoice: invoice,
    });
  };

  if (!hasSalesAccess || forbidden) {
    return (
      <View style={styles.stateCard}>
        <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
          <Ionicons name="lock-closed-outline" size={24} color={COLORS.error} />
        </View>
        <Text style={styles.stateTitle}>Not authorized</Text>
        <Text style={styles.stateMessage}>
          You do not have permission to view Sales &amp; Invoices.
        </Text>
        <Pressable
          onPress={() => {
            recordActivity?.();
            onBackToDashboard?.();
          }}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="home-outline" size={16} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Back to Dashboard</Text>
        </Pressable>
      </View>
    );
  }

  const activeFilterCount = countActiveSalesFilters(filters);
  const startIndex =
    pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endIndex = Math.min(
    pagination.total,
    (pagination.page - 1) * pagination.limit + invoices.length
  );

  return (
    <View style={styles.container}>
      {/* 1. Header Row */}
      <View style={styles.header}>
        <View style={styles.headerTitleBlock}>
          <View style={styles.titleRow}>
            <View style={styles.titleIconBadge}>
              <Ionicons name="receipt-outline" size={18} color={COLORS.primaryDark} />
            </View>
            <Text
              style={styles.screenTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              Sales &amp; Invoices
            </Text>
          </View>
          <Text style={styles.screenSubtitle} numberOfLines={1}>
            View, search, and manage posted bills.
          </Text>
        </View>

        {canCreateBill ? (
          <Pressable
            onPress={() => {
              recordActivity?.();
              onNewBill?.();
            }}
            accessibilityLabel="New Bill"
            style={({ pressed }) => [styles.newBillBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={17} color="#ffffff" />
            <Text style={styles.newBillBtnText}>New Bill</Text>
          </Pressable>
        ) : null}
      </View>

      {/* 2. Summary KPI Strip */}
      <SalesSummaryCards
        invoices={invoices}
        totalMatched={pagination.total}
        totalPages={pagination.totalPages}
      />

      {/* 3. Search & Filter Card */}
      <View style={styles.filterCard}>
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={16} color={COLORS.subtle} />
          <TextInput
            value={filters.search}
            onChangeText={(txt) => updateFilter('search', txt)}
            placeholder="Search invoice no., customer name or mobile..."
            placeholderTextColor={COLORS.subtle}
            accessibilityLabel="Search invoices"
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
          {filters.search ? (
            <Pressable
              onPress={() => updateFilter('search', '')}
              hitSlop={8}
              accessibilityLabel="Clear invoice search"
            >
              <Ionicons name="close-circle" size={17} color={COLORS.subtle} />
            </Pressable>
          ) : null}
        </View>

        {/* Row 2: Responsive Status Filter Pills (4-across >= 340dp, 2x2 on narrow < 340dp) */}
        <View style={useTwoByTwoStatus ? styles.statusRowWrapped : styles.statusRowSingle}>
          {SALES_STATUS_OPTIONS.map((opt) => {
            const active = filters.settlementStatus === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => updateFilter('settlementStatus', opt.id)}
                accessibilityLabel={`Filter status ${opt.label}`}
                style={[
                  useTwoByTwoStatus ? styles.statusPillGrid : styles.statusPillSingle,
                  active && styles.statusPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    active && styles.statusPillTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Row 3: Filters | Type | Period | Refresh */}
        <View style={styles.secondaryFilterRow}>
          <View style={styles.activeSummaryGroup}>
            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              accessibilityLabel="Open filter options"
              style={({ pressed }) => [
                styles.filterTriggerBtn,
                activeFilterCount > 0 && styles.filterTriggerBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="options-outline"
                size={14}
                color={activeFilterCount > 0 ? COLORS.primaryDark : COLORS.text}
              />
              <Text
                style={[
                  styles.filterTriggerText,
                  activeFilterCount > 0 && styles.filterTriggerTextActive,
                ]}
              >
                Filters
              </Text>
              {activeFilterCount > 0 ? (
                <View style={styles.filterCountBadge}>
                  <Text style={styles.filterCountText}>{activeFilterCount}</Text>
                </View>
              ) : null}
            </Pressable>

            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              accessibilityLabel="Bill type filter summary"
              style={({ pressed }) => [styles.quickTag, pressed && styles.pressed]}
            >
              <Text style={styles.quickTagText} numberOfLines={1}>
                Type: {findOptionLabel(SALES_BILL_TYPE_OPTIONS, filters.billType)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              accessibilityLabel="Period filter summary"
              style={({ pressed }) => [styles.quickTag, pressed && styles.pressed]}
            >
              <Text style={styles.quickTagText} numberOfLines={1}>
                {filters.fromDate || filters.toDate
                  ? `${filters.fromDate || '...'} → ${filters.toDate || '...'}`
                  : findOptionLabel(SALES_PERIOD_OPTIONS, filters.period)}
              </Text>
            </Pressable>
          </View>

          <View style={styles.utilityActions}>
            {hasActiveFilters ? (
              <Pressable
                onPress={resetFilters}
                accessibilityLabel="Reset filters"
                style={({ pressed }) => [styles.resetLinkBtn, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={14} color={COLORS.primaryDark} />
                <Text style={styles.resetLinkText}>Reset</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={refresh}
              disabled={loading}
              accessibilityLabel="Refresh invoices"
              style={({ pressed }) => [
                styles.iconRefreshBtn,
                pressed && styles.pressed,
                loading && styles.disabled,
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Ionicons name="reload-outline" size={16} color={COLORS.text} />
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {/* 4. Invoice List Content */}
      {loading && invoices.length === 0 ? (
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.stateTitle}>Loading invoices...</Text>
        </View>
      ) : error && invoices.length === 0 ? (
        <View style={styles.stateCard}>
          <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
            <Ionicons name="alert-circle-outline" size={24} color={COLORS.error} />
          </View>
          <Text style={styles.stateTitle}>Failed to load invoices</Text>
          <Text style={styles.stateMessage}>{error}</Text>
          <Pressable
            onPress={refresh}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={16} color={COLORS.text} />
            <Text style={styles.secondaryButtonText}>Try Again</Text>
          </Pressable>
        </View>
      ) : invoices.length === 0 ? (
        <View style={styles.stateCard}>
          <View style={[styles.stateIconBadge, { backgroundColor: COLORS.primarySoft }]}>
            <Ionicons name="receipt-outline" size={24} color={COLORS.primary} />
          </View>
          <Text style={styles.stateTitle}>No invoices found</Text>
          <Text style={styles.stateMessage}>
            {hasActiveFilters
              ? 'No invoices match your search or selected filters. Try adjusting them.'
              : 'No posted bills yet. Create a new bill to generate your first invoice.'}
          </Text>
          {hasActiveFilters ? (
            <Pressable
              onPress={resetFilters}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>Reset filters</Text>
            </Pressable>
          ) : canCreateBill ? (
            <Pressable
              onPress={() => {
                recordActivity?.();
                onNewBill?.();
              }}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={16} color="#ffffff" />
              <Text style={styles.primaryButtonText}>New Bill</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.listStack}>
          {error ? (
            <View style={styles.inlineErrorBanner}>
              <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
              <Text style={styles.inlineErrorText}>{error}</Text>
              <Pressable onPress={refresh}>
                <Text style={styles.inlineRetryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {invoices.map((inv) => {
            const key = inv.id || inv._id || inv.invoiceNumber;
            return (
              <InvoiceCard
                key={key}
                invoice={inv}
                onView={handleOpenView}
                onPrint={handleOpenPrint}
              />
            );
          })}

          {/* 5. Server-side Pagination Card */}
          <View style={styles.paginationCard}>
            <Text style={styles.paginationMeta}>
              Showing {startIndex}–{endIndex} of {pagination.total} invoices
            </Text>

            <View style={styles.paginationControls}>
              <Pressable
                disabled={loading || !pagination.hasPrev}
                onPress={() => setPage(pagination.page - 1)}
                accessibilityLabel="Previous invoices page"
                style={({ pressed }) => [
                  styles.pageBtn,
                  pressed && styles.pressed,
                  (loading || !pagination.hasPrev) && styles.disabled,
                ]}
              >
                <Ionicons name="chevron-back" size={15} color={COLORS.text} />
                <Text style={styles.pageBtnText}>Prev</Text>
              </Pressable>

              <Text style={styles.pageIndicator}>
                Page {pagination.page} / {pagination.totalPages}
              </Text>

              <Pressable
                disabled={loading || !pagination.hasNext}
                onPress={() => setPage(pagination.page + 1)}
                accessibilityLabel="Next invoices page"
                style={({ pressed }) => [
                  styles.pageBtn,
                  pressed && styles.pressed,
                  (loading || !pagination.hasNext) && styles.disabled,
                ]}
              >
                <Text style={styles.pageBtnText}>Next</Text>
                <Ionicons name="chevron-forward" size={15} color={COLORS.text} />
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Filter Bottom Sheet */}
      {filterSheetOpen ? (
        <SalesFilterSheet
          visible={filterSheetOpen}
          filters={filters}
          limit={limit}
          onApply={applyFilters}
          onReset={resetFilters}
          onClose={() => setFilterSheetOpen(false)}
        />
      ) : null}

      {/* Full Invoice Details Sheet */}
      {detailTarget?.invoiceId ? (
        <InvoiceDetailModal
          visible={Boolean(detailTarget?.invoiceId)}
          invoiceId={detailTarget.invoiceId}
          initialInvoice={detailTarget.initialInvoice}
          onPrint={(inv) => handleOpenPrint(inv)}
          onClose={() => setDetailTarget(null)}
        />
      ) : null}

      {/* Shared Receipt Print / PDF Share Modal (never posts duplicate sales) */}
      {printTarget?.invoiceId ? (
        <ReceiptPrintModal
          visible={Boolean(printTarget?.invoiceId)}
          invoiceId={printTarget.invoiceId}
          initialInvoice={printTarget.initialInvoice}
          onClose={() => setPrintTarget(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingBottom: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titleIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  screenTitle: {
    fontSize: 18.5,
    fontWeight: '800',
    color: COLORS.ink,
    flexShrink: 1,
  },
  screenSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 1,
  },
  newBillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    flexShrink: 0,
  },
  newBillBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  filterCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.ink,
    padding: 0,
  },
  statusRowSingle: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
    gap: 6,
    width: '100%',
  },
  statusRowWrapped: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
    width: '100%',
  },
  statusPillSingle: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  statusPillGrid: {
    width: '48.8%',
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  statusPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
    textAlign: 'center',
  },
  statusPillTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  secondaryFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    width: '100%',
  },
  activeSummaryGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  filterTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
  },
  filterTriggerBtnActive: {
    borderColor: '#f5c299',
    backgroundColor: COLORS.primarySoft,
  },
  filterTriggerText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  filterTriggerTextActive: {
    color: COLORS.primaryDark,
  },
  filterCountBadge: {
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterCountText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#ffffff',
  },
  quickTag: {
    minHeight: 30,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  quickTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  utilityActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  resetLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primarySoft,
  },
  resetLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  iconRefreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listStack: {
    gap: 10,
  },
  inlineErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 10,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  inlineRetryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  paginationCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
    alignItems: 'center',
  },
  paginationMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  paginationControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 10,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
  },
  pageBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  pageIndicator: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  stateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  stateIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  stateMessage: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
  },
  primaryButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
  },
  secondaryButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.48,
  },
});

