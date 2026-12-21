import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COLLECTION_PAYMENT_MODES,
  classifyCollectionsError,
  distributeOldestFirstPaise,
  formatPaise,
  formatShortDate,
  paiseToInputText,
  parseRupeesToPaise,
  sortOpenInvoicesOldestFirst,
  validateCollectionPayment,
} from '../../utils/collectionsModel';
import { COLL_COLORS, CollectionsNotice } from './CollectionsUi';

export default function RecordPaymentSheet({
  visible,
  customer,
  selectedInvoices = [],
  timeZone = 'Asia/Kolkata',
  onClose,
  onSubmitReceipt,
  onRefreshBalances,
}) {
  const orderedInvoices = useMemo(
    () => sortOpenInvoicesOldestFirst(selectedInvoices),
    [selectedInvoices]
  );

  const selectedTotalPaise = useMemo(
    () =>
      orderedInvoices.reduce(
        (sum, inv) => sum + Math.max(0, Math.round(Number(inv.balanceDuePaise) || 0)),
        0
      ),
    [orderedInvoices]
  );

  if (!visible) return null;

  const selectionKey = `${customer?.customerId || ''}:${selectedTotalPaise}:${orderedInvoices
    .map((inv) => `${inv.invoiceId}-${inv.balanceDuePaise}`)
    .join(',')}`;

  return (
    <RecordPaymentSheetContent
      key={selectionKey}
      visible={visible}
      customer={customer}
      orderedInvoices={orderedInvoices}
      selectedTotalPaise={selectedTotalPaise}
      timeZone={timeZone}
      onClose={onClose}
      onSubmitReceipt={onSubmitReceipt}
      onRefreshBalances={onRefreshBalances}
    />
  );
}

