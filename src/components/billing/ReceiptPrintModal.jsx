import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { billingApi } from '../../api/billingApi';
import {
  buildInvoicePrintHtml,
  canAccessSalesPrint,
  classifyBillingError,
  formatQuantity,
  formatRupees,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

export default function ReceiptPrintModal({
  visible,
  invoiceId,
  initialInvoice = null,
  onClose,
}) {
  const { user, recordActivity } = useAuth();
  const canPrint = canAccessSalesPrint(user);

  const [printData, setPrintData] = useState(null);
  const [loading, setLoading] = useState(Boolean(canPrint && invoiceId));
  const [error, setError] = useState('');
  const [isForbidden, setIsForbidden] = useState(false);
  const [actionBusy, setActionBusy] = useState(''); // '' | 'print' | 'share'
  const [actionNotice, setActionNotice] = useState(null); // { type, message }
  const isMountedRef = useRef(true);
  const activePrintLockRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadPrintData = useCallback(async () => {
    if (!visible || !invoiceId || !canPrint) return;
    setLoading(true);
    setError('');
    setIsForbidden(false);
    try {
      const res = await billingApi.getInvoicePrintData(invoiceId);
      if (!isMountedRef.current) return;
      if (res?.success && res?.data?.invoice) {
        setPrintData(res.data);
      } else {
        setError(res?.message || 'Failed to load printable invoice data.');
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      const classified = classifyBillingError(err, 'Failed to load invoice receipt.');
      if (classified.isForbidden) {
        setIsForbidden(true);
        setError('You do not have Sales permission to view or print this receipt.');
      } else {
        setError(classified.message);
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [canPrint, invoiceId, visible]);

  useEffect(() => {
    if (!visible || !invoiceId || !canPrint) return undefined;
    let canceled = false;
    Promise.resolve().then(() => {
      if (!canceled && isMountedRef.current) {
        loadPrintData();
      }
    });
    return () => {
      canceled = true;
    };
  }, [visible, invoiceId, canPrint, loadPrintData]);

  const invoice = printData?.invoice || null;
  const store = printData?.store || {};
  const receiptSettings = printData?.receiptSettings || {};
  const authorisedSignature =
    printData?.authorisedSignature || store?.authorisedSignature || null;
  const billLayout = receiptSettings?.billLayout === 'A4' ? 'A4' : '80mm';
  const isThermal = billLayout === '80mm';

  const handlePrint = async () => {
    if (!invoice || activePrintLockRef.current) return;
    activePrintLockRef.current = true;
    setActionBusy('print');
    setActionNotice(null);
    recordActivity?.();

    try {
      const html = buildInvoicePrintHtml({
        invoice,
        store,
        receiptSettings,
        authorisedSignature,
      });
      await Print.printAsync({
        html,
        width: isThermal ? 226 : 595,
      });
      if (isMountedRef.current) {
        setActionNotice({
          type: 'success',
          message: 'Sent to system print dialog.',
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        setActionNotice({
          type: 'error',
          message: err?.message || 'Unable to open system print dialog.',
        });
      }
    } finally {
      activePrintLockRef.current = false;
      if (isMountedRef.current) {
        setActionBusy('');
      }
    }
  };

  const handleSharePdf = async () => {
    if (!invoice || activePrintLockRef.current) return;
    activePrintLockRef.current = true;
    setActionBusy('share');
    setActionNotice(null);
    recordActivity?.();

    try {
      const html = buildInvoicePrintHtml({
        invoice,
        store,
        receiptSettings,
        authorisedSignature,
      });
      const file = await Print.printToFileAsync({
        html,
        width: isThermal ? 226 : 595,
      });
      if (!file?.uri) {
        throw new Error('Failed to generate PDF file.');
      }

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        if (isMountedRef.current) {
          setActionNotice({
            type: 'info',
            message: `PDF saved on device (${file.uri}), sharing is unavailable here.`,
          });
        }
        return;
      }

      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: `Share Invoice ${invoice.invoiceNumber || ''}`.trim(),
      });
    } catch (err) {
      if (isMountedRef.current) {
        setActionNotice({
          type: 'error',
          message: err?.message || 'Unable to export or share PDF.',
        });
      }
    } finally {
      activePrintLockRef.current = false;
      if (isMountedRef.current) {
        setActionBusy('');
      }
    }
  };

  const customerName =
    invoice?.customer?.name || invoice?.walkIn?.name || 'Walk-in Customer';
  const customerMobile =
    invoice?.customer?.mobile || invoice?.walkIn?.mobile || '';
  const postedDateSource = invoice?.postingDate || invoice?.createdAt;
  const postedDateLabel = postedDateSource
    ? new Date(postedDateSource).toLocaleString('en-IN')
    : '';
  const lines = Array.isArray(invoice?.lines) ? invoice.lines : [];
  const hasRates = lines.some((l) => l.rate !== undefined);
  const hasAmounts = lines.some((l) => l.amount !== undefined);
  const taxBreakup = Array.isArray(invoice?.totals?.taxBreakup)
    ? invoice.totals.taxBreakup
    : [];
  const signatoryName = String(receiptSettings?.signatoryName || '').trim();
  const terms = String(receiptSettings?.terms || '').trim();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!actionBusy) onClose?.();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>
                {invoice?.invoiceNumber
                  ? `Invoice ${invoice.invoiceNumber}`
                  : initialInvoice?.invoiceNumber
                    ? `Invoice ${initialInvoice.invoiceNumber}`
                    : 'Receipt Preview'}
              </Text>
              <Text style={styles.subtitle}>
                {isThermal ? '80mm Thermal Layout' : 'A4 Invoice Layout'} · Reprint ready
              </Text>
            </View>
            <Pressable
              disabled={Boolean(actionBusy)}
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={COLORS.muted} />
            </Pressable>
          </View>

          {!canPrint || isForbidden ? (
            <View style={styles.centerState}>
              <View style={[styles.stateBadge, { backgroundColor: COLORS.errorBg }]}>
                <Ionicons name="lock-closed-outline" size={24} color={COLORS.error} />
              </View>
              <Text style={styles.stateTitle}>Receipt access restricted</Text>
              <Text style={styles.stateMsg}>
                {error || 'Sales permission is required to view or print invoices.'}
              </Text>
              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>Close</Text>
              </Pressable>
            </View>
          ) : loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.stateTitle}>Loading invoice receipt...</Text>
            </View>
          ) : error || !invoice ? (
            <View style={styles.centerState}>
              <View style={[styles.stateBadge, { backgroundColor: COLORS.errorBg }]}>
                <Ionicons name="alert-circle-outline" size={24} color={COLORS.error} />
              </View>
              <Text style={styles.stateTitle}>Could not load receipt</Text>
              <Text style={styles.stateMsg}>
                {error || 'Printable invoice details are unavailable.'}
              </Text>
              <Pressable
                onPress={loadPrintData}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Ionicons name="refresh-outline" size={16} color="#ffffff" />
                <Text style={styles.primaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
              >
                <View style={[styles.paperCard, isThermal && styles.thermalPaperCard]}>
                  {/* Store Header */}
                  <View style={styles.storeBlock}>
                    <Text style={styles.storeName}>
                      {store.name || 'RetailA2Z Store'}
                    </Text>
                    {store.legalName && store.legalName !== store.name ? (
                      <Text style={styles.storeMeta}>{store.legalName}</Text>
                    ) : null}
                    {store.address ? (
                      <Text style={styles.storeMeta}>{store.address}</Text>
                    ) : null}
                    {store.gstin ? (
                      <Text style={[styles.storeMeta, styles.boldText]}>
                        GSTIN: {store.gstin}
                      </Text>
                    ) : null}
                    {store.phone || store.email ? (
                      <Text style={styles.storeMeta}>
                        {[store.phone ? `Ph: ${store.phone}` : '', store.email || '']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.dashedDivider} />

                  {/* Invoice Meta */}
                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>
                      Inv: <Text style={styles.boldText}>{invoice.invoiceNumber}</Text>
                    </Text>
                    <Text style={styles.metaMuted}>{postedDateLabel}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaText} numberOfLines={1}>
                      {customerName}
                    </Text>
                    {customerMobile ? (
                      <Text style={styles.metaMuted}>{customerMobile}</Text>
                    ) : null}
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaMuted}>
                      Type: {String(invoice.billType || 'cash').toUpperCase()}
                    </Text>
                    <Text style={styles.metaMuted}>
                      Cashier: {invoice.createdBy?.name || 'Staff'}
                    </Text>
                  </View>

                  <View style={styles.dashedDivider} />

                  {/* Line Items */}
                  {lines.map((line, index) => {
                    const qtyLabel = `${formatQuantity(line.quantity)} ${
                      line.unitLabel || line.unitType || 'PCS'
                    }`;
                    return (
                      <View
                        key={line.id || `${line.productCode || 'line'}-${index}`}
                        style={styles.lineItem}
                      >
                        <Text style={styles.lineTitle}>
                          {line.itemName || line.productCode || 'Item'}
                        </Text>
                        <View style={styles.lineSubRow}>
                          <Text style={styles.lineQty}>
                            {qtyLabel}
                            {hasRates && line.rate !== undefined
                              ? ` × ${formatRupees(line.rate)}`
                              : ''}
                          </Text>
                          {hasAmounts && line.amount !== undefined ? (
                            <Text style={styles.lineAmt}>
                              {formatRupees(line.amount)}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}

                  <View style={styles.dashedDivider} />

                  {/* Authorized Totals */}
                  {invoice.totals?.subtotal !== undefined ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Subtotal</Text>
                      <Text style={styles.totalVal}>
                        {formatRupees(invoice.totals.subtotal)}
                      </Text>
                    </View>
                  ) : null}
                  {invoice.totals?.discount !== undefined &&
                  Number(invoice.totals.discount) > 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Discount</Text>
                      <Text style={[styles.totalVal, { color: COLORS.success }]}>
                        -{formatRupees(invoice.totals.discount)}
                      </Text>
                    </View>
                  ) : null}
                  {taxBreakup.map((tb, idx) => (
                    <View key={`${tb.ratePercent}-${idx}`} style={styles.totalRow}>
                      <Text style={styles.metaMuted}>GST {tb.ratePercent}%</Text>
                      <Text style={styles.metaMuted}>{formatRupees(tb.tax)}</Text>
                    </View>
                  ))}
                  {invoice.totals?.roundOff !== undefined &&
                  Number(invoice.totals.roundOff) !== 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Round off</Text>
                      <Text style={styles.totalVal}>
                        {formatRupees(invoice.totals.roundOff)}
                      </Text>
                    </View>
                  ) : null}

                  <View style={[styles.totalRow, styles.grandRow]}>
                    <Text style={styles.grandLabel}>GRAND TOTAL</Text>
                    <Text style={styles.grandVal}>
                      {formatRupees(invoice.totals?.total)}
                    </Text>
                  </View>

                  <View style={styles.dashedDivider} />

                  {/* Payment Summary */}
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Payment Mode</Text>
                    <Text style={styles.boldText}>
                      {invoice.payment?.mode || 'CASH'}
                    </Text>
                  </View>
                  {Number(invoice.payment?.paidAmount || 0) > 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Paid Amount</Text>
                      <Text style={styles.totalVal}>
                        {formatRupees(invoice.payment.paidAmount)}
                      </Text>
                    </View>
                  ) : null}
                  {Number(invoice.payment?.changeReturned || 0) > 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Change Returned</Text>
                      <Text style={styles.totalVal}>
                        {formatRupees(invoice.payment.changeReturned)}
                      </Text>
                    </View>
                  ) : null}
                  {Number(invoice.payment?.balanceAmount || 0) > 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={[styles.totalLabel, { color: COLORS.error }]}>
                        Balance Due
                      </Text>
                      <Text style={[styles.boldText, { color: COLORS.error }]}>
                        {formatRupees(invoice.payment.balanceAmount)}
                      </Text>
                    </View>
                  ) : null}

                  {/* Authorised Signature */}
                  {authorisedSignature || signatoryName ? (
                    <View style={styles.signatureWrap}>
                      <View style={styles.signatureBox}>
                        {authorisedSignature ? (
                          <Image
                            source={{ uri: authorisedSignature }}
                            style={styles.signatureImg}
                            resizeMode="contain"
                          />
                        ) : null}
                        {signatoryName ? (
                          <Text style={styles.signatoryName}>{signatoryName}</Text>
                        ) : null}
                        <View style={styles.signatureLine}>
                          <Text style={styles.signatureCaption}>
                            Authorised Signatory
                          </Text>
                        </View>
                      </View>
                    </View>
                  ) : null}

                  {/* Terms & Conditions */}
                  {terms ? (
                    <>
                      <View style={styles.dashedDivider} />
                      <Text style={styles.termsHeading}>Terms &amp; Conditions</Text>
                      <Text style={styles.termsBody}>{terms}</Text>
                    </>
                  ) : null}
                </View>

                <View style={styles.noteBox}>
                  <Ionicons
                    name="bluetooth-outline"
                    size={14}
                    color={COLORS.muted}
                  />
                  <Text style={styles.noteText}>
                    Printing uses system Print Service &amp; PDF Share (80mm/A4). Direct raw
                    Bluetooth ESC/POS thermal streaming requires a native printer bridge.
                  </Text>
                </View>

                {actionNotice ? (
                  <View
                    style={[
                      styles.noticeBox,
                      actionNotice.type === 'error'
                        ? styles.noticeErr
                        : styles.noticeOk,
                    ]}
                  >
                    <Text
                      style={[
                        styles.noticeText,
                        actionNotice.type === 'error'
                          ? { color: COLORS.error }
                          : { color: COLORS.success },
                      ]}
                    >
                      {actionNotice.message}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>

              <View style={styles.footer}>
                <Pressable
                  disabled={Boolean(actionBusy)}
                  onPress={handleSharePdf}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    pressed && styles.pressed,
                    actionBusy && styles.disabled,
                  ]}
                >
                  {actionBusy === 'share' ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <Ionicons
                      name="share-outline"
                      size={17}
                      color={COLORS.primary}
                    />
                  )}
                  <Text style={styles.secondaryBtnText}>Share PDF</Text>
                </Pressable>

                <Pressable
                  disabled={Boolean(actionBusy)}
                  onPress={handlePrint}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    styles.footerPrimary,
                    pressed && styles.pressed,
                    actionBusy && styles.disabled,
                  ]}
                >
                  {actionBusy === 'print' ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Ionicons name="print-outline" size={17} color="#ffffff" />
                  )}
                  <Text style={styles.primaryBtnText}>
                    Print ({billLayout})
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.mintBg,
  },
  scrollBody: {
    maxHeight: '76%',
  },
  scrollContent: {
    padding: 14,
    gap: 10,
  },
  paperCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  thermalPaperCard: {
    alignSelf: 'center',
    width: '92%',
    maxWidth: 320,
  },
  storeBlock: {
    alignItems: 'center',
    gap: 2,
  },
  storeName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  storeMeta: {
    fontSize: 11.5,
    color: COLORS.muted,
    textAlign: 'center',
  },
  boldText: {
    fontWeight: '700',
    color: COLORS.text,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: '#cbd5e1',
    marginVertical: 9,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    marginVertical: 1.5,
  },
  metaText: {
    fontSize: 12,
    color: COLORS.text,
    flexShrink: 1,
  },
  metaMuted: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  lineItem: {
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  lineTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  lineSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  lineQty: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  lineAmt: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 2,
  },
  totalLabel: {
    fontSize: 12,
    color: COLORS.muted,
  },
  totalVal: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  grandRow: {
    marginTop: 5,
    paddingTop: 4,
  },
  grandLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  grandVal: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  signatureWrap: {
    marginTop: 14,
    alignItems: 'flex-end',
  },
  signatureBox: {
    minWidth: 132,
    alignItems: 'center',
  },
  signatureImg: {
    width: 120,
    height: 44,
    marginBottom: 4,
  },
  signatoryName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 2,
  },
  signatureLine: {
    borderTopWidth: 1,
    borderTopColor: '#94a3b8',
    paddingTop: 3,
    minWidth: 120,
    alignItems: 'center',
  },
  signatureCaption: {
    fontSize: 10,
    color: COLORS.muted,
    textTransform: 'uppercase',
  },
  termsHeading: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.text,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  termsBody: {
    fontSize: 11,
    color: COLORS.muted,
    lineHeight: 15,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 10,
  },
  noteText: {
    flex: 1,
    fontSize: 11,
    color: COLORS.muted,
    lineHeight: 15,
  },
  noticeBox: {
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
  },
  noticeOk: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  noticeErr: {
    backgroundColor: COLORS.errorBg,
    borderColor: '#fecaca',
  },
  noticeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  footerPrimary: {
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
  stateBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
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
