import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import SettingsHome from '../components/settings/SettingsHome';
import {
  BillingSection,
  CompanySection,
  NotificationsSection,
  PersonSection,
  ReceiptSection,
  StaffSection,
  TaxSection,
} from '../components/settings/SettingsSections';
import SignaturePadModal from '../components/settings/SignaturePadModal';
import {
  Banner,
  Card,
  ConfirmDialog,
  PrimaryButton,
  SecondaryButton,
  SETTINGS_COLORS,
} from '../components/settings/SettingsUi';
import {
  cloneSettingsSnapshot,
  isSectionDirty,
  isStaffDraftDirty,
  mergeStoreDtoIntoSnapshot,
  normalizeStaffMember,
  validateSection,
} from '../utils/settingsModel';
import { classifySettingsError, createSettingsService } from '../utils/settingsService';

const SECTION_TITLES = {
  company: 'Company profile',
  tax: 'Tax settings',
  billing: 'Billing settings',
  receipt: 'Receipt & signature',
  notifications: 'Notifications',
  staff: 'Staff & permissions',
  person: 'Staff member',
};

const SAVE_BUTTON_LABELS = {
  company: 'Save company details',
  tax: 'Save tax settings',
  billing: 'Save billing settings',
  receipt: 'Save receipt settings',
  notifications: 'Save notifications',
};

const SECTION_SAVE_KEY_MAP = {
  company: 'company',
  tax: 'tax',
  billing: 'billing',
  receipt: 'receipt',
  notifications: 'notifications',
};

