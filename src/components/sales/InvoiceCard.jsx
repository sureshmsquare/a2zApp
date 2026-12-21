import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatRupees } from '../../utils/billingHelpers';
import {
  formatInvoiceDateTime,
  formatPaymentMode,
  getBillTypeMeta,
  getInvoiceCustomerDisplay,
  getSettlementStatusMeta,
} from '../../utils/salesHelpers';
import { COLORS } from '../../utils/theme';

export default function InvoiceCard({ invoice, onView, onPrint }) {
  if (!invoice) return null;

  const customer = getInvoiceCustomerDisplay(invoice);
  const statusMeta = getSettlementStatusMeta(invoice.settlementStatus);
  const billMeta = getBillTypeMeta(invoice.billType);
  const paymentModeLabel = formatPaymentMode(invoice.payment?.mode, invoice.billType);

  const totalAmount = Number(invoice.totals?.total || 0);
  const paidAmount = Number(invoice.payment?.paidAmount || 0);
  const balanceAmount = Number(invoice.payment?.balanceAmount || 0);
  const showSplitFinancials = invoice.billType === 'credit' || balanceAmount > 0;
  const itemCount = invoice.totals?.itemCount ?? invoice.lines?.length ?? 0;

  return (
    <Pressable
      onPress={() => onView?.(invoice)}
      accessibilityRole="button"
      accessibilityLabel={`Open invoice ${invoice.invoiceNumber}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      {/* Top Row: Invoice Number + Status / Bill Type Badges */}
      <View style={styles.topRow}>
        <View style={styles.numberGroup}>
          <Text style={styles.invoiceNumber} numberOfLines={1}>
            {invoice.invoiceNumber}
          </Text>
          {invoice.isOverdue ? (
            <View style={styles.overduePill}>
              <Text style={styles.overdueText}>
                Overdue{invoice.overdueDays ? ` ${invoice.overdueDays}d` : ''}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.badgeGroup}>
          <View
            style={[
              styles.badge,
              { backgroundColor: billMeta.bg, borderColor: billMeta.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: billMeta.text }]}>
              {billMeta.label}
            </Text>
          </View>

          <View
            style={[
              styles.badge,
              { backgroundColor: statusMeta.bg, borderColor: statusMeta.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: statusMeta.text }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>
      </View>

      {/* Date & Time + Payment Mode */}
      <View style={styles.metaRow}>
        <Text style={styles.dateText} numberOfLines={1}>
          {formatInvoiceDateTime(invoice.postingDate || invoice.createdAt)}
        </Text>
        <View style={styles.modeChip}>
          <Text style={styles.modeChipText}>{paymentModeLabel}</Text>
        </View>
      </View>

      {/* Customer & Amount Row */}
      <View style={styles.mainRow}>
        <View style={styles.customerCol}>
          <Text style={styles.customerName} numberOfLines={1}>
            {customer.name}
          </Text>
          <Text style={styles.customerMeta} numberOfLines={1}>
            {[
              customer.mobile || (customer.isWalkIn ? 'Walk-in counter' : ''),
              itemCount > 0 ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : '',
            ]
              .filter(Boolean)
              .join(' • ')}
          </Text>
        </View>

        <View style={styles.amountCol}>
          <Text
            style={styles.totalAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            {formatRupees(totalAmount)}
          </Text>
          {showSplitFinancials ? (
            <Text style={styles.balanceSubtext} numberOfLines={1}>
              Paid {formatRupees(paidAmount)}
              {balanceAmount > 0 ? ` • Due ${formatRupees(balanceAmount)}` : ''}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Footer Quick Actions */}
      <View style={styles.actionsRow}>
        <Pressable
          onPress={(e) => {
            e?.stopPropagation?.();
            onView?.(invoice);
          }}
          accessibilityLabel={`View ${invoice.invoiceNumber}`}
          style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
        >
          <Ionicons name="eye-outline" size={15} color={COLORS.text} />
          <Text style={styles.actionBtnText}>View</Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e?.stopPropagation?.();
            onPrint?.(invoice);
          }}
          accessibilityLabel={`Print ${invoice.invoiceNumber}`}
          style={({ pressed }) => [
            styles.actionBtn,
            styles.printActionBtn,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="print-outline" size={15} color={COLORS.primaryDark} />
          <Text style={[styles.actionBtnText, styles.printActionText]}>Print</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 8,
  },
  cardPressed: {
    backgroundColor: COLORS.primaryTint,
    borderColor: '#f5c299',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  numberGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  invoiceNumber: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  overduePill: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  overdueText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.error,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dateText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
    flex: 1,
  },
  modeChip: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  modeChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  customerCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  customerName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  customerMeta: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  amountCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 2,
  },
  totalAmount: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  balanceSubtext: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  printActionBtn: {
    borderColor: '#f5c299',
    backgroundColor: COLORS.primarySoft,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  printActionText: {
    color: COLORS.primaryDark,
  },
  pressed: {
    opacity: 0.78,
  },
});

