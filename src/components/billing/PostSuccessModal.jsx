import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import {
  canAccessSalesPrint,
  formatRupees,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

export default function PostSuccessModal({
  visible,
  invoice,
  receipt,
  onPrint,
  onViewInvoice,
  onNewBill,
  onViewDrafts,
  onClose,
}) {
  const { user } = useAuth();
  const canViewOrPrintInvoice = canAccessSalesPrint(user);

  if (!invoice) return null;

  const total = Number(invoice.totals?.total || 0);
  const customerName =
    invoice.customer?.name || invoice.walkIn?.name || 'Walk-in Customer';
  const customerMobile = invoice.customer?.mobile || invoice.walkIn?.mobile || '';

  const statusText =
    invoice.settlementStatus === 'settled'
      ? 'Bill Settled'
      : invoice.settlementStatus === 'part_paid'
        ? 'Part Paid'
        : 'Credit Posted';

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="fade"
      onRequestClose={onClose || onViewDrafts}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.checkCircle}>
              <Ionicons name="checkmark-circle" size={44} color={COLORS.success} />
            </View>

            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{statusText}</Text>
            </View>

            <Text style={styles.invoiceTitle}>
              Invoice {invoice.invoiceNumber}
            </Text>
            <Text style={styles.subtitle}>
              Sale confirmed and store inventory updated.
            </Text>

            <View style={styles.summaryCard}>
              <View style={styles.row}>
                <Text style={styles.label}>Customer</Text>
                <Text style={styles.value} numberOfLines={1}>
                  {customerName}
                  {customerMobile ? ` (${customerMobile})` : ''}
                </Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Bill Total</Text>
                <Text style={styles.totalValue}>{formatRupees(total)}</Text>
              </View>

              <View style={styles.row}>
                <Text style={styles.label}>Payment Mode</Text>
                <Text style={styles.value}>{invoice.payment?.mode || 'CASH'}</Text>
              </View>

              {Number(invoice.payment?.paidAmount || 0) > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.label}>Paid Amount</Text>
                  <Text style={[styles.value, { color: COLORS.success }]}>
                    {formatRupees(invoice.payment.paidAmount)}
                  </Text>
                </View>
              ) : null}

              {Number(invoice.payment?.changeReturned || 0) > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.label}>Change Returned</Text>
                  <Text style={[styles.value, { color: COLORS.teal }]}>
                    {formatRupees(invoice.payment.changeReturned)}
                  </Text>
                </View>
              ) : null}

              {Number(invoice.payment?.balanceAmount || 0) > 0 ? (
                <View style={styles.row}>
                  <Text style={styles.label}>Outstanding Due</Text>
                  <Text style={[styles.value, { color: COLORS.error }]}>
                    {formatRupees(invoice.payment.balanceAmount)}
                  </Text>
                </View>
              ) : null}

              {receipt?.receiptNumber ? (
                <View style={styles.receiptRow}>
                  <Text style={styles.receiptLabel}>Receipt Ref</Text>
                  <Text style={styles.receiptValue}>{receipt.receiptNumber}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.actions}>
              {canViewOrPrintInvoice ? (
                <Pressable
                  onPress={onPrint}
                  style={({ pressed }) => [styles.printBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="print-outline" size={18} color="#ffffff" />
                  <Text style={styles.printBtnText}>View / Print Receipt</Text>
                </Pressable>
              ) : (
                <View style={styles.permissionNote}>
                  <Ionicons name="lock-closed-outline" size={15} color={COLORS.muted} />
                  <Text style={styles.permissionNoteText}>
                    Detailed invoice print requires Sales module permission.
                  </Text>
                </View>
              )}

              {canViewOrPrintInvoice && typeof onViewInvoice === 'function' ? (
                <Pressable
                  onPress={onViewInvoice}
                  style={({ pressed }) => [styles.viewInvoiceBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="receipt-outline" size={17} color={COLORS.primaryDark} />
                  <Text style={styles.viewInvoiceBtnText}>View Invoice</Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={onNewBill}
                style={({ pressed }) => [styles.newBillBtn, pressed && styles.pressed]}
              >
                <Ionicons name="add-circle-outline" size={18} color="#ffffff" />
                <Text style={styles.newBillBtnText}>New Bill</Text>
              </Pressable>

              <Pressable
                onPress={onViewDrafts}
                style={({ pressed }) => [styles.draftsBtn, pressed && styles.pressed]}
              >
                <Ionicons name="list-outline" size={17} color={COLORS.text} />
                <Text style={styles.draftsBtnText}>Back to Drafts</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    maxHeight: '88%',
  },
  scrollContent: {
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  checkCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.successBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.success,
    textTransform: 'uppercase',
  },
  invoiceTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12.5,
    color: COLORS.muted,
    textAlign: 'center',
  },
  summaryCard: {
    width: '100%',
    backgroundColor: COLORS.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 7,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  label: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  value: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
    flexShrink: 1,
    textAlign: 'right',
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ink,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  receiptLabel: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  receiptValue: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  actions: {
    width: '100%',
    gap: 8,
    marginTop: 4,
  },
  printBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.teal,
    borderRadius: 12,
    paddingVertical: 12,
  },
  printBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  viewInvoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    borderRadius: 12,
    paddingVertical: 11,
  },
  viewInvoiceBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  newBillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
  newBillBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  draftsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingVertical: 11,
  },
  draftsBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  permissionNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 10,
  },
  permissionNoteText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.8,
  },
});

