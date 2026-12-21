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
  isDraftEmpty,
} from '../../utils/billingHelpers';
import BillTypeToggle from './BillTypeToggle';
import CustomerStrip from './CustomerStrip';
import EntryPanel from './EntryPanel';
import ReviewLines from './ReviewLines';
import BillSummaryCard from './BillSummaryCard';
import DiscardDraftModal from './DiscardDraftModal';
import BarcodeScannerModal from './BarcodeScannerModal';
import RequestDiscountModal from './RequestDiscountModal';
import RequestCreditOverrideModal from './RequestCreditOverrideModal';
import PaymentModal from './PaymentModal';
import PostSuccessModal from './PostSuccessModal';
import ReceiptPrintModal from './ReceiptPrintModal';

function getApprovalChipLabel(draft) {
  const parts = [];
  if (draft?.discountStatus === 'pending') parts.push('Discount approval pending');
  if (draft?.creditOverrideStatus === 'pending') parts.push('Credit override pending');
  return parts.join(' • ');
}

export default function BillEditorView({
  draftId,
  onBackToList,
  onStartNewBill,
  onDraftPosted,
  onViewInvoice,
  onRegisterBackHandler,
  onStickyBarChange,
  onScrollToY,
  onScrollToEnd,
}) {
  const { user, selectedStore, isAuthenticated, recordActivity } = useAuth();
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false);
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [isCreditOverrideModalOpen, setIsCreditOverrideModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [postedResult, setPostedResult] = useState(null);
  const [printInvoiceId, setPrintInvoiceId] = useState(null);

  const {
    userRole,
    canViewPrices,
    draft,
    loading,
    error,
    savingStatus,
    lastSavedTime,
    isStale,
    hasPendingApproval,
    toast,
    matchSummary,
    reloadDraft,
    updateHeader,
    parseLines,
    extractFromFile,
    addLine,
    updateLine,
    deleteLine,
    refreshPrices,
    discardDraft,
    requestDiscount,
    cancelDiscount,
    requestCreditOverride,
    cancelCreditOverride,
    showToast,
    dismissToast,
  } = useBillDraft(draftId, { isActive: !postedResult && !printInvoiceId });

  const [isDiscardModalOpen, setIsDiscardModalOpen] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState(null);
  const [isExiting, setIsExiting] = useState(false);
  const [isRefreshingPrices, setIsRefreshingPrices] = useState(false);

  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const allowNegativeStock = Boolean(selectedStore?.allowNegativeStock);
  const effectiveRole = user?.role || userRole || 'salesman';

  const latestDraftRef = useRef(draft);
  const ownerStoreIdRef = useRef(currentStoreId);
  const isAuthenticatedRef = useRef(isAuthenticated);
  const cleanupStartedRef = useRef(false);
  const exitingRef = useRef(false);
  const flushRegistryRef = useRef(new Map());
  const entrySectionYRef = useRef(0);
  const summarySectionYRef = useRef(null);

  useEffect(() => {
    latestDraftRef.current = draft;
    ownerStoreIdRef.current = currentStoreId;
    isAuthenticatedRef.current = isAuthenticated;
  }, [draft, currentStoreId, isAuthenticated]);

  const registerFlushHandler = useCallback((key, handlerOrEntry) => {
    if (!key) return;
    if (!handlerOrEntry) {
      flushRegistryRef.current.delete(key);
      return;
    }
    const entry =
      typeof handlerOrEntry === 'function'
        ? { flush: handlerOrEntry, cancel: null }
        : handlerOrEntry;
    flushRegistryRef.current.set(key, entry);
  }, []);

  const cancelPendingEdit = useCallback((key) => {
    const entry = flushRegistryRef.current.get(key);
    if (entry && typeof entry.cancel === 'function') {
      entry.cancel();
    }
  }, []);

  const flushPendingEdits = useCallback(async () => {
    const entries = Array.from(flushRegistryRef.current.values());
    for (const entry of entries) {
      if (entry && typeof entry.flush === 'function') {
        await entry.flush();
      }
    }
  }, []);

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

    await flushPendingEdits();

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
    onStickyBarChange?.(null);
    onBackToList?.({ didMutateList: didCleanup });
  }, [
    discardDraft,
    flushPendingEdits,
    isDiscardModalOpen,
    isDiscarding,
    onBackToList,
    onStickyBarChange,
    recordActivity,
  ]);

  useEffect(() => {
    onRegisterBackHandler?.(handleIntentionalBack);
    return () => {
      onRegisterBackHandler?.(null);
    };
  }, [handleIntentionalBack, onRegisterBackHandler]);

  // Safety cleanup when unmounted cleanly while empty (excluding logout)
  useEffect(() => {
    return () => {
      onStickyBarChange?.(null);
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
  }, [onStickyBarChange]);

  const handleSaveDraft = useCallback(async () => {
    if (!latestDraftRef.current || latestDraftRef.current.status !== 'open') return;
    recordActivity?.();
    await flushPendingEdits();
    const updated = await reloadDraft();
    if (updated) {
      showToast('Draft saved', 'info');
    }
  }, [flushPendingEdits, recordActivity, reloadDraft, showToast]);

  const handleRefreshPrices = useCallback(async () => {
    if (isRefreshingPrices) return;
    recordActivity?.();
    setIsRefreshingPrices(true);
    try {
      await flushPendingEdits();
      await refreshPrices();
    } finally {
      setIsRefreshingPrices(false);
    }
  }, [flushPendingEdits, isRefreshingPrices, recordActivity, refreshPrices]);

  const handleBillTypeChange = useCallback(
    async (nextBillType) => {
      const current = latestDraftRef.current;
      if (!current || current.status !== 'open' || current.billType === nextBillType) {
        return;
      }
      recordActivity?.();
      await flushPendingEdits();
      await updateHeader({ billType: nextBillType });
    },
    [flushPendingEdits, recordActivity, updateHeader]
  );

  const handleUpdateHeader = useCallback(
    async (patch) => {
      const current = latestDraftRef.current;
      if (!current || current.status !== 'open') return null;
      return updateHeader(patch);
    },
    [updateHeader]
  );

  const handleDeleteLine = useCallback(
    async (lineId) => {
      if (!lineId) return null;
      cancelPendingEdit(`qty:${lineId}`);
      return deleteLine(lineId);
    },
    [cancelPendingEdit, deleteLine]
  );

  const handleScrollToEntry = useCallback(() => {
    recordActivity?.();
    onScrollToY?.(Math.max(0, entrySectionYRef.current - 8));
  }, [onScrollToY, recordActivity]);

  const handleScrollToSummary = useCallback(() => {
    recordActivity?.();
    if (summarySectionYRef.current !== null && typeof onScrollToY === 'function') {
      onScrollToY(Math.max(0, summarySectionYRef.current - 8));
    } else {
      onScrollToEnd?.();
    }
  }, [onScrollToEnd, onScrollToY, recordActivity]);

  const handleOpenBarcodeScanner = useCallback(() => {
    const current = latestDraftRef.current;
    if (!current || current.status !== 'open' || isStale) return;
    recordActivity?.();
    setIsBarcodeModalOpen(true);
  }, [isStale, recordActivity]);

  const handleScannedBarcodeAdd = useCallback(
    async ({ itemId, quantity = 1, unitType = 'UNIT' }) => {
      if (!itemId) {
        return { success: false, message: 'Invalid scanned item.' };
      }
      await flushPendingEdits();
      return addLine({ itemId, quantity, unitType });
    },
    [addLine, flushPendingEdits]
  );

  const handleCancelDiscount = useCallback(async () => {
    recordActivity?.();
    await flushPendingEdits();
    const res = await cancelDiscount();
    if (res?.success !== false) {
      showToast('Discount request cancelled.', 'info');
    }
  }, [cancelDiscount, flushPendingEdits, recordActivity, showToast]);

  const handleCancelCreditOverride = useCallback(async () => {
    recordActivity?.();
    await flushPendingEdits();
    const res = await cancelCreditOverride();
    if (res?.success !== false) {
      showToast('Credit override request cancelled.', 'info');
    }
  }, [cancelCreditOverride, flushPendingEdits, recordActivity, showToast]);

  const handleContinueToPayment = useCallback(async () => {
    const current = latestDraftRef.current;
    if (!current || current.status !== 'open') return;
    recordActivity?.();
    await flushPendingEdits();

    const latest = latestDraftRef.current;
    if (!latest || latest.status !== 'open') return;
    const pendingNow =
      latest.discountStatus === 'pending' ||
      latest.creditOverrideStatus === 'pending';
    const hasBlockers =
      Array.isArray(latest.blockers) && latest.blockers.length > 0;
    const hasApprovals =
      Array.isArray(latest.requiredApprovals) && latest.requiredApprovals.length > 0;

    if (!latest.readyToSubmit || pendingNow || hasBlockers || hasApprovals) {
      showToast('Resolve blockers or pending approvals before payment.', 'warning');
      handleScrollToSummary();
      return;
    }

    setIsPaymentModalOpen(true);
  }, [flushPendingEdits, handleScrollToSummary, recordActivity, showToast]);

  const handlePaymentSuccess = useCallback(
    (invoice, receipt) => {
      cleanupStartedRef.current = true;
      setIsPaymentModalOpen(false);
      setPostedResult({ invoice, receipt });
      onDraftPosted?.(invoice, receipt);
      reloadDraft().catch(() => {});
    },
    [onDraftPosted, reloadDraft]
  );

  const handleOpenReceiptModal = useCallback((invoiceId) => {
    const cleanId = invoiceId || latestDraftRef.current?.invoiceId;
    if (!cleanId) return;
    setPrintInvoiceId(cleanId);
  }, []);

  // Keep sticky bar synced above bottom navigation bar
  useEffect(() => {
    if (typeof onStickyBarChange !== 'function') return undefined;
    let canceled = false;
    Promise.resolve().then(() => {
      if (canceled) return;
      onStickyBarChange(
        draft
          ? {
              draft,
              savingStatus,
              hasPendingApproval,
              onScrollToSummary: handleScrollToSummary,
              onSaveDraft: handleSaveDraft,
              onContinueToPayment: handleContinueToPayment,
              onOpenReceipt:
                draft.status === 'posted' && draft.invoiceId
                  ? () => handleOpenReceiptModal(draft.invoiceId)
                  : undefined,
            }
          : null
      );
    });
    return () => {
      canceled = true;
    };
  }, [
    draft,
    handleContinueToPayment,
    handleOpenReceiptModal,
    handleSaveDraft,
    handleScrollToSummary,
    hasPendingApproval,
    onStickyBarChange,
    savingStatus,
  ]);

  const handleConfirmDiscard = async () => {
    if (isDiscarding) return;
    setIsDiscarding(true);
    setDiscardError(null);
    try {
      cleanupStartedRef.current = true;
      await discardDraft();
      setIsDiscardModalOpen(false);
      onStickyBarChange?.(null);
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
  const isOpen = draft.status === 'open';
  const isEditable = isOpen && !isStale;
  const lines = Array.isArray(draft.lines) ? draft.lines : [];
  const pendingApprovalText = getApprovalChipLabel(draft);

  return (
    <View style={styles.container}>
      {/* 1. Editor Top Toolbar */}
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

          {isOpen ? (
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

      {draft.status === 'posted' && draft.invoiceId ? (
        <View style={styles.postedBanner}>
          <View style={styles.postedBannerLeft}>
            <Ionicons name="checkmark-circle" size={19} color={COLORS.success} />
            <View style={styles.warningBody}>
              <Text style={styles.postedBannerTitle}>Invoice Posted</Text>
              <Text style={styles.postedBannerSubtitle}>
                {draft.invoiceNumber
                  ? `Bill ${draft.invoiceNumber} is finalized (read-only).`
                  : 'This bill has been posted and is read-only.'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => handleOpenReceiptModal(draft.invoiceId)}
            style={({ pressed }) => [styles.receiptPillBtn, pressed && styles.pressed]}
          >
            <Ionicons name="print-outline" size={15} color="#ffffff" />
            <Text style={styles.receiptPillBtnText}>Receipt</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 2. Stale Draft Banner */}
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

      {/* 3. Inline Toast */}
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

      {/* 4. Active Approval Polling Banner */}
      {hasPendingApproval ? (
        <View style={styles.approvalBanner}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.approvalBannerText}>
            {pendingApprovalText || 'Approval pending'} — checking every 5s while active
          </Text>
        </View>
      ) : null}

      {/* 5. Bill Type Toggle (Cash / Credit) */}
      <BillTypeToggle
        value={draft.billType}
        onChange={handleBillTypeChange}
        disabled={!isEditable || savingStatus === 'saving'}
      />

      {/* 6. Customer & Credit Health Details */}
      <CustomerStrip
        draft={draft}
        onUpdateHeader={handleUpdateHeader}
        registerFlushHandler={registerFlushHandler}
        onRequestCreditOverride={() => {
          recordActivity?.();
          setIsCreditOverrideModalOpen(true);
        }}
        onCancelCreditOverride={handleCancelCreditOverride}
        userRole={effectiveRole}
        disabled={!isEditable}
      />

      {/* 7. Item Entry Panel (Type / Paste, Find Item, Upload / Camera & Scan) */}
      <View
        onLayout={(e) => {
          entrySectionYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <EntryPanel
          onParseLines={parseLines}
          onExtractFromFile={extractFromFile}
          onAddItem={addLine}
          onOpenBarcodeScanner={handleOpenBarcodeScanner}
          matchSummary={matchSummary}
          userRole={effectiveRole}
          disabled={!isEditable}
        />
      </View>

      {/* 8. Review Items */}
      <ReviewLines
        lines={lines}
        summary={draft.summary}
        userRole={canViewPrices ? 'admin' : effectiveRole}
        allowNegativeStock={allowNegativeStock}
        onUpdateLine={updateLine}
        onDeleteLine={handleDeleteLine}
        onFocusInput={handleScrollToEntry}
        registerFlushHandler={registerFlushHandler}
        flushPendingEdits={flushPendingEdits}
        disabled={!isEditable}
      />

      {/* 9. Server-Calculated Bill Summary */}
      <View
        onLayout={(e) => {
          summarySectionYRef.current = e.nativeEvent.layout.y;
        }}
      >
        <BillSummaryCard
          draft={draft}
          userRole={canViewPrices ? 'admin' : effectiveRole}
          savingStatus={savingStatus}
          isRefreshingPrices={isRefreshingPrices}
          onRefreshPrices={handleRefreshPrices}
          onSaveDraft={handleSaveDraft}
          onRequestDiscount={() => {
            recordActivity?.();
            setIsDiscountModalOpen(true);
          }}
          onCancelDiscount={handleCancelDiscount}
          onRequestCreditOverride={() => {
            recordActivity?.();
            setIsCreditOverrideModalOpen(true);
          }}
          onCancelCreditOverride={handleCancelCreditOverride}
          onContinueToPayment={handleContinueToPayment}
        />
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

      {isBarcodeModalOpen ? (
        <BarcodeScannerModal
          visible={isBarcodeModalOpen}
          disabled={!isEditable}
          onAddScannedItem={handleScannedBarcodeAdd}
          onClose={() => setIsBarcodeModalOpen(false)}
        />
      ) : null}

      {isDiscountModalOpen ? (
        <RequestDiscountModal
          visible={isDiscountModalOpen}
          draft={draft}
          onSubmit={requestDiscount}
          onClose={() => setIsDiscountModalOpen(false)}
        />
      ) : null}

      {isCreditOverrideModalOpen ? (
        <RequestCreditOverrideModal
          visible={isCreditOverrideModalOpen}
          draft={draft}
          onSubmit={requestCreditOverride}
          onClose={() => setIsCreditOverrideModalOpen(false)}
        />
      ) : null}

      {isPaymentModalOpen ? (
        <PaymentModal
          visible={isPaymentModalOpen}
          draft={draft}
          onSuccess={handlePaymentSuccess}
          onReloadDraft={reloadDraft}
          onClose={() => setIsPaymentModalOpen(false)}
        />
      ) : null}

      {postedResult?.invoice ? (
        <PostSuccessModal
          visible={Boolean(postedResult?.invoice)}
          invoice={postedResult.invoice}
          receipt={postedResult.receipt}
          onPrint={() => {
            const targetInvoiceId = postedResult?.invoice?.id || draft?.invoiceId;
            setPostedResult(null);
            if (targetInvoiceId) {
              setPrintInvoiceId(targetInvoiceId);
            }
          }}
          onViewInvoice={
            onViewInvoice
              ? () => {
                  const postedInvoice = postedResult?.invoice;
                  setPostedResult(null);
                  onStickyBarChange?.(null);
                  if (postedInvoice) {
                    onViewInvoice(postedInvoice);
                  }
                }
              : undefined
          }
          onNewBill={() => {
            setPostedResult(null);
            onStickyBarChange?.(null);
            onStartNewBill?.();
          }}
          onViewDrafts={() => {
            setPostedResult(null);
            onStickyBarChange?.(null);
            onBackToList?.({ didMutateList: true });
          }}
          onClose={() => setPostedResult(null)}
        />
      ) : null}

      {printInvoiceId ? (
        <ReceiptPrintModal
          visible={Boolean(printInvoiceId)}
          invoiceId={printInvoiceId}
          initialInvoice={postedResult?.invoice || null}
          onClose={() => setPrintInvoiceId(null)}
        />
      ) : null}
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
  postedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  postedBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  postedBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065f46',
  },
  postedBannerSubtitle: {
    fontSize: 11.5,
    color: '#047857',
  },
  receiptPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  receiptPillBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
});
