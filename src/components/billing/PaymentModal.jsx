import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { useAuth } from '../../hooks/useAuth';
import { billingApi } from '../../api/billingApi';
import { salesApi } from '../../api/salesApi';
import {
  canAccessSalesPrint,
  CASH_QUICK_DENOMINATIONS,
  classifyBillingError,
  formatRupees,
  getDraftCustomerLabel,
  getDraftTotalAmount,
  getStorePaymentOptions,
  sanitizeDecimalInput,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

function computeInitialSplitMap(singleModes, totalAmount) {
  const initial = { CASH: '', UPI: '', CARD: '' };
  if (singleModes.length > 0 && totalAmount > 0) {
    initial[singleModes[0].id] = String(totalAmount);
  }
  return initial;
}

export default function PaymentModal({
  visible,
  draft,
  onSuccess,
  onReloadDraft,
  onClose,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const paymentOptions = getStorePaymentOptions(selectedStore?.paymentModes || {});
  const { singleModes, cashModes, allowCreditMode, defaultCashMode } = paymentOptions;
  const canFetchSalesInvoice = canAccessSalesPrint(user);

  const totalAmount = Math.max(0, getDraftTotalAmount(draft));
  const isCredit = draft?.billType === 'credit';

  const [mode, setMode] = useState(() =>
    isCredit ? (allowCreditMode ? 'CREDIT' : defaultCashMode) : defaultCashMode
  );
  const [amountText, setAmountText] = useState(() =>
    isCredit ? (allowCreditMode ? '0' : String(totalAmount)) : String(totalAmount)
  );
  const [splitMap, setSplitMap] = useState(() =>
    computeInitialSplitMap(singleModes, totalAmount)
  );
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [uncertainState, setUncertainState] = useState(null); // { sentVersion, checking, mode, amountReceived }

  const submitInFlightRef = useRef(false);

  if (!draft) return null;

  const isSplit = mode === 'SPLIT';
  const splitParts = singleModes.map((m) => ({
    ...m,
    amount: Math.max(0, Number(splitMap[m.id]) || 0),
  }));
  const splitTotal = Math.round(
    splitParts.reduce((acc, item) => acc + item.amount, 0) * 100
  ) / 100;

  const numReceived = isSplit
    ? splitTotal
    : Math.max(0, Number(amountText) || 0);

  const shortfall = !isCredit && numReceived < totalAmount ? totalAmount - numReceived : 0;
  const changeToReturn =
    numReceived > totalAmount ? Math.round((numReceived - totalAmount) * 100) / 100 : 0;
  const remainingCreditBalance = isCredit
    ? Math.max(0, Math.round((totalAmount - numReceived) * 100) / 100)
    : 0;

  const credit = draft.credit || null;
  const isHardCreditBlocked = Boolean(
    isCredit &&
      (!draft.customer ||
        credit?.isActive === false ||
        credit?.creditAllowed === false ||
        credit?.creditRestricted ||
        credit?.status === 'restricted' ||
        credit?.status === 'no_credit')
  );

  const denominations = [
    { label: 'Exact', value: totalAmount },
    ...CASH_QUICK_DENOMINATIONS.filter((v) => v >= totalAmount).map((v) => ({
      label: `₹${v}`,
      value: v,
    })),
  ];

  const reconcilePostingStatus = async (contextState = uncertainState) => {
    if (!contextState || submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setError('');
    setInfoNotice('');
    setUncertainState((prev) => (prev ? { ...prev, checking: true } : prev));
    recordActivity?.();

    try {
      const checkRes = await billingApi.getDraftById(draft.id);
      const serverDraft = checkRes?.data || checkRes?.draft;

      if (serverDraft && (serverDraft.status === 'posted' || serverDraft.invoiceId)) {
        let invoiceObj = null;
        if (canFetchSalesInvoice && serverDraft.invoiceId) {
          try {
            const invRes = await salesApi.getInvoiceById(serverDraft.invoiceId);
            invoiceObj = invRes?.data || null;
          } catch {
            // Fall back cleanly without exposing restricted fields
          }
        }
        if (!invoiceObj) {
          const paidAmt = isCredit
            ? Math.min(totalAmount, contextState.amountReceived)
            : totalAmount;
          invoiceObj = {
            id: serverDraft.invoiceId || draft.id,
            invoiceNumber: serverDraft.invoiceNumber || draft.draftNumber || 'Posted Invoice',
            billType: serverDraft.billType || draft.billType,
            settlementStatus:
              isCredit && paidAmt <= 0
                ? 'unpaid'
                : isCredit && paidAmt < totalAmount
                  ? 'part_paid'
                  : 'settled',
            customer: serverDraft.customer || draft.customer || null,
            walkIn: serverDraft.walkIn || draft.walkIn || null,
            totals: { total: getDraftTotalAmount(serverDraft) || totalAmount },
            payment: {
              mode: contextState.mode,
              paidAmount: paidAmt,
              balanceAmount: isCredit ? Math.max(0, totalAmount - paidAmt) : 0,
            },
          };
        }
        setUncertainState(null);
        onSuccess?.(invoiceObj, null);
        return;
      }

      if (
        serverDraft &&
        serverDraft.status === 'open' &&
        Number(serverDraft.version) === Number(contextState.sentVersion)
      ) {
        setUncertainState(null);
        setInfoNotice(
          'Verified with server: invoice was not posted yet. You can safely submit payment again.'
        );
        return;
      }

      setUncertainState(null);
      await onReloadDraft?.();
      setError('Draft changed on server during interruption. Please review and try again.');
    } catch (reconcileErr) {
      const classified = classifyBillingError(
        reconcileErr,
        'Still unable to reach server to confirm posting status.'
      );
      setUncertainState((prev) => (prev ? { ...prev, checking: false } : prev));
      setError(
        `${classified.message} Retry "Check Posting Status" instead of submitting a duplicate sale.`
      );
    } finally {
      submitInFlightRef.current = false;
    }
  };

  const handleSubmit = async () => {
    if (submitInFlightRef.current || uncertainState || isSubmitting) return;
    setError('');
    setInfoNotice('');
    recordActivity?.();

    if (cashModes.length === 0 && !(isCredit && allowCreditMode)) {
      setError('No enabled payment modes available in Billing Settings.');
      return;
    }

    if (isHardCreditBlocked) {
      setError('Customer is ineligible or restricted for credit billing.');
      return;
    }

    if (isSplit) {
      const nonZeroParts = splitParts.filter((p) => p.amount > 0);
      if (nonZeroParts.length < 2 && totalAmount > 0 && !isCredit) {
        setError('Enter amounts across at least two payment modes for Split payment.');
        return;
      }
    }

    if (!isCredit && numReceived < totalAmount) {
      setError(`Full payment of ${formatRupees(totalAmount)} is required for cash bills.`);
      return;
    }

    if (isCredit && mode !== 'CREDIT' && numReceived <= 0) {
      setError('Enter a partial payment amount greater than 0, or choose Full Credit.');
      return;
    }

    const expectedVersion = draft.version ?? 1;
    const splitSummary = isSplit
      ? `Split: ${splitParts
          .filter((p) => p.amount > 0)
          .map((p) => `${p.label} ${formatRupees(p.amount)}`)
          .join(' + ')}`
      : '';
    const combinedNotes = [splitSummary, notes.trim()].filter(Boolean).join(' | ').slice(0, 500);

    const payload = {
      mode,
      amountReceived: numReceived,
      reference: reference.trim(),
      notes: combinedNotes,
      expectedVersion,
    };

    submitInFlightRef.current = true;
    setIsSubmitting(true);

    try {
      const res = await billingApi.postDraftBill(draft.id, payload);
      if (res && (res.data || res.success)) {
        onSuccess?.(res.data, res.receipt);
      } else {
        throw new Error(res?.message || 'Failed to post invoice.');
      }
    } catch (err) {
      const classified = classifyBillingError(err, 'Failed to post invoice.');
      const code = classified.code;

      const isUncertainNetworkFailure =
        classified.code === 'ECONNABORTED' ||
        (!err?.status && !classified.isConflict && !classified.isForbidden) ||
        (typeof err?.status === 'number' && err.status >= 500);

      if (isUncertainNetworkFailure) {
        const nextUncertain = {
          sentVersion: expectedVersion,
          checking: true,
          mode,
          amountReceived: numReceived,
        };
        setUncertainState(nextUncertain);
        submitInFlightRef.current = false;
        setIsSubmitting(false);
        await reconcilePostingStatus(nextUncertain);
        return;
      }

      if (
        err?.status === 409 &&
        (classified.isVersionMismatch ||
          code === 'APPROVAL_INVALIDATED' ||
          code === 'CREDIT_OVERRIDE_INVALIDATED')
      ) {
        await onReloadDraft?.();
        setError(classified.message);
      } else if (err?.status === 422 || code === 'CREDIT_HARD_BLOCK') {
        await onReloadDraft?.();
        setError(classified.message || 'Credit purchase blocked by credit policy.');
      } else {
        setError(classified.message);
      }
    } finally {
      submitInFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!isSubmitting && !uncertainState?.checking) {
          onClose?.();
        }
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.eyebrow}>
                COUNTER SETTLEMENT • {draft.draftNumber || draft.id}
              </Text>
              <Text style={styles.title} numberOfLines={1}>
                {getDraftCustomerLabel(draft)}
              </Text>
            </View>
            <Pressable
              disabled={isSubmitting || Boolean(uncertainState?.checking)}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close payment modal"
            >
              <Ionicons name="close" size={22} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Dark Hero Total Card matching Web & Theme */}
            <View style={styles.totalCard}>
              <View style={styles.totalLeft}>
                <Text style={styles.totalCaption}>TOTAL BILL AMOUNT</Text>
                <Text style={styles.totalValue}>{formatRupees(totalAmount)}</Text>
                {draft.discountStatus === 'approved' ? (
                  <View style={styles.discountChip}>
                    <Text style={styles.discountChipText}>
                      Discount applied:{' '}
                      {formatRupees(
                        draft.discountApprovedAmount || draft.totals?.discount || 0
                      )}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.totalRight}>
                <View style={styles.billTypeTag}>
                  <Text style={styles.billTypeTagText}>
                    {isCredit ? 'CREDIT' : 'CASH'}
                  </Text>
                </View>
                <Text style={styles.itemsCountTag}>
                  {draft.summary?.matchedCount || 0} item(s)
                </Text>
              </View>
            </View>

            {/* Info Banner */}
            {infoNotice ? (
              <View style={styles.infoBanner}>
                <Ionicons name="information-circle-outline" size={16} color={COLORS.teal} />
                <Text style={styles.infoBannerText}>{infoNotice}</Text>
              </View>
            ) : null}

            {/* Error Banner */}
            {error ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Uncertain Network Reconciliation Lock */}
            {uncertainState ? (
              <View style={styles.reconcileCard}>
                <Text style={styles.reconcileTitle}>
                  {uncertainState.checking
                    ? 'Verifying invoice status with server...'
                    : 'Posting status uncertain'}
                </Text>
                <Text style={styles.reconcileText}>
                  To prevent duplicate invoices, payment submission is paused until server status is confirmed.
                </Text>
                {!uncertainState.checking ? (
                  <Pressable
                    onPress={() => reconcilePostingStatus(uncertainState)}
                    style={({ pressed }) => [styles.reconcileBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="refresh-outline" size={15} color="#ffffff" />
                    <Text style={styles.reconcileBtnText}>Check Posting Status</Text>
                  </Pressable>
                ) : (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                )}
              </View>
            ) : null}

            {/* Mode Selector */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Payment method</Text>
              {!isCredit ? (
                cashModes.length > 0 ? (
                  <View style={styles.modeGrid}>
                    {cashModes.map((item) => {
                      const active = mode === item.id;
                      return (
                        <Pressable
                          key={item.id}
                          disabled={isSubmitting || Boolean(uncertainState)}
                          onPress={() => {
                            setMode(item.id);
                            setError('');
                            if (item.id === 'SPLIT') {
                              setSplitMap(computeInitialSplitMap(singleModes, totalAmount));
                            } else {
                              setAmountText(String(totalAmount));
                            }
                          }}
                          style={[
                            styles.modeCard,
                            active && styles.modeCardActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.modeLabel,
                              active && styles.modeLabelActive,
                            ]}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.warnBanner}>
                    <Text style={styles.warnText}>
                      No cash/UPI/card payment modes are enabled in Settings.
                    </Text>
                  </View>
                )
              ) : (
                <View style={styles.modeGrid}>
                  {allowCreditMode ? (
                    <Pressable
                      disabled={isSubmitting || Boolean(uncertainState)}
                      onPress={() => {
                        setMode('CREDIT');
                        setAmountText('0');
                        setError('');
                      }}
                      style={[
                        styles.modeCard,
                        mode === 'CREDIT' && styles.modeCardActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeLabel,
                          mode === 'CREDIT' && styles.modeLabelActive,
                        ]}
                      >
                        Full Credit
                      </Text>
                    </Pressable>
                  ) : null}

                  {cashModes.map((item) => {
                    const active = mode === item.id;
                    const defaultPart = Math.round(totalAmount / 2);
                    return (
                      <Pressable
                        key={`part-${item.id}`}
                        disabled={isSubmitting || Boolean(uncertainState)}
                        onPress={() => {
                          setMode(item.id);
                          setError('');
                          if (item.id === 'SPLIT') {
                            setSplitMap(computeInitialSplitMap(singleModes, defaultPart));
                          } else {
                            setAmountText(String(defaultPart));
                          }
                        }}
                        style={[
                          styles.modeCard,
                          active && styles.modeCardActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.modeLabel,
                            active && styles.modeLabelActive,
                          ]}
                        >
                          Part {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Split Tender Breakdown */}
            {isSplit ? (
              <View style={styles.splitBox}>
                <Text style={styles.sectionLabel}>Split breakdown</Text>
                {singleModes.map((part) => (
                  <View key={part.id} style={styles.splitRow}>
                    <Text style={styles.splitLabel}>{part.label} (₹)</Text>
                    <TextInput
                      editable={!isSubmitting && !uncertainState}
                      value={splitMap[part.id] || ''}
                      onChangeText={(txt) =>
                        setSplitMap((prev) => ({
                          ...prev,
                          [part.id]: sanitizeDecimalInput(txt),
                        }))
                      }
                      accessibilityLabel={`Split ${part.label} amount`}
                      placeholder="0"
                      placeholderTextColor={COLORS.subtle}
                      keyboardType="decimal-pad"
                      style={styles.splitInput}
                    />
                  </View>
                ))}
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Total split received</Text>
                  <Text style={styles.calcValue}>{formatRupees(numReceived)}</Text>
                </View>
              </View>
            ) : mode !== 'CREDIT' ? (
              <View style={styles.amountSection}>
                <Text style={styles.sectionLabel}>
                  {mode === 'CASH'
                    ? 'Cash tendered (₹)'
                    : isCredit
                      ? 'Part payment received (₹)'
                      : 'Amount received (₹)'}
                </Text>
                <View style={styles.amountInputWrap}>
                  <Text style={styles.currencyPrefix}>₹</Text>
                  <TextInput
                    editable={!isSubmitting && !uncertainState}
                    value={amountText}
                    onChangeText={(txt) => {
                      setAmountText(sanitizeDecimalInput(txt));
                      if (error) setError('');
                    }}
                    placeholder="0.00"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="decimal-pad"
                    style={styles.amountInput}
                  />
                </View>

                {mode === 'CASH' ? (
                  <View style={styles.denomRow}>
                    {denominations.map((d) => (
                      <Pressable
                        key={d.label}
                        disabled={isSubmitting || Boolean(uncertainState)}
                        onPress={() => setAmountText(String(d.value))}
                        style={({ pressed }) => [
                          styles.denomChip,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.denomChipText}>{d.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Live Change / Shortfall / Credit Balance Feedback */}
            {!isCredit ? (
              <View style={styles.settlementStats}>
                {shortfall > 0 ? (
                  <View style={styles.shortfallRow}>
                    <Text style={styles.shortfallLabel}>Shortfall</Text>
                    <Text style={styles.shortfallValue}>{formatRupees(shortfall)}</Text>
                  </View>
                ) : (
                  <View style={styles.calcRow}>
                    <Text style={styles.calcLabel}>Change to return</Text>
                    <Text
                      style={[
                        styles.calcValue,
                        changeToReturn > 0 && { color: COLORS.teal },
                      ]}
                    >
                      {formatRupees(changeToReturn)}
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.creditBox}>
                <View style={styles.calcRow}>
                  <Text style={styles.creditLabel}>Remaining added to ledger</Text>
                  <Text style={styles.creditValue}>
                    {formatRupees(remainingCreditBalance)}
                  </Text>
                </View>
                {changeToReturn > 0 ? (
                  <View style={styles.calcRow}>
                    <Text style={styles.creditLabel}>Change to return</Text>
                    <Text style={styles.creditValue}>{formatRupees(changeToReturn)}</Text>
                  </View>
                ) : null}
              </View>
            )}

            {/* Payment Reference (UPI/Card/Split) */}
            {(mode === 'UPI' || mode === 'CARD' || mode === 'SPLIT') ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>
                  {mode === 'UPI'
                    ? 'UPI UTR / Transaction Ref (optional)'
                    : mode === 'CARD'
                      ? 'Card Auth / Last 4 Digits (optional)'
                      : 'Transaction Reference (optional)'}
                </Text>
                <TextInput
                  editable={!isSubmitting && !uncertainState}
                  value={reference}
                  onChangeText={setReference}
                  maxLength={100}
                  placeholder="Enter external payment reference..."
                  placeholderTextColor={COLORS.subtle}
                  style={styles.textInput}
                />
              </View>
            ) : null}

            {/* Internal Notes */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Notes (optional)</Text>
              <TextInput
                editable={!isSubmitting && !uncertainState}
                value={notes}
                onChangeText={setNotes}
                maxLength={200}
                placeholder="e.g. Paid at counter 1"
                placeholderTextColor={COLORS.subtle}
                style={styles.textInput}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              disabled={isSubmitting || Boolean(uncertainState?.checking)}
              onPress={onClose}
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>

            <Pressable
              disabled={isSubmitting || Boolean(uncertainState) || isHardCreditBlocked}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.completeBtn,
                pressed && styles.pressed,
                (isSubmitting || Boolean(uncertainState) || isHardCreditBlocked) &&
                  styles.disabled,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Text style={styles.completeBtnText}>Complete Sale</Text>
                  <Ionicons name="arrow-forward" size={16} color="#ffffff" />
                </>
              )}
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
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '92%',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.muted,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 2,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 12,
  },
  totalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  totalLeft: {
    flex: 1,
    gap: 2,
  },
  totalCaption: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#cbd5e1',
    letterSpacing: 0.5,
  },
  totalValue: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.primary,
  },
  discountChip: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 3,
  },
  discountChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6ee7b7',
  },
  totalRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  billTypeTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  billTypeTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#ffffff',
  },
  itemsCountTag: {
    fontSize: 11.5,
    color: '#cbd5e1',
    fontWeight: '600',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.tealSoft,
    borderRadius: 11,
    padding: 10,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.teal,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 11,
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  warnBanner: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 11,
    padding: 10,
  },
  warnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#92400e',
  },
  reconcileCard: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 12,
    padding: 12,
    gap: 7,
  },
  reconcileTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#92400e',
  },
  reconcileText: {
    fontSize: 12,
    color: '#92400e',
    lineHeight: 17,
  },
  reconcileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 9,
  },
  reconcileBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  modeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  modeCard: {
    minWidth: '22%',
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeCardActive: {
    backgroundColor: COLORS.tealSoft,
    borderColor: COLORS.teal,
  },
  modeLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
    textAlign: 'center',
  },
  modeLabelActive: {
    color: COLORS.teal,
    fontWeight: '800',
  },
  amountSection: {
    gap: 8,
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  currencyPrefix: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.muted,
  },
  amountInput: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
  },
  denomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  denomChip: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  denomChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  splitBox: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  splitLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  splitInput: {
    width: 118,
    height: 38,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 10,
    textAlign: 'right',
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  settlementStats: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
  },
  calcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  calcLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  calcValue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  shortfallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shortfallLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  shortfallValue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.error,
  },
  creditBox: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 12,
    padding: 11,
    gap: 5,
  },
  creditLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#92400e',
  },
  creditValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#78350f',
  },
  textInput: {
    height: 42,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingHorizontal: 11,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 146,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
  },
  completeBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.48,
  },
});
