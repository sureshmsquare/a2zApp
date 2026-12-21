import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatPaise } from '../../utils/collectionsModel';
import { COLORS } from '../../utils/theme';

export const COLL_COLORS = {
  bg: '#FFF8EF',
  surface: '#FFFFFF',
  ink: '#171E2D',
  muted: '#606C7E',
  line: '#E9E6E1',
  orange: COLORS.primary || '#ed7922',
  orangeDeep: '#CC5205',
  orangeSoft: '#FFF0DF',
  green: '#087968',
  greenBg: '#E1F6ED',
  red: '#B72C39',
  redBg: '#FFEAEC',
  amber: '#8C5300',
  amberBg: '#FFF3D6',
};

export function CollectionsHeader({
  title,
  subtitle,
  back,
  onRefresh,
  refreshBusy = false,
  canExport = false,
  exportBusy = false,
  onExport,
}) {
  return (
    <View style={styles.headerRow}>
      {back ? (
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={6}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={20} color={COLL_COLORS.ink} />
        </Pressable>
      ) : null}

      <View style={styles.headerMeta}>
        <Text accessibilityRole="header" style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>

      <View style={styles.headerActions}>
        {canExport && onExport ? (
          <Pressable
            onPress={onExport}
            disabled={exportBusy || refreshBusy}
            accessibilityRole="button"
            accessibilityLabel="Export Excel"
            hitSlop={6}
            style={({ pressed }) => [
              styles.exportBtn,
              (exportBusy || refreshBusy) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {exportBusy ? (
              <ActivityIndicator size="small" color={COLL_COLORS.orangeDeep} />
            ) : (
              <Ionicons name="download-outline" size={16} color={COLL_COLORS.orangeDeep} />
            )}
            <Text style={styles.exportBtnText}>Excel</Text>
          </Pressable>
        ) : null}

        {onRefresh ? (
          <Pressable
            onPress={onRefresh}
            disabled={refreshBusy}
            accessibilityRole="button"
            accessibilityLabel="Refresh"
            hitSlop={6}
            style={({ pressed }) => [
              styles.iconBtn,
              refreshBusy && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {refreshBusy ? (
              <ActivityIndicator size="small" color={COLL_COLORS.orange} />
            ) : (
              <Ionicons name="refresh" size={19} color={COLL_COLORS.ink} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function CollectionsNotice({ text, tone = 'info', actionLabel, onAction }) {
  if (!text) return null;
  const isError = tone === 'error';
  const isSuccess = tone === 'success';
  const bg = isError ? '#FFECE7' : isSuccess ? COLL_COLORS.greenBg : COLL_COLORS.amberBg;
  const fg = isError ? COLL_COLORS.red : isSuccess ? COLL_COLORS.green : COLL_COLORS.amber;
  const icon = isError
    ? 'alert-circle-outline'
    : isSuccess
      ? 'checkmark-circle-outline'
      : 'information-circle-outline';

  return (
    <View style={[styles.noticeCard, { backgroundColor: bg, borderColor: `${fg}30` }]}>
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[styles.noticeText, { color: fg }]}>{text}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={6} style={styles.noticeActionBtn}>
          <Text style={[styles.noticeActionText, { color: fg }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CollectionsSummaryCards({ summary }) {
  const { width } = useWindowDimensions();
  const compact = width < 350;
  const totalOutstanding = summary?.totalOutstandingPaise || 0;
  const totalOverdue = summary?.totalOverduePaise || 0;
  const overdueCustomers = summary?.customersWithOverdueCount || 0;
  const totalCustomers = summary?.totalCustomersCount || 0;

  return (
    <View style={styles.summaryWrap}>
      <View style={[styles.summaryGrid, compact && styles.summaryGridStacked]}>
        <View style={[styles.kpiCard, styles.kpiCardOrange]}>
          <View style={styles.kpiTopRow}>
            <View style={[styles.kpiIconCircle, { backgroundColor: COLL_COLORS.orangeSoft }]}>
              <Ionicons name="wallet-outline" size={18} color={COLL_COLORS.orangeDeep} />
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Total Outstanding
            </Text>
          </View>
          <Text style={styles.kpiValueDark} numberOfLines={1} adjustsFontSizeToFit>
            {formatPaise(totalOutstanding)}
          </Text>
          <Text style={styles.kpiCaption} numberOfLines={1}>
            Across {totalCustomers} {totalCustomers === 1 ? 'customer' : 'customers'}
          </Text>
        </View>

        <View
          style={[
            styles.kpiCard,
            totalOverdue > 0 ? styles.kpiCardRed : styles.kpiCardGreen,
          ]}
        >
          <View style={styles.kpiTopRow}>
            <View
              style={[
                styles.kpiIconCircle,
                {
                  backgroundColor:
                    totalOverdue > 0 ? COLL_COLORS.redBg : COLL_COLORS.greenBg,
                },
              ]}
            >
              <Ionicons
                name={totalOverdue > 0 ? 'time-outline' : 'checkmark-done-outline'}
                size={18}
                color={totalOverdue > 0 ? COLL_COLORS.red : COLL_COLORS.green}
              />
            </View>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Total Overdue
            </Text>
          </View>
          <Text
            style={[
              styles.kpiValueDark,
              { color: totalOverdue > 0 ? COLL_COLORS.red : COLL_COLORS.green },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatPaise(totalOverdue)}
          </Text>
          <Text style={styles.kpiCaption} numberOfLines={1}>
            {overdueCustomers} overdue {overdueCustomers === 1 ? 'account' : 'accounts'}
          </Text>
        </View>
      </View>
    </View>
  );
}

export function CustomerCollectionCard({ customer, onOpen }) {
  const { width } = useWindowDimensions();
  const compact = width < 345;
  const hasOverdue = (customer?.totalOverduePaise || 0) > 0;
  const oldestDays = customer?.oldestOverdueDays || 0;
  const invoiceCount = customer?.invoiceCount || 0;

  return (
    <Pressable
      onPress={() => onOpen?.(customer)}
      accessibilityRole="button"
      accessibilityLabel={`View ledger for ${customer.name}`}
      style={({ pressed }) => [styles.customerCard, pressed && styles.pressedCard]}
    >
      <View style={styles.customerTopRow}>
        <View style={styles.customerIdentity}>
          <Text style={styles.customerName} numberOfLines={1}>
            {customer.name}
          </Text>
          <View style={styles.customerSubMeta}>
            {!!customer.mobile && (
              <Text style={styles.customerMobile}>{customer.mobile}</Text>
            )}
            {!!customer.customerCode && (
              <View style={styles.codePill}>
                <Text style={styles.codePillText}>{customer.customerCode}</Text>
              </View>
            )}
          </View>
        </View>

        <View
          style={[
            styles.ageBadge,
            hasOverdue ? styles.ageBadgeRed : styles.ageBadgeNeutral,
          ]}
        >
          <Ionicons
            name={hasOverdue ? 'alert-circle-outline' : 'checkmark-circle-outline'}
            size={13}
            color={hasOverdue ? COLL_COLORS.red : COLL_COLORS.green}
          />
          <Text
            style={[
              styles.ageBadgeText,
              { color: hasOverdue ? COLL_COLORS.red : COLL_COLORS.green },
            ]}
          >
            {oldestDays > 0
              ? `${oldestDays} ${oldestDays === 1 ? 'day' : 'days'} overdue`
              : 'Current'}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.balanceStrip,
          compact && styles.balanceStripCompact,
          hasOverdue && styles.balanceStripOverdue,
        ]}
      >
        <View style={styles.balanceCell}>
          <Text style={styles.balanceLabel}>Total Outstanding</Text>
          <Text style={styles.balanceAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatPaise(customer.totalOutstandingPaise)}
          </Text>
        </View>

        <View style={styles.balanceDivider} />

        <View style={styles.balanceCell}>
          <Text style={styles.balanceLabel}>Overdue Amount</Text>
          <Text
            style={[
              styles.balanceAmount,
              hasOverdue ? { color: COLL_COLORS.red } : { color: COLL_COLORS.muted },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatPaise(customer.totalOverduePaise)}
          </Text>
        </View>
      </View>

      <View style={styles.customerCardFooter}>
        <View style={styles.billCountPill}>
          <Ionicons name="document-text-outline" size={14} color={COLL_COLORS.muted} />
          <Text style={styles.billCountText}>
            {invoiceCount} open {invoiceCount === 1 ? 'bill' : 'bills'}
          </Text>
        </View>

        <View style={styles.collectCtaChip}>
          <Text style={styles.collectCtaText}>View Ledger &amp; Collect</Text>
          <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
        </View>
      </View>
    </Pressable>
  );
}

export function CollectionsEmptyOrError({
  iconName = 'file-tray-outline',
  title,
  subtitle,
  actionLabel,
  onAction,
  loading = false,
  isLocked = false,
}) {
  return (
    <View style={styles.centerCard}>
      <View style={styles.centerIconBox}>
        {loading ? (
          <ActivityIndicator size="large" color={COLL_COLORS.orange} />
        ) : (
          <Ionicons
            name={isLocked ? 'lock-closed-outline' : iconName}
            size={28}
            color={COLL_COLORS.orangeDeep}
          />
        )}
      </View>
      <Text style={styles.centerTitle}>{title}</Text>
      {!!subtitle && <Text style={styles.centerSub}>{subtitle}</Text>}
      {actionLabel && onAction && !loading ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [styles.centerActionBtn, pressed && styles.pressed]}
        >
          <Text style={styles.centerActionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function CollectionsStickyBar({
  selectedCount = 0,
  selectedAmountPaise = 0,
  disabled = false,
  onCollect,
}) {
  const canCollect = !disabled && selectedCount > 0 && selectedAmountPaise > 0;

  return (
    <View style={styles.stickyFooter}>
      <View style={styles.stickySummary}>
        <Text style={styles.stickyMeta}>
          {selectedCount} {selectedCount === 1 ? 'invoice' : 'invoices'} selected
        </Text>
        <Text style={styles.stickyAmount} numberOfLines={1} adjustsFontSizeToFit>
          {formatPaise(selectedAmountPaise)}
        </Text>
      </View>

      <Pressable
        onPress={onCollect}
        disabled={!canCollect}
        accessibilityRole="button"
        accessibilityLabel="Collect Payment"
        style={({ pressed }) => [
          styles.stickyCollectBtn,
          !canCollect && styles.disabled,
          pressed && canCollect && styles.pressed,
        ]}
      >
        <Ionicons name="wallet-outline" size={18} color="#FFFFFF" />
        <Text style={styles.stickyCollectText}>Collect Payment</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 4,
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    color: COLL_COLORS.muted,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLL_COLORS.surface,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportBtn: {
    height: 40,
    paddingHorizontal: 11,
    borderRadius: 13,
    backgroundColor: COLL_COLORS.orangeSoft,
    borderWidth: 1,
    borderColor: '#F3CFA6',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  exportBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 13,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  noticeActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  noticeActionText: {
    fontSize: 12.5,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  summaryWrap: {
    gap: 10,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryGridStacked: {
    flexDirection: 'column',
  },
  kpiCard: {
    flex: 1,
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    gap: 5,
    shadowColor: '#633F2C',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  kpiCardOrange: {
    borderColor: '#F3DEC6',
  },
  kpiCardRed: {
    borderColor: '#F4C8CD',
  },
  kpiCardGreen: {
    borderColor: '#CBEADD',
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  kpiIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  kpiValueDark: {
    fontSize: 20,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  kpiCaption: {
    fontSize: 11.5,
    fontWeight: '500',
    color: COLL_COLORS.muted,
  },
  customerCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    gap: 11,
    shadowColor: '#633F2C',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    elevation: 1,
  },
  pressedCard: {
    opacity: 0.88,
    transform: [{ scale: 0.995 }],
  },
  customerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  customerIdentity: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  customerName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    letterSpacing: -0.2,
  },
  customerSubMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  customerMobile: {
    fontSize: 12.5,
    fontWeight: '500',
    color: COLL_COLORS.muted,
    fontVariant: ['tabular-nums'],
  },
  codePill: {
    backgroundColor: '#F3F4F6',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  codePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  ageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ageBadgeRed: {
    backgroundColor: COLL_COLORS.redBg,
  },
  ageBadgeNeutral: {
    backgroundColor: COLL_COLORS.greenBg,
  },
  ageBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  balanceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F5',
    borderRadius: 13,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#EFECE6',
    gap: 10,
  },
  balanceStripCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  balanceStripOverdue: {
    backgroundColor: '#FFF8F8',
    borderColor: '#F5D5D8',
  },
  balanceCell: {
    flex: 1,
    gap: 2,
  },
  balanceDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#E5E1DA',
  },
  balanceLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  balanceAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  customerCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  billCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#F5F4F1',
  },
  billCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  collectCtaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLL_COLORS.orange,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
  },
  collectCtaText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  centerCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  centerIconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: COLL_COLORS.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    textAlign: 'center',
  },
  centerSub: {
    fontSize: 13,
    color: COLL_COLORS.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
  centerActionBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLL_COLORS.orangeSoft,
  },
  centerActionText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  stickyFooter: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: COLL_COLORS.line,
    paddingHorizontal: 16,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    shadowColor: '#633F2C',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: -2 },
    shadowRadius: 6,
    elevation: 6,
  },
  stickySummary: {
    flex: 1,
    minWidth: 0,
  },
  stickyMeta: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  stickyAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  stickyCollectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLL_COLORS.orange,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
  },
  stickyCollectText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.45,
  },
});