function RecordPaymentSheetContent({
  visible,
  customer,
  orderedInvoices,
  selectedTotalPaise,
  timeZone,
  onClose,
  onSubmitReceipt,
  onRefreshBalances,
}) {
  const [amountInput, setAmountInput] = useState(() => paiseToInputText(selectedTotalPaise));
  const [mode, setMode] = useState('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [allocationInputs, setAllocationInputs] = useState(() => {
    const { allocationsMap } = distributeOldestFirstPaise(orderedInvoices, selectedTotalPaise);
    const nextInputs = {};
    for (const inv of orderedInvoices) {
      nextInputs[inv.invoiceId] = paiseToInputText(allocationsMap[inv.invoiceId] || 0);
    }
    return nextInputs;
  });
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [requiresBalanceCheck, setRequiresBalanceCheck] = useState(false);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const validation = useMemo(
    () =>
      validateCollectionPayment({
        amountInput,
        mode,
        selectedInvoices: orderedInvoices,
        allocationInputs,
        reference,
        notes,
      }),
    [amountInput, mode, orderedInvoices, allocationInputs, reference, notes]
  );

  const handleAmountChange = (raw) => {
    const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
    setAmountInput(cleaned);
    setApiError(null);
    setRequiresBalanceCheck(false);

    const parsedPaise = parseRupeesToPaise(cleaned);
    const targetPaise =
      parsedPaise === null ? 0 : Math.min(parsedPaise, selectedTotalPaise);
    const { allocationsMap } = distributeOldestFirstPaise(orderedInvoices, targetPaise);
    const nextInputs = {};
    for (const inv of orderedInvoices) {
      nextInputs[inv.invoiceId] = paiseToInputText(allocationsMap[inv.invoiceId] || 0);
    }
    setAllocationInputs(nextInputs);
  };

  const handleAllocationChange = (invoiceId, raw) => {
    const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
    setApiError(null);
    setRequiresBalanceCheck(false);
    setAllocationInputs((prev) => ({
      ...prev,
      [invoiceId]: cleaned,
    }));
  };

  const handleAutoDistribute = () => {
    setApiError(null);
    setRequiresBalanceCheck(false);
    const parsedPaise = parseRupeesToPaise(amountInput);
    const targetPaise =
      parsedPaise === null ? 0 : Math.min(parsedPaise, selectedTotalPaise);
    const { allocationsMap } = distributeOldestFirstPaise(orderedInvoices, targetPaise);
    const nextInputs = {};
    for (const inv of orderedInvoices) {
      nextInputs[inv.invoiceId] = paiseToInputText(allocationsMap[inv.invoiceId] || 0);
    }
    setAllocationInputs(nextInputs);
  };

  const handleFillFull = () => {
    handleAmountChange(paiseToInputText(selectedTotalPaise));
  };

  const handleConfirm = async () => {
    if (submittingRef.current || !validation.valid || requiresBalanceCheck) return;
    Keyboard.dismiss();

    submittingRef.current = true;
    setSubmitting(true);
    setApiError(null);

    try {
      await onSubmitReceipt?.({
        customerId: customer?.customerId,
        amountPaise: validation.amountPaise,
        mode,
        reference: reference.trim(),
        notes: notes.trim(),
        allocations: validation.payloadAllocations,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const classified = classifyCollectionsError(err, 'Unable to record receipt.');
      setApiError(classified.userMessage);
      if (classified.isNetworkUncertain) {
        // Never blindly retry uncertain payment writes before checking server balances.
        setRequiresBalanceCheck(true);
      }
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleVerifyBalances = async () => {
    if (submitting) return;
    setRequiresBalanceCheck(false);
    setApiError(null);
    await onRefreshBalances?.();
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!submitting) onClose?.();
      }}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Ionicons name="wallet-outline" size={20} color={COLL_COLORS.orangeDeep} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Record Payment</Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {customer?.name}
                  {customer?.mobile ? ` · ${customer.mobile}` : ''}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => {
                if (!submitting) onClose?.();
              }}
              disabled={submitting}
              accessibilityLabel="Close payment modal"
              hitSlop={8}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={20} color={COLL_COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Amount Received */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Amount Received (₹) *</Text>
                <Pressable onPress={handleFillFull} disabled={submitting}>
                  <Text style={styles.maxHintLink}>
                    Max {formatPaise(selectedTotalPaise)}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                style={styles.amountInput}
                keyboardType="decimal-pad"
                editable={!submitting}
                accessibilityLabel="Amount Received"
                placeholder="0.00"
                placeholderTextColor={COLL_COLORS.muted}
                value={amountInput}
                onChangeText={handleAmountChange}
              />
            </View>

            {/* Payment Mode Pills */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Payment Mode *</Text>
              <View style={styles.modesRow}>
                {COLLECTION_PAYMENT_MODES.map((m) => {
                  const active = mode === m.value;
                  return (
                    <Pressable
                      key={m.value}
                      disabled={submitting}
                      onPress={() => {
                        setMode(m.value);
                        setApiError(null);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[styles.modePill, active && styles.modePillActive]}
                    >
                      <Ionicons
                        name={m.icon}
                        size={15}
                        color={active ? '#FFFFFF' : COLL_COLORS.muted}
                      />
                      <Text
                        style={[
                          styles.modePillText,
                          active && styles.modePillTextActive,
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Reference & Notes */}
            <View style={styles.rowTwo}>
              <View style={[styles.fieldGroup, { flex: 1 }]}>
                <Text style={styles.label}>Reference (Optional)</Text>
                <TextInput
                  style={styles.textInput}
                  editable={!submitting}
                  maxLength={100}
                  placeholder="UTR, Cheque, Slip #"
                  placeholderTextColor={COLL_COLORS.muted}
                  value={reference}
                  onChangeText={(v) => {
                    setReference(v);
                    setApiError(null);
                  }}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Notes (Optional)</Text>
              <TextInput
                style={styles.textInput}
                editable={!submitting}
                maxLength={500}
                placeholder="Payment remarks"
                placeholderTextColor={COLL_COLORS.muted}
                value={notes}
                onChangeText={(v) => {
                  setNotes(v);
                  setApiError(null);
                }}
              />
            </View>

            {/* Per-Invoice Allocations */}
            <View style={styles.allocSection}>
              <View style={styles.allocHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.allocHeading}>
                    Invoice Allocations ({orderedInvoices.length})
                  </Text>
                  <Text style={styles.allocSub}>
                    Auto-applied oldest first. Edit any invoice amount if needed.
                  </Text>
                </View>
                <Pressable
                  onPress={handleAutoDistribute}
                  disabled={submitting}
                  style={styles.autoBtn}
                >
                  <Ionicons name="refresh-outline" size={14} color={COLL_COLORS.orangeDeep} />
                  <Text style={styles.autoBtnText}>Auto</Text>
                </Pressable>
              </View>

              <View style={styles.allocList}>
                {validation.parsedAllocations.map((row) => {
                  const hasErr = row.isInvalidInput || row.isOverAllocated;
                  return (
                    <View key={row.invoiceId} style={styles.allocCard}>
                      <View style={styles.allocCardLeft}>
                        <Text style={styles.allocInvNum}>{row.invoiceNumber}</Text>
                        <Text style={styles.allocMeta}>
                          Due {row.invoice.dueDate ? formatShortDate(row.invoice.dueDate, timeZone) : '—'}
                          {' · '}Bal {formatPaise(row.balanceDuePaise)}
                        </Text>
                        <Text style={styles.allocAfter}>
                          Remaining after:{' '}
                          <Text style={{ fontWeight: '700', color: COLL_COLORS.ink }}>
                            {formatPaise(row.remainingAfterPaise)}
                          </Text>
                        </Text>
                      </View>

                      <View style={styles.allocInputWrap}>
                        <Text style={styles.rupeePrefix}>₹</Text>
                        <TextInput
                          style={[styles.allocInput, hasErr && styles.allocInputError]}
                          keyboardType="decimal-pad"
                          editable={!submitting}
                          accessibilityLabel={`Allocated amount for ${row.invoiceNumber}`}
                          value={allocationInputs[row.invoiceId] ?? '0.00'}
                          onChangeText={(val) => handleAllocationChange(row.invoiceId, val)}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* Allocation Match Banner */}
              <View
                style={[
                  styles.matchBox,
                  validation.valid ? styles.matchBoxOk : styles.matchBoxWarn,
                ]}
              >
                <View style={styles.matchLine}>
                  <Text
                    style={[
                      styles.matchLabel,
                      { color: validation.valid ? COLL_COLORS.green : COLL_COLORS.amber },
                    ]}
                  >
                    Allocated: {formatPaise(validation.totalAllocatedPaise)}
                  </Text>
                  <Text
                    style={[
                      styles.matchLabel,
                      { color: validation.valid ? COLL_COLORS.green : COLL_COLORS.amber },
                    ]}
                  >
                    Received: {formatPaise(validation.amountPaise || 0)}
                  </Text>
                </View>
              </View>
            </View>

            {apiError || validation.error ? (
              <CollectionsNotice
                tone="error"
                text={apiError || validation.error}
                actionLabel={requiresBalanceCheck ? 'Refresh Balances' : undefined}
                onAction={requiresBalanceCheck ? handleVerifyBalances : undefined}
              />
            ) : null}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Pressable
              onPress={onClose}
              disabled={submitting}
              style={[styles.cancelBtn, submitting && styles.disabled]}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleConfirm}
              disabled={!validation.valid || submitting || requiresBalanceCheck}
              accessibilityRole="button"
              accessibilityLabel="Confirm Payment"
              style={[
                styles.submitBtn,
                (!validation.valid || submitting || requiresBalanceCheck) && styles.disabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.submitBtnText}>
                {submitting ? 'Recording…' : 'Confirm & Record'}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: COLL_COLORS.line,
    backgroundColor: '#FAF8F5',
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLL_COLORS.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLL_COLORS.muted,
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    maxHeight: 490,
  },
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.ink,
  },
  maxHintLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  amountInput: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#D6D2CB',
    borderRadius: 13,
    paddingHorizontal: 13,
    fontSize: 18,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    backgroundColor: '#FAF8F5',
  },
  modesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modePill: {
    flexGrow: 1,
    minWidth: 70,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCD8D0',
    backgroundColor: '#FFFFFF',
  },
  modePillActive: {
    backgroundColor: COLL_COLORS.orange,
    borderColor: COLL_COLORS.orange,
  },
  modePillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  modePillTextActive: {
    color: '#FFFFFF',
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 10,
  },
  textInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#DCD8D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: COLL_COLORS.ink,
    backgroundColor: '#FAF8F5',
  },
  allocSection: {
    gap: 9,
  },
  allocHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  allocHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  allocSub: {
    fontSize: 11.5,
    color: COLL_COLORS.muted,
  },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLL_COLORS.orangeSoft,
  },
  autoBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  allocList: {
    gap: 8,
  },
  allocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 11,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    backgroundColor: '#FFFFFF',
  },
  allocCardLeft: {
    flex: 1,
    gap: 2,
  },
  allocInvNum: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  allocMeta: {
    fontSize: 11.5,
    color: COLL_COLORS.muted,
  },
  allocAfter: {
    fontSize: 11,
    color: COLL_COLORS.muted,
  },
  allocInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  rupeePrefix: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  allocInput: {
    width: 92,
    minHeight: 40,
    borderWidth: 1,
    borderColor: '#D6D2CB',
    borderRadius: 10,
    paddingHorizontal: 8,
    textAlign: 'right',
    fontSize: 13.5,
    fontWeight: '700',
    color: COLL_COLORS.ink,
    backgroundColor: '#FAF8F5',
    fontVariant: ['tabular-nums'],
  },
  allocInputError: {
    borderColor: COLL_COLORS.red,
    backgroundColor: '#FFF5F5',
    color: COLL_COLORS.red,
  },
  matchBox: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  matchBoxOk: {
    backgroundColor: COLL_COLORS.greenBg,
    borderColor: '#B5E3CF',
  },
  matchBoxWarn: {
    backgroundColor: COLL_COLORS.amberBg,
    borderColor: '#F3D8A0',
  },
  matchLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  matchLabel: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderColor: COLL_COLORS.line,
    backgroundColor: '#FFFFFF',
  },
  cancelBtn: {
    minWidth: 94,
    minHeight: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#DCD8D0',
    backgroundColor: '#F6F5F2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLL_COLORS.ink,
  },
  submitBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: COLL_COLORS.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
  },
  submitBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  disabled: {
    opacity: 0.45,
  },
});

