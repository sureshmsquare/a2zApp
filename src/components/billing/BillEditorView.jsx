import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { useBillDraft } from '../../hooks/useBillDraft';
import { billingApi } from '../../api/billingApi';
import { COLORS } from '../../utils/theme';
import {
  classifyBillingError,
  formatQuantity,
  formatRupees,
  getDraftCustomerLabel,
  getDraftTotalAmount,
  isDraftEmpty,
} from '../../utils/billingHelpers';
import DiscardDraftModal from './DiscardDraftModal';

function getApprovalChipLabel(draft) {
  const parts = [];
  if (draft?.discountStatus === 'pending') parts.push('Discount approval pending');
  if (draft?.creditOverrideStatus === 'pending') parts.push('Credit override pending');
  return parts.join(' • ');
}

export default function BillEditorView({
  draftId,
  onBackToList,
  onRegisterBackHandler,
}) {
  const { selectedStore, isAuthenticated, recordActivity } = useAuth();
  const {
    canViewPrices,
    draft,
    loading,
    error,
    savingStatus,
    lastSavedTime,
    isStale,
    hasPendingApproval,
    toast,
    reloadDraft,
    discardDraft,
    dismissToast,
  } = useBillDraft(draftId, { isActive: true });

  const [isDiscardModalOpen, setIsDiscardModalOpen] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState(null);
  const [isExiting, setIsExiting] = useState(false);

  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const latestDraftRef = useRef(draft);
  const ownerStoreIdRef = useRef(currentStoreId);
  const isAuthenticatedRef = useRef(isAuthenticated);
  const cleanupStartedRef = useRef(false);
  const exitingRef = useRef(false);

  useEffect(() => {
    latestDraftRef.current = draft;
    ownerStoreIdRef.current = currentStoreId;
    isAuthenticatedRef.current = isAuthenticated;
  }, [draft, currentStoreId, isAuthenticated]);

  const handleIntentionalBack = useCallback(async () => {
    if (isDiscardModalOpen) {
      if (!isDiscarding) {
        setIsDiscardModalOpen(false);
      }
      return;
    }
    if (exitingRef.current) return;
    exitingRef.current = true;
    recordActivity?.();

    const current = latestDraftRef.current;
    let didCleanup = false;
    if (
      current &&
      current.status === 'open' &&
      isDraftEmpty(current) &&
      !cleanupStartedRef.current
    ) {
      cleanupStartedRef.current = true;
      setIsExiting(true);
      try {
        await discardDraft();
        didCleanup = true;
      } catch {
        // Ignore cleanup failures (e.g. already discarded or offline) on exit
      } finally {
        setIsExiting(false);
      }
    }

    cleanupStartedRef.current = true;
    onBackToList?.({ didMutateList: didCleanup });
  }, [discardDraft, isDiscardModalOpen, isDiscarding, onBackToList, recordActivity]);

  useEffect(() => {
    onRegisterBackHandler?.(handleIntentionalBack);
    return () => {
      onRegisterBackHandler?.(null);
    };
  }, [handleIntentionalBack, onRegisterBackHandler]);

  // Safety cleanup when unmounted cleanly while empty (excluding logout)
  useEffect(() => {
    return () => {
      const current = latestDraftRef.current;
      const storeId = ownerStoreIdRef.current;
      if (
        !cleanupStartedRef.current &&
        isAuthenticatedRef.current &&
        current &&
        current.status === 'open' &&
        isDraftEmpty(current)
      ) {
        cleanupStartedRef.current = true;
        billingApi
          .discardDraft(
            current.id,
            current.version,
            storeId ? { headers: { 'x-store-id': storeId } } : {}
          )
          .catch(() => {});
      }
    };
  }, []);

  const handleConfirmDiscard = async () => {
    if (isDiscarding) return;
    setIsDiscarding(true);
    setDiscardError(null);
    try {
      cleanupStartedRef.current = true;
      await discardDraft();
      setIsDiscardModalOpen(false);
      onBackToList?.({ didMutateList: true });
    } catch (err) {
      cleanupStartedRef.current = false;
      const classified = classifyBillingError(err, 'Failed to discard draft');
      setDiscardError(classified.message);
      setIsDiscarding(false);
      if (classified.isConflict) {
        reloadDraft();
      }
    }
  };

  if (loading && !draft) {
    return (
      <View style={styles.stateCard}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.stateTitle}>Loading bill draft...</Text>
        <Pressable
          onPress={handleIntentionalBack}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="arrow-back" size={16} color={COLORS.text} />
          <Text style={styles.secondaryButtonText}>Back to drafts</Text>
        </Pressable>
      </View>
    );
  }

  if (error && !draft) {
    return (
      <View style={styles.stateCard}>
        <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
          <Ionicons name="warning-outline" size={24} color={COLORS.error} />
        </View>
        <Text style={styles.stateTitle}>Unable to load draft</Text>
        <Text style={styles.stateMessage}>{error}</Text>
        <View style={styles.errorActions}>
          <Pressable
            onPress={() => reloadDraft()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={16} color="#ffffff" />
            <Text style={styles.primaryButtonText}>Retry</Text>
          </Pressable>

          <Pressable
            onPress={handleIntentionalBack}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={16} color={COLORS.text} />
            <Text style={styles.secondaryButtonText}>Back to drafts</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!draft) {
    return null;
  }

  const isDiscarded = draft.status === 'discarded';
  const isCash = draft.billType !== 'credit';
  const lines = Array.isArray(draft.lines) ? draft.lines : [];
  const totalAmount = getDraftTotalAmount(draft);
  const blockers = Array.isArray(draft.blockers) ? draft.blockers : [];
  const warnings = Array.isArray(draft.warnings) ? draft.warnings : [];
  const taxBreakup = Array.isArray(draft.totals?.taxBreakup) ? draft.totals.taxBreakup : [];
  const pendingApprovalText = getApprovalChipLabel(draft);

  return (
    <View style={styles.container}>
      {/* Editor Top Bar */}
      <View style={styles.toolbar}>
        <View style={styles.toolbarLeft}>
          <Pressable
            onPress={handleIntentionalBack}
            disabled={isExiting}
            accessibilityLabel="Back to drafts"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            {isExiting ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons name="arrow-back" size={19} color={COLORS.text} />
            )}
          </Pressable>

          <View style={styles.toolbarTitleWrap}>
            <View style={styles.titleRow}>
              <Text style={styles.draftTitle} numberOfLines={1}>
                {draft.draftNumber || `Draft ${String(draft.id).slice(-6)}`}
              </Text>
              <View
                style={[
                  styles.statusBadge,
                  isDiscarded ? styles.statusDiscarded : styles.statusOpen,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    isDiscarded ? styles.statusDiscardedText : styles.statusOpenText,
                  ]}
                >
                  {draft.status === 'posted' ? 'Posted' : isDiscarded ? 'Discarded' : 'Draft'}
                </Text>
              </View>
            </View>

            <Text style={styles.syncMeta}>
              {savingStatus === 'saving'
                ? 'Saving changes...'
                : savingStatus === 'error'
                  ? 'Last sync failed'
                  : lastSavedTime
                    ? `Saved ${lastSavedTime} • v${draft.version || 1}`
                    : `v${draft.version || 1}`}
            </Text>
          </View>
        </View>

        <View style={styles.toolbarActions}>
          <Pressable
            onPress={() => reloadDraft()}
            disabled={loading}
            accessibilityLabel="Refresh draft"
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.pressed,
              loading && styles.disabled,
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={19} color={COLORS.text} />
            )}
          </Pressable>

          {!isDiscarded ? (
            <Pressable
              onPress={() => {
                recordActivity?.();
                setDiscardError(null);
                setIsDiscardModalOpen(true);
              }}
              accessibilityLabel="Discard draft"
              style={({ pressed }) => [styles.discardButton, pressed && styles.pressed]}
            >
              <Ionicons name="trash-outline" size={18} color={COLORS.error} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Stale Draft Banner */}
      {isStale ? (
        <View style={styles.warningBanner}>
          <Ionicons name="warning-outline" size={18} color="#b45309" />
          <View style={styles.warningBody}>
            <Text style={styles.warningTitle}>Draft changed or out of sync</Text>
            <Text style={styles.warningSubtitle}>
              Reload to fetch the latest server version before making edits.
            </Text>
          </View>
          <Pressable
            onPress={() => reloadDraft()}
            style={({ pressed }) => [styles.reloadChip, pressed && styles.pressed]}
          >
            <Text style={styles.reloadChipText}>Reload</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Inline Toast */}
      {toast ? (
        <View
          style={[
            styles.toastBanner,
            toast.type === 'error'
              ? styles.toastError
              : toast.type === 'warning'
                ? styles.toastWarning
                : styles.toastInfo,
          ]}
        >
          <Text style={styles.toastText}>{toast.message}</Text>
          <Pressable onPress={dismissToast} hitSlop={8}>
            <Ionicons name="close" size={16} color={COLORS.text} />
          </Pressable>
        </View>
      ) : null}

      {/* Active Approval Polling Banner */}
      {hasPendingApproval ? (
        <View style={styles.approvalBanner}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.approvalBannerText}>
            {pendingApprovalText || 'Approval pending'} — checking every 5s while active
          </Text>
        </View>
      ) : null}

      {/* Draft Header & Customer Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionLabel}>BILL OVERVIEW</Text>
          <View
            style={[
              styles.billTypePill,
              isCash ? styles.billTypeCash : styles.billTypeCredit,
            ]}
          >
            <Text
              style={[
                styles.billTypeText,
                isCash ? styles.billTypeTextCash : styles.billTypeTextCredit,
              ]}
            >
              {isCash ? 'Cash bill' : 'Credit bill'}
            </Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="person-outline" size={16} color={COLORS.muted} />
          <View style={styles.infoTextWrap}>
            <Text style={styles.infoPrimary}>{getDraftCustomerLabel(draft)}</Text>
            {draft.customer?.mobile || draft.walkIn?.mobile ? (
              <Text style={styles.infoSecondary}>
                {draft.customer?.mobile || draft.walkIn?.mobile}
              </Text>
            ) : null}
          </View>
        </View>

        {selectedStore?.name ? (
          <View style={styles.infoRow}>
            <Ionicons name="storefront-outline" size={16} color={COLORS.muted} />
            <Text style={styles.infoSecondary}>{selectedStore.name}</Text>
          </View>
        ) : null}

        {draft.credit ? (
          <View style={styles.creditStrip}>
            <Text style={styles.creditText}>
              Credit terms: {draft.credit.terms} • Status: {draft.credit.status}
            </Text>
            {draft.credit.availableCredit !== undefined ? (
              <Text style={styles.creditSubtext}>
                Available credit: {formatRupees(draft.credit.availableCredit)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Lines Card */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.sectionLabel}>ITEMS ({lines.length})</Text>
          {draft.summary ? (
            <Text style={styles.summaryMeta}>
              {draft.summary.matchedCount || 0} matched
              {draft.summary.unclearCount > 0 ? ` • ${draft.summary.unclearCount} unclear` : ''}
            </Text>
          ) : null}
        </View>

        {lines.length === 0 ? (
          <View style={styles.emptyLinesBox}>
            <Ionicons name="cube-outline" size={22} color={COLORS.subtle} />
            <Text style={styles.emptyLinesTitle}>No items in this draft yet</Text>
            <Text style={styles.emptyLinesSubtitle}>
              Item search, smart parsing, barcode scanning, payments & approvals will appear here in upcoming phases.
            </Text>
          </View>
        ) : (
          <View style={styles.linesStack}>
            {lines.map((line, idx) => {
              const isUnclear = line.status === 'unclear';
              return (
                <View
                  key={line.lineId || `${line.productCode || 'line'}-${idx}`}
                  style={[styles.lineRow, idx > 0 && styles.lineRowBorder]}
                >
                  <View style={styles.lineHeader}>
                    <Text style={styles.lineName} numberOfLines={2}>
                      {line.itemName || line.inputText || 'Unnamed item'}
                    </Text>

                    {canViewPrices && line.amount !== undefined ? (
                      <Text style={styles.lineAmount}>{formatRupees(line.amount)}</Text>
                    ) : null}
                  </View>

                  <View style={styles.lineMetaRow}>
                    <Text style={styles.lineQty}>
                      Qty: {formatQuantity(line.quantity)} {line.unitLabel || line.unitType || 'UNIT'}
                      {canViewPrices && line.rate !== undefined
                        ? `  @ ${formatRupees(line.rate)}`
                        : ''}
                    </Text>

                    {isUnclear ? (
                      <View style={styles.unclearChip}>
                        <Text style={styles.unclearChipText}>
                          {line.unclearReason || 'Needs match'}
                        </Text>
                      </View>
                    ) : line.stock && line.stock.enough === false ? (
                      <View style={styles.stockWarnChip}>
                        <Text style={styles.stockWarnText}>
                          Low stock ({formatQuantity(line.stock.availableBase)})
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Backend Totals & Validations */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>SUMMARY (SERVER CALCULATED)</Text>

        {canViewPrices && draft.totals?.subtotal !== undefined ? (
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalValue}>{formatRupees(draft.totals.subtotal)}</Text>
          </View>
        ) : null}

        {draft.totals?.discount ? (
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Approved discount</Text>
            <Text style={[styles.totalValue, { color: COLORS.success }]}>
              -{formatRupees(draft.totals.discount)}
            </Text>
          </View>
        ) : null}

        {canViewPrices && taxBreakup.length > 0 ? (
          <View style={styles.taxList}>
            {taxBreakup.map((taxItem, idx) => (
              <View key={`${taxItem.ratePercent}-${idx}`} style={styles.totalLine}>
                <Text style={styles.totalSubLabel}>GST {taxItem.ratePercent}%</Text>
                <Text style={styles.totalSubValue}>{formatRupees(taxItem.tax)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {canViewPrices && draft.totals?.roundOff ? (
          <View style={styles.totalLine}>
            <Text style={styles.totalSubLabel}>Round off</Text>
            <Text style={styles.totalSubValue}>{formatRupees(draft.totals.roundOff)}</Text>
          </View>
        ) : null}

        <View style={styles.grandTotalRow}>
          <Text style={styles.grandTotalLabel}>Bill total</Text>
          <Text style={styles.grandTotalValue}>{formatRupees(totalAmount)}</Text>
        </View>

        {blockers.length > 0 ? (
          <View style={styles.validationBox}>
            <Text style={styles.validationHeading}>Blockers</Text>
            {blockers.map((msg, i) => (
              <Text key={`blk-${i}`} style={styles.blockerText}>
                • {typeof msg === 'string' ? msg : msg?.message || JSON.stringify(msg)}
              </Text>
            ))}
          </View>
        ) : null}

        {warnings.length > 0 ? (
          <View style={styles.validationWarnBox}>
            <Text style={styles.validationWarnHeading}>Warnings</Text>
            {warnings.map((msg, i) => (
              <Text key={`wrn-${i}`} style={styles.warningItemText}>
                • {typeof msg === 'string' ? msg : msg?.message || JSON.stringify(msg)}
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      <DiscardDraftModal
        visible={isDiscardModalOpen}
        draft={draft}
        isDiscarding={isDiscarding}
        error={discardError}
        onCancel={() => {
          setIsDiscardModalOpen(false);
          setDiscardError(null);
        }}
        onConfirm={handleConfirmDiscard}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  toolbarTitleWrap: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  draftTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.ink,
    flexShrink: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusOpen: {
    backgroundColor: COLORS.primarySoft,
    borderColor: '#f5c299',
  },
  statusDiscarded: {
    backgroundColor: '#f1f5f9',
    borderColor: COLORS.borderStrong,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusOpenText: {
    color: COLORS.primaryDark,
  },
  statusDiscardedText: {
    color: COLORS.muted,
  },
  syncMeta: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discardButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 14,
    padding: 12,
  },
  warningBody: {
    flex: 1,
    gap: 2,
  },
  warningTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400e',
  },
  warningSubtitle: {
    fontSize: 12,
    color: '#b45309',
  },
  reloadChip: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  reloadChipText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  toastInfo: {
    backgroundColor: COLORS.tealSoft,
    borderColor: '#b7e4df',
  },
  toastWarning: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  toastError: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  toastText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  approvalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#f5c299',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  approvalBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: COLORS.subtle,
  },
  billTypePill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  billTypeCash: {
    backgroundColor: COLORS.tealSoft,
    borderColor: '#b7e4df',
  },
  billTypeCredit: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
  },
  billTypeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  billTypeTextCash: {
    color: COLORS.teal,
  },
  billTypeTextCredit: {
    color: '#1d4ed8',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoTextWrap: {
    flex: 1,
  },
  infoPrimary: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  infoSecondary: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  creditStrip: {
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  creditText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  creditSubtext: {
    fontSize: 12,
    color: COLORS.muted,
  },
  summaryMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  emptyLinesBox: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyLinesTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  emptyLinesSubtitle: {
    fontSize: 12.5,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  linesStack: {
    gap: 10,
  },
  lineRow: {
    gap: 4,
  },
  lineRowBorder: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  lineHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  lineName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  lineAmount: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  lineMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  lineQty: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  unclearChip: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unclearChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#b45309',
  },
  stockWarnChip: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  stockWarnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 13.5,
    color: COLORS.text,
    fontWeight: '500',
  },
  totalValue: {
    fontSize: 13.5,
    color: COLORS.ink,
    fontWeight: '700',
  },
  taxList: {
    gap: 4,
  },
  totalSubLabel: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  totalSubValue: {
    fontSize: 12.5,
    color: COLORS.text,
    fontWeight: '600',
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  grandTotalLabel: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  grandTotalValue: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  validationBox: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  validationHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.error,
  },
  blockerText: {
    fontSize: 12,
    color: COLORS.error,
    lineHeight: 17,
  },
  validationWarnBox: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    padding: 10,
    gap: 3,
  },
  validationWarnHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400e',
  },
  warningItemText: {
    fontSize: 12,
    color: '#b45309',
    lineHeight: 17,
  },
  stateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 12,
  },
  stateIconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 16,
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
  errorActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  secondaryButtonText: {
    color: COLORS.text,
    fontSize: 13.5,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});

