import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { useReports } from '../hooks/useReports';
import {
  formatRangeButtonLabel,
  formatRangeDisplay,
  getStoreCurrentYearMonth,
  REPORT_TABS,
} from '../utils/reportHelpers';
import ReportDateRangeSheet from '../components/reports/ReportDateRangeSheet';
import ReportsInsightsTab from '../components/reports/ReportsInsightsTab';
import ReportsOverviewTab from '../components/reports/ReportsOverviewTab';
import ReportsProductsTab from '../components/reports/ReportsProductsTab';
import ReportsTaxTab from '../components/reports/ReportsTaxTab';
import { COLORS } from '../utils/theme';

export default function ReportsScreen({
  onBackToDashboard,
  onRefreshConfigChange,
}) {
  const { selectedStore, recordActivity } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  const [taxMonthByStore, setTaxMonthByStore] = useState({});

  const {
    isAdmin,
    currentStoreId,
    storeTimezone,
    rangeSelection,
    report,
    loading,
    refreshing,
    error,
    forbidden,
    applyPresetRange,
    applyCustomRange,
    refresh,
    pullToRefresh,
  } = useReports({ enabled: true });

  const storeName = selectedStore?.name || '';
  const selectedTaxMonth =
    (currentStoreId && taxMonthByStore[currentStoreId]) ||
    getStoreCurrentYearMonth(storeTimezone);

  const handleChangeTaxMonth = (nextMonth) => {
    if (!currentStoreId || !nextMonth) return;
    recordActivity?.();
    setTaxMonthByStore((prev) => ({
      ...prev,
      [currentStoreId]: nextMonth,
    }));
  };

  // Close open range sheet safely when active store switches
  useEffect(() => {
    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled) {
        setDateSheetOpen(false);
      }
    });
    return () => {
      canceled = true;
    };
  }, [currentStoreId]);

  // Connect AppShell pull-to-refresh on analytics tabs (Tax manages independent exports).
  // Keep cleanup unmount-only so switching tabs or refreshing does not emit transient null configs.
  useEffect(() => {
    if (typeof onRefreshConfigChange !== 'function') return undefined;
    const allowPullRefresh = isAdmin && !forbidden && activeTab !== 'tax';
    onRefreshConfigChange(
      allowPullRefresh ? { refreshing, onRefresh: pullToRefresh } : null
    );
    return undefined;
  }, [
    isAdmin,
    forbidden,
    activeTab,
    refreshing,
    pullToRefresh,
    onRefreshConfigChange,
  ]);

  useEffect(() => {
    if (typeof onRefreshConfigChange !== 'function') return undefined;
    return () => {
      onRefreshConfigChange(null);
    };
  }, [onRefreshConfigChange]);

  // Hardware back navigation: close modal -> overview tab -> dashboard
  useEffect(() => {
    if (!BackHandler || typeof BackHandler.addEventListener !== 'function') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dateSheetOpen) {
        setDateSheetOpen(false);
        return true;
      }
      if (activeTab !== 'overview') {
        setActiveTab('overview');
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
  }, [dateSheetOpen, activeTab, onBackToDashboard]);

  if (!isAdmin || forbidden) {
    return (
      <View style={styles.stateCard}>
        <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
          <Ionicons name="lock-closed-outline" size={24} color={COLORS.error} />
        </View>
        <Text style={styles.stateTitle}>Reports access restricted</Text>
        <Text style={styles.stateMessage}>
          Store Admin permission is required to view financial analytics, profit margins, and GST tax exports.
        </Text>
        <Pressable
          onPress={() => {
            recordActivity?.();
            onBackToDashboard?.();
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="home-outline" size={16} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Back to Dashboard</Text>
        </Pressable>
      </View>
    );
  }

  const rangeLabel = formatRangeButtonLabel(rangeSelection);
  const rangeSummaryText =
    activeTab === 'tax'
      ? `Independent GST & tax filings${storeName ? ` • ${storeName}` : ''}`
      : formatRangeDisplay(rangeSelection, report?.range);

  const hasLoadedData = Boolean(report?.range?.startDate);
  const showInitialLoading =
    activeTab !== 'tax' && loading && !hasLoadedData && !error;

  return (
    <View style={styles.root}>
      {/* Top Header + Calendar Range Control */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={styles.screenTitle}>Reports</Text>
          <Text style={styles.screenSubtitle} numberOfLines={1}>
            {rangeSummaryText}
          </Text>
        </View>

        <Pressable
          onPress={() => {
            recordActivity?.();
            setDateSheetOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Change report date range (${rangeLabel})`}
          accessibilityHint="Opens preset and custom date range selector"
          style={({ pressed }) => [
            styles.rangeButton,
            activeTab === 'tax' && styles.rangeButtonMuted,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="calendar-outline" size={16} color={COLORS.primaryDark} />
          <Text style={styles.rangeButtonText} numberOfLines={1}>
            {rangeLabel}
          </Text>
          <Ionicons name="chevron-down" size={14} color={COLORS.muted} />
        </Pressable>
      </View>

      {/* 4 Equal Text Tabs with Short Centered Orange Bottom Bar */}
      <View style={styles.tabBar} accessibilityRole="tablist">
        {REPORT_TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                recordActivity?.();
                setActiveTab(tab.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [
                styles.tabItem,
                pressed && styles.tabItemPressed,
              ]}
            >
              <Text
                style={[styles.tabLabel, isActive && styles.tabLabelActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
              <View
                style={[
                  styles.tabIndicator,
                  isActive && styles.tabIndicatorActive,
                ]}
              />
            </Pressable>
          );
        })}
      </View>

      {/* Updating Status Indicator (when switching range after initial load) */}
      {activeTab !== 'tax' && loading && hasLoadedData && !error ? (
        <View style={styles.updatingBanner}>
          <ActivityIndicator size="small" color={COLORS.primaryDark} />
          <Text style={styles.updatingText}>Updating analytics...</Text>
        </View>
      ) : null}

      {/* Error State for Summary Tabs */}
      {activeTab !== 'tax' && error ? (
        <View style={styles.errorCard}>
          <View style={styles.errorRow}>
            <View style={[styles.stateIconBadgeSmall, { backgroundColor: COLORS.errorBg }]}>
              <Ionicons name="alert-circle-outline" size={20} color={COLORS.error} />
            </View>
            <View style={styles.errorTextWrap}>
              <Text style={styles.errorTitle}>Could not load reports</Text>
              <Text style={styles.errorMessage}>{error}</Text>
            </View>
          </View>
          <Pressable
            onPress={() => {
              recordActivity?.();
              refresh();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh" size={15} color="#ffffff" />
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : showInitialLoading ? (
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingTitle}>Loading report analytics...</Text>
          <Text style={styles.stateMessage}>
            Fetching store revenue, category mix, and comparisons.
          </Text>
        </View>
      ) : null}

      {/* Active Tab Content */}
      {!error && !showInitialLoading && activeTab === 'overview' ? (
        <ReportsOverviewTab
          report={report}
          rangeSelection={rangeSelection}
          loading={loading}
        />
      ) : null}

      {!error && !showInitialLoading && activeTab === 'insights' ? (
        <ReportsInsightsTab
          report={report}
          storeId={currentStoreId || ''}
          loading={loading}
        />
      ) : null}

      {!error && !showInitialLoading && activeTab === 'products' ? (
        <ReportsProductsTab
          topProducts={report?.topProducts}
          fullTotals={report?.fullTotals}
          isAdmin={isAdmin}
          loading={loading}
        />
      ) : null}

      {activeTab === 'tax' ? (
        <ReportsTaxTab
          selectedMonth={selectedTaxMonth}
          onChangeMonth={handleChangeTaxMonth}
          isAdmin={isAdmin}
          storeId={currentStoreId || ''}
          storeName={storeName}
        />
      ) : null}

      {/* Date Range Selector Sheet (mounted only when open so draft inputs reset cleanly) */}
      {dateSheetOpen ? (
        <ReportDateRangeSheet
          visible={dateSheetOpen}
          rangeSelection={rangeSelection}
          loadedRange={report?.range}
          onApplyPreset={(preset) => {
            applyPresetRange(preset);
          }}
          onApplyCustomRange={({ startDate, endDate }) => {
            applyCustomRange({ startDate, endDate });
          }}
          onClose={() => setDateSheetOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
    paddingBottom: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.3,
  },
  screenSubtitle: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.muted,
  },
  rangeButton: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rangeButtonMuted: {
    opacity: 0.72,
  },
  rangeButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
    maxWidth: 112,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 4,
  },
  tabItem: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 11,
    paddingBottom: 4,
    paddingHorizontal: 4,
  },
  tabItemPressed: {
    opacity: 0.75,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
  },
  tabLabelActive: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  tabIndicator: {
    marginTop: 6,
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'transparent',
  },
  tabIndicatorActive: {
    backgroundColor: COLORS.primary,
  },
  updatingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primarySoft,
    borderColor: '#fed7aa',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  updatingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  stateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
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
  stateIconBadgeSmall: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
  },
  loadingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
    marginTop: 4,
  },
  stateMessage: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
  primaryButton: {
    marginTop: 6,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    padding: 16,
    gap: 12,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  errorTextWrap: {
    flex: 1,
    gap: 2,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  errorMessage: {
    fontSize: 13,
    color: COLORS.error,
    lineHeight: 18,
  },
  retryButton: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.84,
  },
});

