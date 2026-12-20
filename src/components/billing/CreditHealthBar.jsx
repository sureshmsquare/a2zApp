import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../utils/theme';
import { formatRupees } from '../../utils/billingHelpers';

export function CreditStatusChip({ status }) {
  const norm = String(status || '').toLowerCase();

  let bg = '#f1f5f9';
  let border = COLORS.borderStrong;
  let textColor = COLORS.text;
  let iconName = 'alert-circle-outline';
  let label = 'No credit';

  if (norm === 'within_limit') {
    bg = COLORS.successBg;
    border = COLORS.successBorder;
    textColor = COLORS.success;
    iconName = 'shield-checkmark-outline';
    label = 'Within limit';
  } else if (norm === 'over_limit') {
    bg = COLORS.errorBg;
    border = COLORS.errorBorder;
    textColor = COLORS.error;
    iconName = 'warning-outline';
    label = 'Over limit';
  } else if (norm === 'overdue') {
    bg = '#fffbeb';
    border = '#fde68a';
    textColor = '#b45309';
    iconName = 'time-outline';
    label = 'Overdue';
  } else if (norm === 'restricted') {
    bg = COLORS.errorBg;
    border = COLORS.errorBorder;
    textColor = COLORS.error;
    iconName = 'ban-outline';
    label = 'Credit restricted';
  }

  return (
    <View style={[styles.chip, { backgroundColor: bg, borderColor: border }]}>
      <Ionicons name={iconName} size={12} color={textColor} />
      <Text style={[styles.chipText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

export default function CreditHealthBar({
  credit,
  billType = 'cash',
  draft = null,
  onRequestCreditOverride,
  onCancelCreditOverride,
  disabled = false,
}) {
  if (!credit) return null;

  const isCreditBill = billType === 'credit';
  const impact = credit.impact;
  const overrideStatus = draft?.creditOverrideStatus || 'none';
  const isPending = overrideStatus === 'pending';
  const isApproved = overrideStatus === 'approved';
  const isRejected = overrideStatus === 'rejected';

  const isHardBlocked =
    credit.isActive === false ||
    credit.creditAllowed === false ||
    Boolean(credit.creditRestricted) ||
    credit.status === 'restricted' ||
    credit.status === 'no_credit';

  const needsOverride =
    isCreditBill &&
    !isApproved &&
    (impact?.overLimit || credit.creditLimit === 0 || (credit.overdue || 0) > 0);

  return (
    <View style={styles.container}>
      {/* Status & Credit Terms */}
      <View style={styles.topRow}>
        <View style={styles.statusGroup}>
          <Text style={styles.profileLabel}>Credit profile</Text>
          <CreditStatusChip status={credit.status} />
        </View>
        <Text style={styles.termsText}>
          Terms: <Text style={styles.termsBold}>{credit.terms || '—'}</Text>
        </Text>
      </View>

      {/* Metrics 2x2 Grid */}
      <View style={styles.metricsGrid}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Credit limit</Text>
          <Text style={styles.metricValue}>{formatRupees(credit.creditLimit)}</Text>
        </View>

        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Outstanding</Text>
          <Text
            style={[
              styles.metricValue,
              (credit.outstanding || 0) > (credit.creditLimit || 0) && styles.metricDanger,
            ]}
          >
            {formatRupees(credit.outstanding)}
          </Text>
        </View>

        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Available credit</Text>
          <Text
            style={[
              styles.metricValue,
              (credit.availableCredit || 0) <= 0 ? styles.metricDanger : styles.metricSuccess,
            ]}
          >
            {formatRupees(credit.availableCredit)}
          </Text>
        </View>

        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Overdue</Text>
          <Text
            style={[
              styles.metricValue,
              (credit.overdue || 0) > 0 && styles.metricWarn,
            ]}
          >
            {formatRupees(credit.overdue)}
            {credit.oldestOverdueDays ? ` (${credit.oldestOverdueDays}d)` : ''}
          </Text>
        </View>
      </View>

      {/* Projected Credit Impact */}
      {isCreditBill && impact ? (
        <View
          style={[
            styles.impactBanner,
            impact.overLimit ? styles.impactBannerDanger : styles.impactBannerSafe,
          ]}
        >
          <View style={styles.impactTextWrap}>
            <Text
              style={[
                styles.impactText,
                impact.overLimit ? styles.impactTextDanger : styles.impactTextSafe,
              ]}
            >
              After bill: Outstanding {formatRupees(impact.newOutstanding)} • Available{' '}
              {formatRupees(impact.availableCreditAfter)}
            </Text>
          </View>
          {impact.overLimit ? (
            <View style={styles.overLimitTag}>
              <Text style={styles.overLimitTagText}>Exceeds limit</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Credit Restriction / Override Controls */}
      {isCreditBill && isPending ? (
        <View style={styles.noticeAmber}>
          <Ionicons name="time-outline" size={14} color="#b45309" />
          <Text style={styles.noticeAmberText}>
            Credit override pending admin approval
          </Text>
          {!disabled && typeof onCancelCreditOverride === 'function' ? (
            <Pressable
              onPress={onCancelCreditOverride}
              style={styles.inlineActionBtnAmber}
            >
              <Text style={styles.inlineActionTextAmber}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isCreditBill && isApproved ? (
        <View style={styles.noticeSuccess}>
          <Ionicons name="checkmark-circle-outline" size={14} color={COLORS.success} />
          <Text style={styles.noticeSuccessText}>
            Credit override approved
            {draft?.creditOverrideApprovedBy?.name
              ? ` by ${draft.creditOverrideApprovedBy.name}`
              : ''}
          </Text>
        </View>
      ) : null}

      {isCreditBill && isRejected ? (
        <View style={styles.noticeDanger}>
          <Ionicons name="alert-circle-outline" size={14} color={COLORS.error} />
          <Text style={styles.noticeDangerText}>
            Credit override rejected: {draft?.creditOverrideReason || 'Declined'}
          </Text>
          {!disabled && !isHardBlocked && typeof onRequestCreditOverride === 'function' ? (
            <Pressable
              onPress={onRequestCreditOverride}
              style={styles.inlineActionBtnDanger}
            >
              <Text style={styles.inlineActionTextDanger}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isCreditBill && !isPending && !isApproved && needsOverride ? (
        <View style={isHardBlocked ? styles.noticeDanger : styles.noticeAmber}>
          <Ionicons
            name={isHardBlocked ? 'ban-outline' : 'shield-outline'}
            size={14}
            color={isHardBlocked ? COLORS.error : '#b45309'}
          />
          <Text style={isHardBlocked ? styles.noticeDangerText : styles.noticeAmberText}>
            {isHardBlocked
              ? 'Customer credit is restricted or inactive for credit billing.'
              : 'Credit override authorization required before credit posting.'}
          </Text>
          {!disabled &&
          !isHardBlocked &&
          !isRejected &&
          typeof onRequestCreditOverride === 'function' ? (
            <Pressable
              onPress={onRequestCreditOverride}
              style={styles.requestOverrideBtn}
            >
              <Text style={styles.requestOverrideText}>Request</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  profileLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  termsText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  termsBold: {
    color: COLORS.text,
    fontWeight: '700',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  metricCell: {
    width: '47%',
    gap: 2,
  },
  metricLabel: {
    fontSize: 11,
    color: COLORS.muted,
    fontWeight: '500',
  },
  metricValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  metricDanger: {
    color: COLORS.error,
  },
  metricWarn: {
    color: '#b45309',
  },
  metricSuccess: {
    color: COLORS.success,
  },
  impactBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  impactBannerSafe: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
  },
  impactBannerDanger: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  impactTextWrap: {
    flex: 1,
    minWidth: 160,
  },
  impactText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  impactTextSafe: {
    color: COLORS.success,
  },
  impactTextDanger: {
    color: COLORS.error,
  },
  overLimitTag: {
    backgroundColor: '#fee2e2',
    borderWidth: 1,
    borderColor: '#fca5a5',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  overLimitTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  noticeAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeAmberText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#92400e',
  },
  noticeSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeSuccessText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.success,
  },
  noticeDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeDangerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  inlineActionBtnAmber: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  inlineActionTextAmber: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400e',
  },
  inlineActionBtnDanger: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f87171',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  inlineActionTextDanger: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  requestOverrideBtn: {
    backgroundColor: '#d97706',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  requestOverrideText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
});

