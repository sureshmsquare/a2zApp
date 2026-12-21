import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { useBillDrafts } from '../hooks/useBillDrafts';
import { billingApi } from '../api/billingApi';
import DraftListView from '../components/billing/DraftListView';
import BillEditorView from '../components/billing/BillEditorView';
import { canAccessBilling, classifyBillingError } from '../utils/billingHelpers';
import { COLORS } from '../utils/theme';

export default function BillingScreen({
  entryIntent,
  onBackToDashboard,
  onInvoicePosted,
  onViewInvoice,
  onStickyBarChange,
  onScrollToY,
  onScrollToEnd,
}) {
  const { user, selectedStore, recordActivity } = useAuth();
  const hasBillingAccess = canAccessBilling(user);
  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;

  const {
    userRole,
    drafts,
    pagination,
    filters,
    loading,
    error,
    isCreating,
    discardingDraft,
    isDiscarding,
    discardError,
    fetchDrafts,
    setPage,
    setBillType,
    setSearch,
    setShowDiscarded,
    openDiscardDialog,
    closeDiscardDialog,
    confirmDiscard,
    createDraft,
  } = useBillDrafts({ enabled: hasBillingAccess });

  // Scope draft selection to storeId and intent nonce so switching stores or choosing list resets cleanly
  const [selectionState, setSelectionState] = useState({
    storeId: currentStoreId,
    draftId: null,
    handledListNonce: 0,
  });
  const [openingState, setOpeningState] = useState({
    active: false,
    handledIntentNonce: null,
  });
  const [creatingError, setCreatingError] = useState(null);

  const handledIntentNonceRef = useRef(null);
  const cancelPendingCreateRef = useRef(false);
  const editorBackRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleRegisterEditorBack = useCallback((fn) => {
    editorBackRef.current = fn;
  }, []);

  const currentIntentNonce = entryIntent?.nonce ?? null;
  const currentIntentMode = entryIntent?.mode ?? null;

  const isPendingNewDraftIntent = Boolean(
    hasBillingAccess &&
      currentIntentMode === 'new-draft' &&
      currentIntentNonce &&
      openingState.handledIntentNonce !== currentIntentNonce
  );

  const isListResetPending = Boolean(
    currentIntentMode === 'list' &&
      currentIntentNonce &&
      selectionState.handledListNonce !== currentIntentNonce
  );

  const activeDraftId =
    selectionState.storeId === currentStoreId &&
    !isPendingNewDraftIntent &&
    !isListResetPending
      ? selectionState.draftId
      : null;

  const openingNewDraft =
    !activeDraftId && (openingState.active || isPendingNewDraftIntent);

  const startNewDraftFlow = useCallback(
    async ({ intentNonce = null } = {}) => {
      if (!hasBillingAccess) return;
      cancelPendingCreateRef.current = false;
      setCreatingError(null);
      setOpeningState({
        active: true,
        handledIntentNonce: intentNonce ?? handledIntentNonceRef.current,
      });

      const launchStoreId = currentStoreId;
      try {
        const res = await createDraft({ billType: 'cash' });
        const createdDraft = res?.data;

        if (!isMountedRef.current || cancelPendingCreateRef.current) {
          if (createdDraft?.id) {
            billingApi
              .discardDraft(
                createdDraft.id,
                createdDraft.version,
                launchStoreId ? { headers: { 'x-store-id': launchStoreId } } : {}
              )
              .catch(() => {});
          }
          return;
        }

        if (createdDraft?.id) {
          setSelectionState((prev) => ({
            storeId: launchStoreId,
            draftId: createdDraft.id,
            handledListNonce: prev.handledListNonce,
          }));
        } else {
          throw new Error(res?.message || 'Unable to open created bill draft.');
        }
      } catch (err) {
        if (isMountedRef.current && !err?.isStoreChanged && !cancelPendingCreateRef.current) {
          const classified = classifyBillingError(err, 'Failed to create bill draft.');
          setCreatingError(classified.message);
        }
      } finally {
        if (isMountedRef.current) {
          setOpeningState((prev) => ({
            active: false,
            handledIntentNonce: intentNonce ?? prev.handledIntentNonce,
          }));
        }
      }
    },
    [createDraft, currentStoreId, hasBillingAccess]
  );

  // Run entry intents asynchronously so state updates happen in async callbacks, not synchronously in effects
  useEffect(() => {
    if (!currentIntentNonce || currentIntentNonce === handledIntentNonceRef.current) {
      return undefined;
    }
    handledIntentNonceRef.current = currentIntentNonce;

    let canceled = false;
    Promise.resolve().then(() => {
      if (canceled || !isMountedRef.current) return;

      if (currentIntentMode === 'new-draft') {
        startNewDraftFlow({ intentNonce: currentIntentNonce });
      } else if (currentIntentMode === 'list') {
        cancelPendingCreateRef.current = true;
        setOpeningState({ active: false, handledIntentNonce: currentIntentNonce });
        setCreatingError(null);
        setSelectionState({
          storeId: currentStoreId,
          draftId: null,
          handledListNonce: currentIntentNonce,
        });
        fetchDrafts();
      }
    });

    return () => {
      canceled = true;
    };
  }, [currentIntentNonce, currentIntentMode, currentStoreId, startNewDraftFlow, fetchDrafts]);

  // Cancel any in-flight creation cleanly when user switches active store
  useEffect(() => {
    cancelPendingCreateRef.current = true;
  }, [currentStoreId]);

  const handleBackToList = useCallback(
    ({ didMutateList = false } = {}) => {
      setSelectionState((prev) => ({
        storeId: currentStoreId,
        draftId: null,
        handledListNonce: prev.handledListNonce,
      }));
      if (didMutateList) {
        fetchDrafts();
      }
    },
    [currentStoreId, fetchDrafts]
  );

  const handleDraftPosted = useCallback(
    (invoice, receipt) => {
      fetchDrafts();
      onInvoicePosted?.(invoice, receipt);
    },
    [fetchDrafts, onInvoicePosted]
  );

  const handleStartNewBillAfterPost = useCallback(() => {
    setSelectionState((prev) => ({
      storeId: currentStoreId,
      draftId: null,
      handledListNonce: prev.handledListNonce,
    }));
    fetchDrafts();
    startNewDraftFlow();
  }, [currentStoreId, fetchDrafts, startNewDraftFlow]);

  // Android hardware back handling
  useEffect(() => {
    if (!BackHandler || typeof BackHandler.addEventListener !== 'function') {
      return undefined;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (openingNewDraft) {
        cancelPendingCreateRef.current = true;
        setOpeningState((prev) => ({
          active: false,
          handledIntentNonce: currentIntentNonce ?? prev.handledIntentNonce,
        }));
        return true;
      }
      if (discardingDraft) {
        if (!isDiscarding) {
          closeDiscardDialog();
        }
        return true;
      }
      if (activeDraftId && typeof editorBackRef.current === 'function') {
        editorBackRef.current();
        return true;
      }
      if (typeof onBackToDashboard === 'function') {
        onBackToDashboard();
        return true;
      }
      return false;
    });

    return () => {
      subscription?.remove?.();
    };
  }, [
    activeDraftId,
    closeDiscardDialog,
    currentIntentNonce,
    discardingDraft,
    isDiscarding,
    onBackToDashboard,
    openingNewDraft,
  ]);

  if (!hasBillingAccess) {
    return (
      <View style={styles.stateCard}>
        <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
          <Ionicons name="lock-closed-outline" size={24} color={COLORS.error} />
        </View>
        <Text style={styles.stateTitle}>Access restricted</Text>
        <Text style={styles.stateMessage}>
          You do not have Billing permission for this workspace.
        </Text>
        <Pressable
          onPress={() => {
            recordActivity?.();
            onBackToDashboard?.();
          }}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
        >
          <Ionicons name="home-outline" size={16} color="#ffffff" />
          <Text style={styles.primaryButtonText}>Back to Dashboard</Text>
        </Pressable>
      </View>
    );
  }

  if (openingNewDraft && !activeDraftId) {
    return (
      <View style={styles.stateCard}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.stateTitle}>Opening new bill draft...</Text>
        <Pressable
          onPress={() => {
            cancelPendingCreateRef.current = true;
            setOpeningState((prev) => ({
              active: false,
              handledIntentNonce: currentIntentNonce ?? prev.handledIntentNonce,
            }));
          }}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  if (activeDraftId) {
    return (
      <BillEditorView
        key={activeDraftId}
        draftId={activeDraftId}
        onBackToList={handleBackToList}
        onStartNewBill={handleStartNewBillAfterPost}
        onDraftPosted={handleDraftPosted}
        onViewInvoice={onViewInvoice}
        onRegisterBackHandler={handleRegisterEditorBack}
        onStickyBarChange={onStickyBarChange}
        onScrollToY={onScrollToY}
        onScrollToEnd={onScrollToEnd}
      />
    );
  }

  return (
    <DraftListView
      drafts={drafts}
      loading={loading}
      error={error}
      filters={filters}
      pagination={pagination}
      userRole={userRole}
      storeName={selectedStore?.name}
      isCreating={isCreating}
      creatingError={creatingError}
      onDismissCreatingError={() => setCreatingError(null)}
      discardingDraft={discardingDraft}
      isDiscarding={isDiscarding}
      discardError={discardError}
      onSearchChange={setSearch}
      onBillTypeChange={setBillType}
      onShowDiscardedChange={setShowDiscarded}
      onRefresh={() => fetchDrafts()}
      onCreateDraft={() => startNewDraftFlow()}
      onOpenDraft={(id) => {
        recordActivity?.();
        setCreatingError(null);
        setSelectionState((prev) => ({
          storeId: currentStoreId,
          draftId: id,
          handledListNonce: prev.handledListNonce,
        }));
      }}
      onRequestDiscard={openDiscardDialog}
      onCancelDiscard={closeDiscardDialog}
      onConfirmDiscard={confirmDiscard}
      onPageChange={setPage}
      onBackToDashboard={onBackToDashboard}
    />
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 16,
    paddingVertical: 9,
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
});
