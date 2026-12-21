import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { useAuth } from '../../hooks/useAuth';
import { salesApi } from '../../api/salesApi';
import {
  classifyBillingError,
  formatQuantity,
  formatRupees,
} from '../../utils/billingHelpers';
import {
  formatInvoiceDate,
  formatInvoiceDateTime,
  formatPaymentMode,
  getAuthorizedInvoiceVisibility,
  getBillTypeMeta,
  getInvoiceCustomerDisplay,
  getSettlementStatusMeta,
} from '../../utils/salesHelpers';
import { COLORS } from '../../utils/theme';

export default function InvoiceDetailModal({
  visible,
  invoiceId,
  initialInvoice = null,
  onPrint,
  onClose,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const userRole = user?.role || 'salesman';

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(Boolean(visible && invoiceId));
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);

  const isMountedRef = useRef(true);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadInvoice = useCallback(async () => {
    if (!visible || !invoiceId) return;
    const reqId = ++reqSeqRef.current;
    setLoading(true);
    setError('');
    setForbidden(false);

    try {
      const res = await salesApi.getInvoiceById(invoiceId);
      if (!isMountedRef.current || reqId !== reqSeqRef.current) return;
      if (res && res.data) {
        setInvoice(res.data);
      } else {
        throw new Error(res?.message || 'Failed to load invoice details.');
      }
    } catch (err) {
      if (!isMountedRef.current || reqId !== reqSeqRef.current) return;
      const classified = classifyBillingError(err, 'Unable to load invoice details.');
      setForbidden(classified.isForbidden);
      setError(classified.message);
    } finally {
      if (isMountedRef.current && reqId === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [invoiceId, visible]);

  useEffect(() => {
    if (!visible || !invoiceId) return undefined;
    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled && isMountedRef.current) {
        loadInvoice();
      }
    });
    return () => {
      canceled = true;
    };
  }, [visible, invoiceId, loadInvoice]);

  const activeInvoice = invoice || initialInvoice;
  const lines = Array.isArray(activeInvoice?.lines) ? activeInvoice.lines : [];
  const totals = activeInvoice?.totals || {};
  const payment = activeInvoice?.payment || {};
  const customerInfo = getInvoiceCustomerDisplay(activeInvoice);
  const vis = getAuthorizedInvoiceVisibility(activeInvoice, userRole);
  const statusMeta = getSettlementStatusMeta(activeInvoice?.settlementStatus);
  const billMeta = getBillTypeMeta(activeInvoice?.billType);

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIconBox}>
                <Ionicons name="receipt-outline" size={20} color={COLORS.primaryDark} />
              </View>
              <View style={styles.headerTitleWrap}>
                <View style={styles.titleBadgeRow}>
                  <Text style={styles.title} numberOfLines={1}>
                    {activeInvoice?.invoiceNumber || 'Invoice Details'}
                  </Text>
                  {activeInvoice?.settlementStatus ? (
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
                  ) : null}
                  {activeInvoice?.billType ? (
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
                  ) : null}
                </View>

                <Text style={styles.subtitle} numberOfLines={1}>
                  {activeInvoice
                    ? formatInvoiceDateTime(
                        activeInvoice.postingDate || activeInvoice.createdAt
                      )
                    : 'Loading invoice details...'}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close invoice details"
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={COLORS.muted} />
            </Pressable>
          </View>

          {/* Body */}
          {loading && !activeInvoice ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.stateTitle}>Loading invoice details...</Text>
            </View>
          ) : error && !activeInvoice ? (
            <View style={styles.centerState}>
              <View style={[styles.stateIcon, { backgroundColor: COLORS.errorBg }]}>
                <Ionicons
                  name={forbidden ? 'lock-closed-outline' : 'alert-circle-outline'}
                  size={24}
                  color={COLORS.error}
                />
              </View>
              <Text style={styles.stateTitle}>
                {forbidden ? 'Access restricted' : 'Failed to load invoice'}
              </Text>
              <Text style={styles.stateMsg}>{error}</Text>
              {!forbidden ? (
                <Pressable
                  onPress={loadInvoice}
                  style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="refresh-outline" size={16} color="#ffffff" />
                  <Text style={styles.primaryBtnText}>Try Again</Text>
                </Pressable>
              ) : null}
            </View>
          ) : activeInvoice ? (
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={styles.bodyContent}
              showsVerticalScrollIndicator={false}
            >
              {error ? (
                <View style={styles.warnBanner}>
                  <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                  <Text style={styles.warnBannerText}>{error}</Text>
                  <Pressable onPress={loadInvoice}>
                    <Text style={styles.retryLink}>Retry</Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Store, Customer & Invoice Meta Card */}
              <View style={styles.infoCard}>
                {selectedStore?.name ? (
                  <View style={styles.storeRow}>
                    <Ionicons name="storefront-outline" size={14} color={COLORS.primaryDark} />
                    <Text style={styles.storeText} numberOfLines={1}>
                      {selectedStore.name}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.infoColumns}>
                  <View style={styles.infoCol}>
                    <Text style={styles.eyebrowLabel}>Customer</Text>
                    <Text style={styles.customerName}>{customerInfo.name}</Text>
                    {customerInfo.mobile ? (
                      <Text style={styles.infoMuted}>{customerInfo.mobile}</Text>
                    ) : null}
                    {customerInfo.businessName ? (
                      <Text style={styles.infoMuted}>{customerInfo.businessName}</Text>
                    ) : null}
                    {customerInfo.locality ? (
                      <Text style={styles.infoSubtle}>{customerInfo.locality}</Text>
                    ) : null}
                    {customerInfo.gstNumber ? (
                      <Text style={styles.infoMuted}>GSTIN: {customerInfo.gstNumber}</Text>
                    ) : null}
                  </View>

                  <View style={styles.infoColRight}>
                    <Text style={styles.eyebrowLabel}>Invoice Info</Text>
                    <Text style={styles.metaStrong}>{activeInvoice.invoiceNumber}</Text>
                    {activeInvoice.draftNumber ? (
                      <Text style={styles.infoSubtle}>
                        Draft {activeInvoice.draftNumber}
                      </Text>
                    ) : null}
                    <Text style={styles.infoMuted}>
                      Staff: {activeInvoice.createdBy?.name || 'Staff'}
                    </Text>
                  </View>
                </View>

                {activeInvoice.dueDate ? (
                  <View style={styles.dueRow}>
                    <View style={styles.dueLeft}>
                      <Ionicons name="time-outline" size={14} color={COLORS.muted} />
                      <Text style={styles.dueLabel}>
                        Due Date:{' '}
                        <Text style={styles.dueValue}>
                          {formatInvoiceDate(activeInvoice.dueDate)}
                        </Text>
                      </Text>
                    </View>
                    {activeInvoice.isOverdue ? (
                      <View style={styles.overduePill}>
                        <Text style={styles.overduePillText}>
                          Overdue ({activeInvoice.overdueDays || 0}d)
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>

              {/* Purchased Items Section */}
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Items ({lines.length})</Text>
                  {totals.unitCount !== undefined ? (
                    <Text style={styles.sectionMeta}>
                      {formatQuantity(totals.unitCount)} total units
                    </Text>
                  ) : null}
                </View>

                {loading && lines.length === 0 ? (
                  <View style={styles.inlineLoading}>
                    <ActivityIndicator size="small" color={COLORS.primary} />
                    <Text style={styles.infoMuted}>Fetching item lines...</Text>
                  </View>
                ) : lines.length === 0 ? (
                  <Text style={styles.infoMuted}>No line items returned.</Text>
                ) : (
                  <View style={styles.linesList}>
                    {lines.map((line, idx) => {
                      const qtyText = `${formatQuantity(line.quantity)} ${
                        line.unitLabel || line.unitType || 'PCS'
                      }`;
                      return (
                        <View
                          key={line.lineId || `${line.productCode || 'item'}-${idx}`}
                          style={[styles.lineRow, idx > 0 && styles.lineRowBorder]}
                        >
                          <View style={styles.lineLeft}>
                            <Text style={styles.lineName}>
                              {line.itemName || line.productCode || 'Item'}
                            </Text>
                            <Text style={styles.lineSub} numberOfLines={1}>
                              {[line.productCode, line.specText].filter(Boolean).join(' • ') ||
                                qtyText}
                            </Text>
                          </View>

                          <View style={styles.lineRight}>
                            <Text style={styles.lineQty}>
                              {qtyText}
                              {vis.showLineRate && line.rate !== undefined
                                ? ` × ${formatRupees(line.rate)}`
                                : ''}
                            </Text>
                            {vis.showLineAmount && line.amount !== undefined ? (
                              <Text style={styles.lineAmount}>
                                {formatRupees(line.amount)}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* Bill Summary Card (Role-Authorized Fields Only) */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Bill Summary</Text>

                {vis.showSubtotal ? (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Subtotal</Text>
                    <Text style={styles.summaryValue}>{formatRupees(totals.subtotal)}</Text>
                  </View>
                ) : null}

                {vis.showDiscount ? (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: COLORS.success }]}>
                      Discount
                    </Text>
                    <Text style={[styles.summaryValue, { color: COLORS.success }]}>
                      -{formatRupees(totals.discount)}
                    </Text>
                  </View>
                ) : null}

                {vis.showTax ? (
                  <View style={styles.taxBlock}>
                    <View style={styles.summaryRow}>
                      <Text style={styles.summaryLabel}>Tax</Text>
                      <Text style={styles.summaryValue}>
                        {formatRupees(vis.totalTax)}
                      </Text>
                    </View>
                    {vis.taxBreakup.map((tb, idx) => (
                      <View key={`${tb.ratePercent}-${idx}`} style={styles.taxSubRow}>
                        <Text style={styles.taxSubText}>GST @ {tb.ratePercent}%</Text>
                        <Text style={styles.taxSubText}>
                          CGST {formatRupees(tb.cgst)} + SGST {formatRupees(tb.sgst)}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {vis.showRoundOff ? (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Round Off</Text>
                    <Text style={styles.summaryValue}>{formatRupees(totals.roundOff)}</Text>
                  </View>
                ) : null}

                <View style={[styles.summaryRow, styles.grandRow]}>
                  <Text style={styles.grandLabel}>Grand Total</Text>
                  <Text style={styles.grandValue}>{formatRupees(totals.total)}</Text>
                </View>
              </View>

              {/* Payment Breakdown Card */}
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Payment Details</Text>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Payment Mode</Text>
                  <View style={styles.modeChip}>
                    <Text style={styles.modeChipText}>
                      {formatPaymentMode(payment.mode, activeInvoice.billType)}
                    </Text>
                  </View>
                </View>

                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Amount Paid</Text>
                  <Text style={[styles.summaryValue, { color: COLORS.success }]}>
                    {formatRupees(vis.paidAmount)}
                  </Text>
                </View>

                {vis.showTenderedAmount ? (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Amount Tendered</Text>
                    <Text style={styles.summaryValue}>
                      {formatRupees(vis.counterAmountReceived)}
                    </Text>
                  </View>
                ) : null}

                {vis.changeReturned > 0 ? (
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Change Returned</Text>
                    <Text style={styles.summaryValue}>
                      {formatRupees(vis.changeReturned)}
                    </Text>
                  </View>
                ) : null}

                {vis.balanceAmount > 0 ? (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: COLORS.error, fontWeight: '700' }]}>
                      Balance Due
                    </Text>
                    <Text style={[styles.summaryValue, { color: COLORS.error, fontWeight: '800' }]}>
                      {formatRupees(vis.balanceAmount)}
                    </Text>
                  </View>
                ) : null}

                {payment.reference ? (
                  <View style={[styles.summaryRow, styles.topDivider]}>
                    <Text style={styles.summaryLabel}>Reference</Text>
                    <Text style={styles.summaryValue}>{payment.reference}</Text>
                  </View>
                ) : null}

                {payment.notes ? (
                  <View style={styles.notesBlock}>
                    <Text style={styles.eyebrowLabel}>Notes</Text>
                    <Text style={styles.notesText}>{payment.notes}</Text>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          ) : null}

          {/* Footer Actions */}
          <View style={styles.footer}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryBtnText}>Close</Text>
            </Pressable>

            {activeInvoice ? (
              <Pressable
                disabled={loading}
                onPress={() => {
                  recordActivity?.();
                  onPrint?.(activeInvoice);
                }}
                accessibilityLabel="Print Invoice"
                style={({ pressed }) => [
                  styles.primaryBtn,
                  styles.footerPrintBtn,
                  pressed && styles.pressed,
                  loading && styles.disabled,
                ]}
              >
                <Ionicons name="print-outline" size={17} color="#ffffff" />
                <Text style={styles.primaryBtnText}>Print Invoice</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.54)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '92%',
    minHeight: 340,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  headerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    maxHeight: '78%',
  },
  bodyContent: {
    padding: 14,
    gap: 12,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 10,
  },
  warnBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  retryLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  infoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  storeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
    flex: 1,
  },
  infoColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoCol: {
    flex: 1.2,
    gap: 2,
  },
  infoColRight: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 2,
  },
  eyebrowLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.subtle,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  customerName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  metaStrong: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  infoMuted: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  infoSubtle: {
    fontSize: 11,
    color: COLORS.subtle,
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  dueLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dueLabel: {
    fontSize: 12,
    color: COLORS.muted,
  },
  dueValue: {
    fontWeight: '700',
    color: COLORS.ink,
  },
  overduePill: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  overduePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sectionMeta: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '600',
  },
  inlineLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  linesList: {
    gap: 2,
  },
  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 7,
  },
  lineRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  lineLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  lineName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  lineSub: {
    fontSize: 11,
    color: COLORS.muted,
  },
  lineRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 2,
  },
  lineQty: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  lineAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryLabel: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 12.5,
    color: COLORS.ink,
    fontWeight: '700',
  },
  taxBlock: {
    gap: 3,
  },
  taxSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: 10,
  },
  taxSubText: {
    fontSize: 11,
    color: COLORS.subtle,
  },
  grandRow: {
    paddingTop: 8,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  grandLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
  },
  grandValue: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  modeChip: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  modeChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  topDivider: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  notesBlock: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 3,
  },
  notesText: {
    fontSize: 12,
    color: COLORS.text,
    lineHeight: 17,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  footerPrintBtn: {
    flex: 1,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  centerState: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  stateIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  stateMsg: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});

