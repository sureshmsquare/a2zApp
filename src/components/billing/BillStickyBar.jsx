import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../utils/theme';
import {
  formatRupees,
  getDraftTotalAmount,
} from '../../utils/billingHelpers';

export default function BillStickyBar({
  draft,
  savingStatus = 'saved',
  hasPendingApproval = false,
  onScrollToSummary,
  onSaveDraft,
  onContinueToPayment,
  onOpenReceipt,
}) {
  if (!draft) return null;

  const matchedCount = draft.summary?.matchedCount || 0;
  const totalAmount = getDraftTotalAmount(draft);
  const blockersCount = Array.isArray(draft.blockers) ? draft.blockers.length : 0;
  const approvalsCount = Array.isArray(draft.requiredApprovals)
    ? draft.requiredApprovals.length
    : 0;
  const isOpen = draft.status === 'open';
  const isPosted = draft.status === 'posted';
  const ready =
    Boolean(draft.readyToSubmit) &&
    !hasPendingApproval &&
    blockersCount === 0 &&
    approvalsCount === 0;
  const canContinue = isOpen && ready && typeof onContinueToPayment === 'function';

  return (
    <View style={styles.bar}>
      <Pressable
        onPress={onScrollToSummary}
        accessibilityLabel="Scroll to bill summary"
        style={({ pressed }) => [styles.summaryLeft, pressed && styles.pressed]}
      >
        <View style={styles.labelRow}>
          <Text style={styles.countCaption} numberOfLines={1}>
            Total ({matchedCount} {matchedCount === 1 ? 'item' : 'items'})
          </Text>
          <View style={[styles.readyDot, ready ? styles.readyDotOk : styles.readyDotPending]} />
        </View>
        <Text
          style={styles.totalAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {formatRupees(totalAmount)}
        </Text>
      </Pressable>

      {isOpen ? (
        <View style={styles.actionsRow}>
          <Pressable
            disabled={savingStatus === 'saving'}
            onPress={onSaveDraft}
            accessibilityLabel="Save draft"
            style={({ pressed }) => [
              styles.saveBtn,
              pressed && styles.pressed,
              savingStatus === 'saving' && styles.disabled,
            ]}
          >
            {savingStatus === 'saving' ? (
              <ActivityIndicator size="small" color={COLORS.primaryDark} />
            ) : (
              <Ionicons name="bookmark-outline" size={16} color={COLORS.primaryDark} />
            )}
            <Text style={styles.saveBtnText}>
              {savingStatus === 'saving' ? 'Saving' : 'Save'}
            </Text>
          </Pressable>

          <Pressable
            disabled={!canContinue || savingStatus === 'saving'}
            onPress={onContinueToPayment}
            accessibilityLabel="Continue to payment"
            style={({ pressed }) => [
              styles.payBtn,
              pressed && canContinue && styles.pressed,
              (!canContinue || savingStatus === 'saving') && styles.payDisabled,
            ]}
          >
            <Text style={styles.payBtnText} numberOfLines={1}>
              Continue
            </Text>
            <Ionicons name="arrow-forward" size={15} color="#ffffff" />
          </Pressable>
        </View>
      ) : isPosted && typeof onOpenReceipt === 'function' ? (
        <Pressable
          onPress={onOpenReceipt}
          accessibilityLabel="View or print receipt"
          style={({ pressed }) => [styles.payBtn, pressed && styles.pressed]}
        >
          <Ionicons name="print-outline" size={16} color="#ffffff" />
          <Text style={styles.payBtnText}>Receipt</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  summaryLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countCaption: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.muted,
    flexShrink: 1,
  },
  readyDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  readyDotOk: {
    backgroundColor: COLORS.success,
  },
  readyDotPending: {
    backgroundColor: COLORS.primary,
  },
  totalAmount: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
  },
  payBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.55,
  },
  payDisabled: {
    backgroundColor: '#cbd5e1',
  },
});

