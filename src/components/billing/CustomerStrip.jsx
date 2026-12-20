import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { canManageCustomers } from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';
import CustomerPicker from './CustomerPicker';
import CreditHealthBar from './CreditHealthBar';
import QuickCustomerModal from './QuickCustomerModal';

export default function CustomerStrip({
  draft,
  onUpdateHeader,
  registerFlushHandler,
  onRequestCreditOverride,
  onCancelCreditOverride,
  userRole = 'admin',
  disabled = false,
}) {
  const { user, recordActivity } = useAuth();
  const canCustomerActions = canManageCustomers(user);

  const billType = draft?.billType === 'credit' ? 'credit' : 'cash';
  const isCredit = billType === 'credit';
  const customer = draft?.customer || null;
  const credit = draft?.credit || null;

  const serverWalkInName = draft?.walkIn?.name || '';
  const serverWalkInMobile = draft?.walkIn?.mobile || '';

  const [isChangingCustomer, setIsChangingCustomer] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [walkInState, setWalkInState] = useState(() => ({
    draftKey: `${draft?.id || ''}:${draft?.version || 1}`,
    checked: Boolean(serverWalkInName || serverWalkInMobile || !customer),
    name: serverWalkInName,
    mobile: serverWalkInMobile,
    dirty: false,
  }));

  const currentDraftKey = `${draft?.id || ''}:${serverWalkInName}:${serverWalkInMobile}`;
  const isSynced = walkInState.draftKey === currentDraftKey || walkInState.dirty;
  const walkInChecked = isSynced
    ? walkInState.checked
    : Boolean(serverWalkInName || serverWalkInMobile || !customer);
  const walkInName = isSynced ? walkInState.name : serverWalkInName;
  const walkInMobile = isSynced ? walkInState.mobile : serverWalkInMobile;

  const walkInLatestRef = useRef({
    dirty: walkInState.dirty,
    name: walkInName,
    mobile: walkInMobile,
  });

  useEffect(() => {
    walkInLatestRef.current = {
      dirty: walkInState.dirty,
      name: walkInName,
      mobile: walkInMobile,
    };
  }, [walkInState.dirty, walkInName, walkInMobile]);

  const flushWalkIn = useCallback(async () => {
    const latest = walkInLatestRef.current;
    if (!latest.dirty || typeof onUpdateHeader !== 'function') {
      return null;
    }
    walkInLatestRef.current.dirty = false;
    setWalkInState((prev) => ({
      ...prev,
      dirty: false,
    }));
    return onUpdateHeader({
      walkIn: {
        name: String(latest.name || '').trim(),
        mobile: String(latest.mobile || '').trim(),
      },
    });
  }, [onUpdateHeader]);

  useEffect(() => {
    if (typeof registerFlushHandler !== 'function') return undefined;
    registerFlushHandler('walkIn', flushWalkIn);
    return () => {
      registerFlushHandler('walkIn', null);
    };
  }, [flushWalkIn, registerFlushHandler]);

  const customerBlocker = (draft?.blockers || []).find(
    (b) =>
      b?.code === 'CUSTOMER_REQUIRED' ||
      (typeof b?.message === 'string' && b.message.toLowerCase().includes('customer'))
  );

  const handleSelectCustomer = async (cust) => {
    const customerId = cust?._id || cust?.id;
    if (!customerId || disabled) return;
    recordActivity?.();
    setIsChangingCustomer(false);
    await onUpdateHeader?.({ customerId });
  };

  const handleClearCustomer = async () => {
    if (disabled) return;
    recordActivity?.();
    setIsChangingCustomer(false);
    await onUpdateHeader?.({ customerId: null });
  };

  const handleToggleWalkIn = async () => {
    if (disabled) return;
    recordActivity?.();
    const nextChecked = !walkInChecked;
    setWalkInState({
      draftKey: currentDraftKey,
      checked: nextChecked,
      name: nextChecked ? walkInName : '',
      mobile: nextChecked ? walkInMobile : '',
      dirty: false,
    });
    if (!nextChecked) {
      await onUpdateHeader?.({ walkIn: { name: '', mobile: '' } });
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleGroup}>
          <Ionicons name="person-outline" size={16} color={COLORS.muted} />
          <Text style={styles.title}>Customer details</Text>
          {isCredit ? (
            <View style={styles.requiredChip}>
              <Text style={styles.requiredChipText}>Required for credit</Text>
            </View>
          ) : null}
        </View>

        {canCustomerActions && !disabled ? (
          <Pressable
            onPress={() => {
              recordActivity?.();
              setIsModalOpen(true);
            }}
            style={({ pressed }) => [styles.addCustomerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={15} color={COLORS.teal} />
            <Text style={styles.addCustomerText}>Add customer</Text>
          </Pressable>
        ) : null}
      </View>

      {customer ? (
        <View style={styles.selectedSection}>
          <View style={styles.selectedCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {customer.name ? customer.name.charAt(0).toUpperCase() : 'C'}
              </Text>
            </View>

            <View style={styles.selectedMeta}>
              <View style={styles.selectedNameRow}>
                <Text style={styles.selectedName} numberOfLines={1}>
                  {customer.name}
                </Text>
                {customer.code ? (
                  <View style={styles.codeBadge}>
                    <Text style={styles.codeBadgeText}>{customer.code}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.selectedPhone}>
                {customer.mobile || 'No mobile number'}
              </Text>
            </View>

            {!disabled ? (
              <View style={styles.selectedActions}>
                {canCustomerActions ? (
                  <Pressable
                    onPress={() => {
                      recordActivity?.();
                      setIsChangingCustomer((prev) => !prev);
                    }}
                    style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.changeBtnText}>
                      {isChangingCustomer ? 'Cancel' : 'Change'}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleClearCustomer}
                  accessibilityLabel="Clear customer"
                  hitSlop={6}
                  style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="close" size={16} color={COLORS.muted} />
                </Pressable>
              </View>
            ) : null}
          </View>

          {isChangingCustomer && !disabled ? (
            <CustomerPicker
              onSelect={handleSelectCustomer}
              canSearchCustomers={canCustomerActions}
              placeholder="Search replacement customer..."
            />
          ) : null}

          {credit ? (
            <CreditHealthBar
              credit={credit}
              billType={billType}
              draft={draft}
              onRequestCreditOverride={onRequestCreditOverride}
              onCancelCreditOverride={onCancelCreditOverride}
              disabled={disabled}
            />
          ) : null}
        </View>
      ) : (
        <View style={styles.emptySection}>
          {isCredit && customerBlocker ? (
            <View style={styles.blockerBanner}>
              <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
              <Text style={styles.blockerBannerText}>
                {customerBlocker.message || 'Customer is required for credit billing.'}
              </Text>
            </View>
          ) : null}

          <CustomerPicker
            onSelect={handleSelectCustomer}
            disabled={disabled}
            canSearchCustomers={canCustomerActions}
          />

          {!isCredit ? (
            <View style={styles.walkInBox}>
              <Pressable
                disabled={disabled}
                onPress={handleToggleWalkIn}
                style={styles.walkInToggleRow}
              >
                <Ionicons
                  name={walkInChecked ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={walkInChecked ? COLORS.teal : COLORS.muted}
                />
                <Text style={styles.walkInToggleText}>
                  Walk-in customer (optional details)
                </Text>
              </Pressable>

              {walkInChecked ? (
                <View style={styles.walkInInputs}>
                  <TextInput
                    editable={!disabled}
                    value={walkInName}
                    onChangeText={(text) =>
                      setWalkInState({
                        draftKey: currentDraftKey,
                        checked: true,
                        name: text,
                        mobile: walkInMobile,
                        dirty: true,
                      })
                    }
                    onBlur={flushWalkIn}
                    placeholder="Walk-in name (optional)"
                    placeholderTextColor={COLORS.subtle}
                    maxLength={100}
                    style={styles.walkInInput}
                  />
                  <TextInput
                    editable={!disabled}
                    value={walkInMobile}
                    onChangeText={(text) =>
                      setWalkInState({
                        draftKey: currentDraftKey,
                        checked: true,
                        name: walkInName,
                        mobile: text,
                        dirty: true,
                      })
                    }
                    onBlur={flushWalkIn}
                    placeholder="Walk-in mobile (optional)"
                    placeholderTextColor={COLORS.subtle}
                    keyboardType="phone-pad"
                    maxLength={13}
                    style={styles.walkInInput}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      )}

      <QuickCustomerModal
        visible={isModalOpen}
        userRole={userRole}
        onClose={() => setIsModalOpen(false)}
        onSaved={(created) => {
          setIsModalOpen(false);
          if (created?._id || created?.id) {
            handleSelectCustomer(created);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  requiredChip: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  requiredChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  addCustomerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.tealSoft,
  },
  addCustomerText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.teal,
  },
  selectedSection: {
    gap: 10,
  },
  selectedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.teal,
  },
  selectedMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  selectedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  selectedName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
    flexShrink: 1,
  },
  codeBadge: {
    backgroundColor: '#e2e8f0',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  codeBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  selectedPhone: {
    fontSize: 12,
    color: COLORS.muted,
  },
  selectedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  changeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.primarySoft,
  },
  changeBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySection: {
    gap: 10,
  },
  blockerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 9,
  },
  blockerBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.error,
  },
  walkInBox: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 10,
    gap: 8,
  },
  walkInToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walkInToggleText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  walkInInputs: {
    gap: 8,
  },
  walkInInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.ink,
  },
  pressed: {
    opacity: 0.78,
  },
});