export default function SettingsScreen({
  onBackToDashboard,
  onStickyBarChange,
  onRefreshConfigChange,
  onRegisterLeaveGuard,
  serviceOverride = null,
}) {
  const { user, selectedStore, syncSelectedStoreDetails, recordActivity } = useAuth();
  const service = useMemo(() => serviceOverride || createSettingsService(), [serviceOverride]);

  const currentStoreId = selectedStore?.id ? String(selectedStore.id) : null;
  const userId = user?.id ? String(user.id) : null;
  const isAdmin = user?.role === 'admin';
  const sessionKey = currentStoreId && userId ? `${currentStoreId}:${userId}` : null;

  const [loadedSessionKey, setLoadedSessionKey] = useState(sessionKey);
  const [section, setSection] = useState(null);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(Boolean(sessionKey));
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null); // { message, isForbidden }

  const [errors, setErrors] = useState({});
  const [sectionBanner, setSectionBanner] = useState(null); // { tone, text }
  const [saving, setSaving] = useState(false);

  // Staff member editor state
  const [editingMember, setEditingMember] = useState(null);
  const [personDraft, setPersonDraft] = useState(() => service.createBlankStaffDraft());
  const [personError, setPersonError] = useState('');
  const [staffStatusBusyId, setStaffStatusBusyId] = useState(null);
  const [staffStatusNotice, setStaffStatusNotice] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  // Receipt signature state (independent of style edits)
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [signatureBusy, setSignatureBusy] = useState(false);
  const [signatureNotice, setSignatureNotice] = useState(null);
  const [removeSigConfirmOpen, setRemoveSigConfirmOpen] = useState(false);

  // Unsaved leave guard prompt
  const [discardPrompt, setDiscardPrompt] = useState(null); // { onProceed }

  const isMountedRef = useRef(true);
  const activeStoreIdRef = useRef(currentStoreId);
  const loadSeqRef = useRef(0);
  const abortControllerRef = useRef(null);
  const pendingSaveRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort?.();
    };
  }, []);

  useEffect(() => {
    activeStoreIdRef.current = currentStoreId;
  }, [currentStoreId]);

  const loadSettings = useCallback(
    async ({ silent = false } = {}) => {
      if (!sessionKey || !currentStoreId) return;

      if (!isAdmin) {
        setSaved(null);
        setDraft(null);
        setLoading(false);
        setRefreshing(false);
        setLoadError({
          isForbidden: true,
          message:
            'Only store Administrators can view or modify store settings and staff accounts.',
        });
        return;
      }

      abortControllerRef.current?.abort?.();
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      const seq = ++loadSeqRef.current;
      const requestedStoreId = currentStoreId;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);

      try {
        const snapshot = await service.load({
          currentUser: user,
          expectedStoreId: requestedStoreId,
          signal: controller?.signal,
        });

        if (
          !isMountedRef.current ||
          seq !== loadSeqRef.current ||
          activeStoreIdRef.current !== requestedStoreId
        ) {
          return;
        }

        setSaved(snapshot);
        setDraft(cloneSettingsSnapshot(snapshot));
        setLoadError(null);
      } catch (err) {
        if (
          !isMountedRef.current ||
          seq !== loadSeqRef.current ||
          activeStoreIdRef.current !== requestedStoreId
        ) {
          return;
        }
        const classified = classifySettingsError(err, 'Unable to load store settings.');
        if (classified.isCanceled || err?.isStaleStore) return;

        setLoadError({
          isForbidden: classified.isForbidden,
          message: classified.isForbidden
            ? 'You do not have Admin permission to access Store Settings.'
            : classified.message,
        });
      } finally {
        if (isMountedRef.current && seq === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [currentStoreId, isAdmin, service, sessionKey, user]
  );

  // Reset UI & load cleanly whenever store/user session changes (async microtask avoids sync setState in effect)
  useEffect(() => {
    let canceled = false;

    Promise.resolve().then(() => {
      if (canceled || !isMountedRef.current) return;

      setLoadedSessionKey(sessionKey);
      setSection(null);
      setSaved(null);
      setDraft(null);
      setErrors({});
      setSectionBanner(null);
      setEditingMember(null);
      setPersonDraft(service.createBlankStaffDraft());
      setPersonError('');
      setStaffStatusNotice(null);
      setSignatureNotice(null);
      setSignatureModalOpen(false);
      setRemoveSigConfirmOpen(false);
      setDeactivateTarget(null);
      setDiscardPrompt(null);

      if (sessionKey) {
        loadSettings();
      } else {
        setLoading(false);
      }
    });

    return () => {
      canceled = true;
    };
  }, [sessionKey, loadSettings, service]);

  const isSessionSynced = loadedSessionKey === sessionKey;
  const activeSection = isSessionSynced ? section : null;
  const activeSaved = isSessionSynced ? saved : null;
  const activeDraft = isSessionSynced ? draft : null;
  const activeLoading = sessionKey ? (!isSessionSynced || loading) : false;
  const activeLoadError = isSessionSynced ? loadError : null;

  const currentDirty = useMemo(() => {
    if (!activeSection) return false;
    if (activeSection === 'person') {
      return isStaffDraftDirty(editingMember, personDraft);
    }
    return isSectionDirty(activeSection, activeSaved, activeDraft);
  }, [activeDraft, activeSaved, activeSection, editingMember, personDraft]);

  const discardCurrentSectionEdits = useCallback(() => {
    setErrors({});
    setSectionBanner(null);
    setPersonError('');
    if (activeSection === 'person') {
      setEditingMember(null);
      setPersonDraft(service.createBlankStaffDraft());
      return;
    }
    if (activeSection && activeSaved && SECTION_SAVE_KEY_MAP[activeSection]) {
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              [activeSection]: cloneSettingsSnapshot(activeSaved)[activeSection],
            }
          : prev
      );
    }
  }, [activeSaved, activeSection, service]);

  const requestWithUnsavedCheck = useCallback(
    (proceedFn) => {
      if (saving || signatureBusy) return;
      if (!currentDirty) {
        proceedFn();
        return;
      }
      setDiscardPrompt({ onProceed: proceedFn });
    },
    [currentDirty, saving, signatureBusy]
  );

  // Expose leave guard to App shell (bottom tabs / store switcher / profile avatar)
  useEffect(() => {
    onRegisterLeaveGuard?.(requestWithUnsavedCheck);
    return () => {
      onRegisterLeaveGuard?.(null);
    };
  }, [onRegisterLeaveGuard, requestWithUnsavedCheck]);

  // Configure pull-to-refresh only on Home & Staff list so form inputs stay safe
  useEffect(() => {
    if (!onRefreshConfigChange) return undefined;
    if (isAdmin && (activeSection === null || activeSection === 'staff') && !activeLoading) {
      onRefreshConfigChange({
        refreshing,
        onRefresh: () => {
          recordActivity();
          loadSettings({ silent: true });
        },
      });
    } else {
      onRefreshConfigChange(null);
    }
    return () => {
      onRefreshConfigChange(null);
    };
  }, [activeLoading, activeSection, isAdmin, loadSettings, onRefreshConfigChange, recordActivity, refreshing]);

  // Navigate back within Settings hierarchy
  const navigateBackStep = useCallback(() => {
    recordActivity();
    if (signatureModalOpen) {
      if (!signatureBusy) setSignatureModalOpen(false);
      return true;
    }
    if (removeSigConfirmOpen) {
      if (!signatureBusy) setRemoveSigConfirmOpen(false);
      return true;
    }
    if (deactivateTarget) {
      if (!staffStatusBusyId) setDeactivateTarget(null);
      return true;
    }
    if (discardPrompt) {
      setDiscardPrompt(null);
      return true;
    }
    if (activeSection === 'person') {
      requestWithUnsavedCheck(() => {
        discardCurrentSectionEdits();
        setSection('staff');
      });
      return true;
    }
    if (activeSection !== null) {
      requestWithUnsavedCheck(() => {
        discardCurrentSectionEdits();
        setSection(null);
      });
      return true;
    }
    onBackToDashboard?.();
    return true;
  }, [
    activeSection,
    deactivateTarget,
    discardCurrentSectionEdits,
    discardPrompt,
    onBackToDashboard,
    recordActivity,
    removeSigConfirmOpen,
    requestWithUnsavedCheck,
    signatureBusy,
    signatureModalOpen,
    staffStatusBusyId,
  ]);

  useEffect(() => {
    if (!BackHandler || typeof BackHandler.addEventListener !== 'function') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', navigateBackStep);
    return () => {
      sub?.remove?.();
    };
  }, [navigateBackStep]);

  const handleSaveSection = useCallback(async () => {
    if (!activeSection || !activeDraft || !activeSaved || pendingSaveRef.current) return;
    if (!SECTION_SAVE_KEY_MAP[activeSection]) return;

    recordActivity();
    setSectionBanner(null);
    const fieldErrors = validateSection(activeSection, activeDraft[activeSection]);
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      setSectionBanner({
        tone: 'error',
        text: Object.values(fieldErrors)[0] || 'Please fix the highlighted fields.',
      });
      return;
    }

    setErrors({});
    pendingSaveRef.current = true;
    setSaving(true);
    const requestedStoreId = activeStoreIdRef.current;

    try {
      let result;
      if (activeSection === 'company') {
        result = await service.saveCompany(activeDraft.company, { currentUser: user });
      } else if (activeSection === 'tax') {
        result = await service.saveTax(activeDraft.tax, { currentUser: user });
      } else if (activeSection === 'billing') {
        result = await service.saveBilling(activeDraft.billing, { currentUser: user });
      } else if (activeSection === 'notifications') {
        result = await service.saveNotifications(activeDraft.notifications, { currentUser: user });
      } else if (activeSection === 'receipt') {
        result = await service.saveReceiptStyle(activeDraft.receipt, { currentUser: user });
      }

      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }

      const nextSaved = mergeStoreDtoIntoSnapshot(activeSaved, result.storeDto, user);
      setSaved(nextSaved);
      setDraft((prev) => {
        if (!prev) return cloneSettingsSnapshot(nextSaved);
        // Preserve any unrelated section drafts while updating the saved section cleanly
        return {
          ...prev,
          updatedAt: nextSaved.updatedAt,
          [activeSection]: cloneSettingsSnapshot(nextSaved)[activeSection],
        };
      });

      if (result.storePatch && syncSelectedStoreDetails) {
        syncSelectedStoreDetails(result.storePatch);
      }

      setSectionBanner({ tone: 'success', text: result.message });
    } catch (err) {
      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }
      const classified = classifySettingsError(err, 'Unable to save settings.');
      if (Object.keys(classified.fieldErrors).length > 0) {
        setErrors(classified.fieldErrors);
      }
      setSectionBanner({ tone: 'error', text: classified.message });
    } finally {
      pendingSaveRef.current = false;
      if (isMountedRef.current) {
        setSaving(false);
      }
    }
  }, [activeDraft, activeSaved, activeSection, recordActivity, service, syncSelectedStoreDetails, user]);

  // Configure AppShell sticky Save bar for the 5 settings form sections
  useEffect(() => {
    if (!onStickyBarChange) return undefined;
    const hasStickySave = Boolean(
      isAdmin &&
        !activeLoading &&
        !activeLoadError &&
        activeDraft &&
        activeSection &&
        SECTION_SAVE_KEY_MAP[activeSection]
    );
    if (hasStickySave) {
      onStickyBarChange({
        dirty: currentDirty,
        saving,
        label: SAVE_BUTTON_LABELS[activeSection] || 'Save changes',
        onSave: handleSaveSection,
        onDiscard: () => {
          recordActivity();
          discardCurrentSectionEdits();
        },
      });
    } else {
      onStickyBarChange(null);
    }
    return () => {
      onStickyBarChange(null);
    };
  }, [
    activeDraft,
    activeLoadError,
    activeLoading,
    activeSection,
    currentDirty,
    discardCurrentSectionEdits,
    handleSaveSection,
    isAdmin,
    onStickyBarChange,
    recordActivity,
    saving,
  ]);

  const handleSaveSignatureImmediate = async (dataUrl) => {
    if (signatureBusy) return { ok: false, error: 'Signature update already in progress.' };
    recordActivity();
    setSignatureNotice(null);
    setSignatureBusy(true);
    const requestedStoreId = activeStoreIdRef.current;

    try {
      const result = await service.saveSignature(dataUrl);
      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return { ok: false };
      }

      const nextSig = result.signatureDataUrl ?? null;
      // Preserve unsaved receipt style edits while synchronizing signatureDataUrl
      setSaved((prev) =>
        prev
          ? {
              ...prev,
              receipt: { ...prev.receipt, signatureDataUrl: nextSig },
            }
          : prev
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              receipt: { ...prev.receipt, signatureDataUrl: nextSig },
            }
          : prev
      );

      if (result.storePatch && syncSelectedStoreDetails) {
        syncSelectedStoreDetails(result.storePatch);
      }

      setSignatureNotice({ tone: 'success', text: result.message });
      return { ok: true };
    } catch (err) {
      const classified = classifySettingsError(
        err,
        dataUrl ? 'Failed to save signature.' : 'Failed to remove signature.'
      );
      setSignatureNotice({ tone: 'error', text: classified.message });
      return { ok: false, error: classified.message };
    } finally {
      if (isMountedRef.current) {
        setSignatureBusy(false);
        setRemoveSigConfirmOpen(false);
      }
    }
  };

  const handleOpenAddStaff = () => {
    recordActivity();
    setErrors({});
    setPersonError('');
    setSectionBanner(null);
    setStaffStatusNotice(null);
    setEditingMember(null);
    setPersonDraft(service.createBlankStaffDraft('salesman'));
    setSection('person');
  };

  const handleOpenEditStaff = (member) => {
    recordActivity();
    setErrors({});
    setPersonError('');
    setSectionBanner(null);
    setStaffStatusNotice(null);
    setEditingMember(member);
    setPersonDraft({
      name: member.name,
      email: member.email,
      password: '',
      role: member.role,
      permissions: [...(member.permissions || [])],
      active: member.active,
    });
    setSection('person');
  };

  const handleSubmitStaffMember = async () => {
    if (pendingSaveRef.current) return;
    recordActivity();
    setPersonError('');

    const isEdit = Boolean(editingMember?.id);
    const fieldErrors = validateSection('person', personDraft, { isEdit });
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      setPersonError(Object.values(fieldErrors)[0] || 'Please check the staff details.');
      return;
    }

    setErrors({});
    pendingSaveRef.current = true;
    setSaving(true);
    const requestedStoreId = activeStoreIdRef.current;

    try {
      const result = await service.saveStaffMember(personDraft, {
        existingMember: editingMember,
        currentUser: user,
      });

      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }

      const mergeList = (prevList) => {
        if (Array.isArray(result.staffList)) return result.staffList;
        const base = Array.isArray(prevList) ? prevList.slice() : [];
        const savedM = normalizeStaffMember(result.savedMember, user);
        const idx = base.findIndex((item) => item.id === savedM.id);
        if (idx >= 0) base[idx] = savedM;
        else base.push(savedM);
        return base;
      };

      setSaved((prev) => (prev ? { ...prev, staff: mergeList(prev.staff) } : prev));
      setDraft((prev) => (prev ? { ...prev, staff: mergeList(prev.staff) } : prev));
      setEditingMember(null);
      setPersonDraft(service.createBlankStaffDraft());
      setSection('staff');
      setStaffStatusNotice({
        tone: result.refreshWarning ? 'info' : 'success',
        text: result.refreshWarning
          ? `${result.message} (${result.refreshWarning})`
          : result.message,
      });
    } catch (err) {
      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }
      const classified = classifySettingsError(
        err,
        isEdit ? 'Unable to update staff account.' : 'Unable to create staff account.'
      );
      if (Object.keys(classified.fieldErrors).length > 0) {
        setErrors(classified.fieldErrors);
      }
      setPersonError(classified.message);
    } finally {
      pendingSaveRef.current = false;
      if (isMountedRef.current) {
        setSaving(false);
      }
    }
  };

  const executeToggleStaffStatus = async (member) => {
    if (!member || staffStatusBusyId) return;
    recordActivity();
    setStaffStatusNotice(null);
    setStaffStatusBusyId(member.id);
    const requestedStoreId = activeStoreIdRef.current;

    try {
      const result = await service.toggleStaffStatus(member, { currentUser: user });
      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }

      const patchStaff = (list) =>
        (list || []).map((item) =>
          item.id === result.savedMember.id ? result.savedMember : item
        );

      setSaved((prev) => (prev ? { ...prev, staff: patchStaff(prev.staff) } : prev));
      setDraft((prev) => (prev ? { ...prev, staff: patchStaff(prev.staff) } : prev));
      setStaffStatusNotice({ tone: 'success', text: result.message });
    } catch (err) {
      if (!isMountedRef.current || activeStoreIdRef.current !== requestedStoreId) {
        return;
      }
      const classified = classifySettingsError(err, 'Unable to update staff status.');
      setStaffStatusNotice({ tone: 'error', text: classified.message });
    } finally {
      if (isMountedRef.current) {
        setStaffStatusBusyId(null);
        setDeactivateTarget(null);
      }
    }
  };

  const handleRequestToggleStatus = (member) => {
    if (!member || member.isSelf) {
      setStaffStatusNotice({
        tone: 'error',
        text: 'You cannot deactivate your own account.',
      });
      return;
    }
    if (member.active) {
      setDeactivateTarget(member);
    } else {
      executeToggleStaffStatus(member);
    }
  };

  const updateDraftSection = (key, value) => {
    recordActivity();
    setErrors({});
    setSectionBanner(null);
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  if (activeLoading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator size="large" color={SETTINGS_COLORS.orangeDeep} />
        <Text style={styles.centerStateText}>Loading store settings…</Text>
      </View>
    );
  }

  if (activeLoadError) {
    return (
      <Card style={styles.errorStateCard}>
        <View style={styles.errorIconCircle}>
          <Ionicons
            name={activeLoadError.isForbidden ? 'lock-closed-outline' : 'cloud-offline-outline'}
            size={26}
            color={activeLoadError.isForbidden ? SETTINGS_COLORS.orangeDeep : SETTINGS_COLORS.danger}
          />
        </View>
        <Text style={styles.errorStateTitle}>
          {activeLoadError.isForbidden ? 'Admin Access Required' : 'Could not load Settings'}
        </Text>
        <Text style={styles.errorStateMessage}>{activeLoadError.message}</Text>
        <View style={styles.errorStateActions}>
          {!activeLoadError.isForbidden ? (
            <PrimaryButton
              title="Retry"
              icon="refresh-outline"
              onPress={() => loadSettings()}
              style={{ flex: 1 }}
            />
          ) : null}
          {onBackToDashboard ? (
            <SecondaryButton
              title="Back to Dashboard"
              onPress={onBackToDashboard}
              style={{ flex: 1 }}
            />
          ) : null}
        </View>
      </Card>
    );
  }

  if (!activeDraft) return null;

  let body = null;
  if (activeSection === null) {
    body = (
      <SettingsHome
        settings={activeSaved || activeDraft}
        storeName={selectedStore?.name}
        onBackToDashboard={onBackToDashboard}
        onOpenSection={(nextSection) => {
          recordActivity();
          setErrors({});
          setSectionBanner(null);
          setStaffStatusNotice(null);
          setSignatureNotice(null);
          setSection(nextSection);
        }}
      />
    );
  } else {
    const headerTitle =
      activeSection === 'person'
        ? editingMember
          ? 'Edit staff member'
          : 'Add staff member'
        : SECTION_TITLES[activeSection] || 'Settings';

    let sectionContent = null;
    if (activeSection === 'company') {
      sectionContent = (
        <CompanySection
          value={activeDraft.company}
          onChange={(v) => updateDraftSection('company', v)}
          errors={errors}
          disabled={saving}
        />
      );
    } else if (activeSection === 'tax') {
      sectionContent = (
        <TaxSection
          value={activeDraft.tax}
          onChange={(v) => updateDraftSection('tax', v)}
          errors={errors}
          disabled={saving}
        />
      );
    } else if (activeSection === 'billing') {
      sectionContent = (
        <BillingSection
          value={activeDraft.billing}
          onChange={(v) => updateDraftSection('billing', v)}
          errors={errors}
          disabled={saving}
        />
      );
    } else if (activeSection === 'receipt') {
      sectionContent = (
        <ReceiptSection
          value={activeDraft.receipt}
          onChange={(v) => updateDraftSection('receipt', v)}
          errors={errors}
          disabled={saving}
          signatureBusy={signatureBusy}
          signatureNotice={signatureNotice}
          onDismissSignatureNotice={() => setSignatureNotice(null)}
          onOpenSignatureModal={() => {
            recordActivity();
            setSignatureNotice(null);
            setSignatureModalOpen(true);
          }}
          onRequestRemoveSignature={() => {
            recordActivity();
            setRemoveSigConfirmOpen(true);
          }}
        />
      );
    } else if (activeSection === 'notifications') {
      sectionContent = (
        <NotificationsSection
          value={activeDraft.notifications}
          onChange={(v) => updateDraftSection('notifications', v)}
          disabled={saving}
        />
      );
    } else if (activeSection === 'staff') {
      sectionContent = (
        <StaffSection
          staff={activeDraft.staff}
          statusBusyId={staffStatusBusyId}
          statusNotice={staffStatusNotice}
          onDismissStatusNotice={() => setStaffStatusNotice(null)}
          onAddStaff={handleOpenAddStaff}
          onEditStaff={handleOpenEditStaff}
          onToggleStatus={handleRequestToggleStatus}
        />
      );
    } else if (activeSection === 'person') {
      sectionContent = (
        <PersonSection
          draft={personDraft}
          isEdit={Boolean(editingMember?.id)}
          isSelf={Boolean(editingMember?.isSelf)}
          errors={errors}
          submitError={personError}
          saving={saving}
          onChange={(next) => {
            recordActivity();
            setErrors({});
            setPersonError('');
            setPersonDraft(next);
          }}
          onSubmit={handleSubmitStaffMember}
          onCancel={() => navigateBackStep()}
        />
      );
    }

    body = (
      <View style={styles.sectionShell}>
        <View style={styles.subHeader}>
          <Pressable
            onPress={() => navigateBackStep()}
            hitSlop={8}
            style={styles.subBackBtn}
            accessibilityLabel={activeSection === 'person' ? 'Back to Staff' : 'Back to Settings'}
          >
            <Ionicons name="arrow-back" size={18} color={SETTINGS_COLORS.ink} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.subTitle} numberOfLines={1}>
              {headerTitle}
            </Text>
            <Text style={styles.subStore} numberOfLines={1}>
              {selectedStore?.name || activeDraft.company?.shopName || 'Store settings'}
            </Text>
          </View>
        </View>

        {sectionBanner?.text ? (
          <Banner
            tone={sectionBanner.tone}
            text={sectionBanner.text}
            onDismiss={() => setSectionBanner(null)}
          />
        ) : null}

        {sectionContent}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {body}

      <SignaturePadModal
        visible={signatureModalOpen}
        currentSignature={activeDraft.receipt?.signatureDataUrl}
        onPickImage={() => service.pickSignatureImage()}
        onSaveSignature={handleSaveSignatureImmediate}
        onClose={() => setSignatureModalOpen(false)}
      />

      <ConfirmDialog
        visible={removeSigConfirmOpen}
        title="Remove authorised signature?"
        message="New and reprinted invoices will no longer display the saved signature image until you add one again."
        confirmLabel="Remove"
        destructive
        busy={signatureBusy}
        onConfirm={() => handleSaveSignatureImmediate(null)}
        onCancel={() => setRemoveSigConfirmOpen(false)}
      />

      <ConfirmDialog
        visible={Boolean(deactivateTarget)}
        title={`Deactivate ${deactivateTarget?.name || 'staff member'}?`}
        message="They will immediately lose access to sign in to this store until reactivated."
        confirmLabel="Deactivate"
        destructive
        busy={Boolean(staffStatusBusyId)}
        onConfirm={() => executeToggleStaffStatus(deactivateTarget)}
        onCancel={() => setDeactivateTarget(null)}
      />

      <ConfirmDialog
        visible={Boolean(discardPrompt)}
        title="Discard unsaved changes?"
        message="You have unsaved edits in this section. Leaving now will discard those edits."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          const action = discardPrompt?.onProceed;
          setDiscardPrompt(null);
          discardCurrentSectionEdits();
          action?.();
        }}
        onCancel={() => setDiscardPrompt(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 12,
  },
  sectionShell: {
    gap: 12,
    paddingBottom: 12,
  },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  subBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SETTINGS_COLORS.card,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: SETTINGS_COLORS.ink,
    letterSpacing: -0.2,
  },
  subStore: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
    marginTop: 1,
  },
  centerState: {
    paddingVertical: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  centerStateText: {
    fontSize: 14,
    color: SETTINGS_COLORS.muted,
    fontWeight: '500',
  },
  errorStateCard: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 12,
  },
  errorIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: SETTINGS_COLORS.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorStateTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: SETTINGS_COLORS.ink,
    textAlign: 'center',
  },
  errorStateMessage: {
    fontSize: 13.5,
    color: SETTINGS_COLORS.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorStateActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
});
