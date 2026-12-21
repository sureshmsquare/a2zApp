import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { prepareShareableInvoicePdf } from '../../utils/receiptPdfShare';
import {
  buildCollectionReceiptHtml,
  formatDateTime,
  formatPaise,
} from '../../utils/collectionsModel';
import { COLL_COLORS, CollectionsNotice } from './CollectionsUi';

export default function ReceiptConfirmationModal({
  visible,
  receiptEntry,
  customer,
  store,
  remainingOutstandingPaise = null,
  onClose,
}) {
  const [busyAction, setBusyAction] = useState(null); // 'share' | 'print' | null
  const [actionError, setActionError] = useState('');

  if (!visible || !receiptEntry?.receipt) return null;

  const { receipt, updatedInvoices = [] } = receiptEntry;
  const allocations = Array.isArray(receipt.allocations) ? receipt.allocations : [];
  const updatedMap = new Map(updatedInvoices.map((u) => [String(u.invoiceId), u]));

  const handlePrint = async () => {
    if (busyAction) return;
    setBusyAction('print');
    setActionError('');
    try {
      const html = buildCollectionReceiptHtml({
        receipt,
        customer,
        store,
        updatedInvoices,
        remainingOutstandingPaise,
      });
      await Print.printAsync({ html });
    } catch (err) {
      setActionError(err?.message || 'Unable to open print preview.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePdf = async () => {
    if (busyAction) return;
    setBusyAction('share');
    setActionError('');
    try {
      const html = buildCollectionReceiptHtml({
        receipt,
        customer,
        store,
        updatedInvoices,
        remainingOutstandingPaise,
      });
      const isThermal = store?.receiptSettings?.billLayout !== 'A4';
      const prepared = await prepareShareableInvoicePdf({
        html,
        width: isThermal ? 226 : 595,
        invoiceNumber: receipt.receiptNumber || 'Receipt',
      });
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        setActionError('Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(prepared.uri, {
        mimeType: 'application/pdf',
        dialogTitle: receipt.receiptNumber || 'Collection Receipt',
        UTI: 'com.adobe.pdf',
      });
    } catch (err) {
      setActionError(err?.message || 'Unable to share receipt PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busyAction) onClose?.();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topSuccessBanner}>
            <View style={styles.checkCircle}>
              <Ionicons name="checkmark" size={26} color="#FFFFFF" />
            </View>
            <Text style={styles.successTitle}>Payment Recorded</Text>
            <Text style={styles.successAmount}>
              {formatPaise(receipt.amountPaise)}
            </Text>
            <Text style={styles.receiptNumber}>
              Receipt #{receipt.receiptNumber} · {receipt.mode}
            </Text>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Customer</Text>
              <Text style={styles.detailValue}>{customer?.name || 'Customer'}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Recorded At</Text>
              <Text style={styles.detailValue}>
                {formatDateTime(receipt.receiptDate, store?.timezone)}
              </Text>
            </View>
            {!!receipt.reference && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Reference</Text>
                <Text style={styles.detailValue}>{receipt.reference}</Text>
              </View>
            )}
            {remainingOutstandingPaise !== null && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Remaining Balance</Text>
                <Text style={[styles.detailValue, { color: COLL_COLORS.ink, fontWeight: '800' }]}>
                  {formatPaise(remainingOutstandingPaise)}
                </Text>
              </View>
            )}

            <View style={styles.divider} />
            <Text style={styles.allocTitle}>
              Applied to {allocations.length} {allocations.length === 1 ? 'Invoice' : 'Invoices'}
            </Text>

            {allocations.map((a, idx) => {
              const upd = updatedMap.get(String(a.invoiceId));
              return (
                <View key={String(a.invoiceId || idx)} style={styles.allocRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.allocInv}>{a.invoiceNumber}</Text>
                    {upd ? (
                      <Text style={styles.allocSub}>
                        Balance left: {formatPaise(upd.balanceDuePaise)} (
                        {String(upd.settlementStatus || '').replace('_', ' ')})
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.allocPaid}>{formatPaise(a.allocatedAmountPaise)}</Text>
                </View>
              );
            })}

            {!!actionError && <CollectionsNotice tone="error" text={actionError} />}
          </ScrollView>

          <View style={styles.actions}>
            <View style={styles.secondaryRow}>
              <Pressable
                onPress={handleSharePdf}
                disabled={Boolean(busyAction)}
                style={[styles.secondaryBtn, busyAction && styles.disabled]}
              >
                {busyAction === 'share' ? (
                  <ActivityIndicator size="small" color={COLL_COLORS.orangeDeep} />
                ) : (
                  <Ionicons name="share-social-outline" size={17} color={COLL_COLORS.orangeDeep} />
                )}
                <Text style={styles.secondaryBtnText}>Share PDF</Text>
              </Pressable>

              <Pressable
                onPress={handlePrint}
                disabled={Boolean(busyAction)}
                style={[styles.secondaryBtn, busyAction && styles.disabled]}
              >
                {busyAction === 'print' ? (
                  <ActivityIndicator size="small" color={COLL_COLORS.orangeDeep} />
                ) : (
                  <Ionicons name="print-outline" size={17} color={COLL_COLORS.orangeDeep} />
                )}
                <Text style={styles.secondaryBtnText}>Print</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={onClose}
              disabled={Boolean(busyAction)}
              style={[styles.doneBtn, busyAction && styles.disabled]}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    maxHeight: '88%',
  },
  topSuccessBanner: {
    backgroundColor: COLL_COLORS.greenBg,
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 16,
    gap: 5,
    borderBottomWidth: 1,
    borderColor: '#C5E9D9',
  },
  checkCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLL_COLORS.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLL_COLORS.green,
  },
  successAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  receiptNumber: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  body: {
    maxHeight: 300,
  },
  bodyContent: {
    padding: 16,
    gap: 9,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  detailLabel: {
    fontSize: 12.5,
    color: COLL_COLORS.muted,
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 12.5,
    color: COLL_COLORS.ink,
    fontWeight: '700',
    textAlign: 'right',
    flexShrink: 1,
  },
  divider: {
    height: 1,
    backgroundColor: COLL_COLORS.line,
    marginVertical: 3,
  },
  allocTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLL_COLORS.muted,
    textTransform: 'uppercase',
  },
  allocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAF8F5',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 8,
  },
  allocInv: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.ink,
  },
  allocSub: {
    fontSize: 11,
    color: COLL_COLORS.muted,
  },
  allocPaid: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLL_COLORS.green,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    padding: 16,
    borderTopWidth: 1,
    borderColor: COLL_COLORS.line,
    gap: 10,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: COLL_COLORS.orangeSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  doneBtn: {
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: COLL_COLORS.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  disabled: {
    opacity: 0.45,
  },
});

