import React, { useState } from 'react';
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
  formatQuantity,
  formatRupees,
  getDraftTotalAmount,
} from '../../utils/billingHelpers';

function formatDecisionTime(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

export default function BillSummaryCard({
  draft,
  userRole = 'salesman',
  savingStatus = 'saved',
  isRefreshingPrices = false,
  onRefreshPrices,
  onSaveDraft,
  onRequestDiscount,
  onCancelDiscount,
  onRequestCreditOverride,
  onCancelCreditOverride,
  onContinueToPayment,
}) {
  const [taxExpanded, setTaxExpanded] = useState(false);

  if (!draft) return null;

  const isAdmin = userRole === 'admin';
  const totals = draft.totals || {};
  const summary = draft.summary || { matchedCount: 0, unitCount: 0 };
  const totalAmount = getDraftTotalAmount(draft);
  const credit = draft.credit;
  const isCredit = draft.billType === 'credit';
  const impact = credit?.impact;

  const blockers = Array.isArray(draft.blockers) ? draft.blockers : [];
  const warnings = Array.isArray(draft.warnings) ? draft.warnings : [];
  const approvals = Array.isArray(draft.requiredApprovals) ? draft.requiredApprovals : [];
  const readyToSubmit = Boolean(draft.readyToSubmit);

  const discountStatus = draft.discountStatus || 'none';
  const isPendingDiscount = discountStatus === 'pending';
  const isApprovedDiscount = discountStatus === 'approved';
  const isRejectedDiscount = discountStatus === 'rejected';

  const creditOverrideStatus = draft.creditOverrideStatus || 'none';
  const isPendingCreditOverride = creditOverrideStatus === 'pending';
  const isApprovedCreditOverride = creditOverrideStatus === 'approved';
  const isRejectedCreditOverride = creditOverrideStatus === 'rejected';

  const hasPriceChange =
    warnings.some(
      (w) =>
        w?.code === 'PRICE_CHANGED' ||
        (typeof w?.message === 'string' && w.message.toLowerCase().includes('price changed'))
    ) || (Array.isArray(draft.lines) && draft.lines.some((l) => l.priceChanged));

  const approvedAmount =
    draft.discountApprovedAmount ?? (totals.discount || 0);
  const approvedPercent = draft.discountApprovedPercent;
  const originalTotalBeforeDiscount =
    Number(totalAmount || 0) + Number(approvedAmount || 0);
  const approverName = draft.discountApprovedBy?.name || 'Admin';
  const approvedTime = formatDecisionTime(draft.discountApprovedAt);

  const taxBreakup = Array.isArray(totals.taxBreakup) ? totals.taxBreakup : [];
  const hasLines = Array.isArray(draft.lines) && draft.lines.length > 0;
  const isOpen = draft.status === 'open';
  const hasPendingApproval = isPendingDiscount || isPendingCreditOverride;
  const isHardCreditBlocked =
    credit?.isActive === false ||
    credit?.creditAllowed === false ||
    Boolean(credit?.creditRestricted) ||
    credit?.status === 'restricted' ||
    credit?.status === 'no_credit';
  const needsCreditOverride =
    isCredit &&
    !isApprovedCreditOverride &&
    !isHardCreditBlocked &&
    approvals.some((a) => a?.kind === 'credit_override' || a?.kind === 'overdue_override');
  const canRequestCreditOverride =
    isOpen &&
    needsCreditOverride &&
    ['none', 'rejected', '', undefined, null].includes(creditOverrideStatus) &&
    typeof onRequestCreditOverride === 'function';
  const canRequestDiscount =
    isOpen &&
    ['none', 'rejected', '', undefined, null].includes(discountStatus) &&
    typeof onRequestDiscount === 'function';
  const canContinueToPayment =
    isOpen &&
    readyToSubmit &&
    !hasPendingApproval &&
    blockers.length === 0 &&
    approvals.length === 0 &&
    typeof onContinueToPayment === 'function';

  return (
    <View style={styles.card}>
      {/* Header Status & Counts */}
      <View style={styles.topRow}>
        <View style={styles.statusChip}>
          <Text style={styles.statusChipText}>
            {draft.status === 'posted'
              ? 'Posted'
              : draft.status === 'discarded'
                ? 'Discarded'
                : 'Draft'}
          </Text>
        </View>
        <Text style={styles.countText}>
          {summary.matchedCount || 0} items ({formatQuantity(summary.unitCount || 0)} units)
        </Text>
      </View>

      {/* Discount & Credit Override Status Chips */}
      {isPendingDiscount ? (
        <View style={styles.amberBanner}>
          <Ionicons name="time-outline" size={15} color="#b45309" />
          <Text style={styles.amberBannerText}>Discount pending admin approval</Text>
          {isOpen && typeof onCancelDiscount === 'function' ? (
            <Pressable
              onPress={onCancelDiscount}
              style={styles.bannerActionAmber}
            >
              <Text style={styles.bannerActionAmberText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isApprovedDiscount ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle-outline" size={15} color={COLORS.success} />
          <View style={styles.bannerBody}>
            <Text style={styles.successBannerTitle}>
              Discount approved: {formatRupees(approvedAmount)}
              {approvedPercent !== undefined && approvedPercent !== null
                ? ` (${approvedPercent}%)`
                : ''}
            </Text>
            <Text style={styles.successBannerSub}>
              by {approverName}
              {approvedTime ? ` at ${approvedTime}` : ''}
            </Text>
          </View>
        </View>
      ) : null}

      {isRejectedDiscount ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
          <Text style={styles.errorBannerText}>
            Discount rejected: {draft.discountReason || 'Declined'}
          </Text>
          {isOpen && typeof onRequestDiscount === 'function' ? (
            <Pressable
              onPress={onRequestDiscount}
              style={styles.bannerActionError}
            >
              <Text style={styles.bannerActionErrorText}>Request again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isPendingCreditOverride ? (
        <View style={styles.amberBanner}>
          <Ionicons name="time-outline" size={15} color="#b45309" />
          <Text style={styles.amberBannerText}>
            Credit override pending admin approval
          </Text>
          {isOpen && typeof onCancelCreditOverride === 'function' ? (
            <Pressable
              onPress={onCancelCreditOverride}
              style={styles.bannerActionAmber}
            >
              <Text style={styles.bannerActionAmberText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {isApprovedCreditOverride ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle-outline" size={15} color={COLORS.success} />
          <Text style={styles.successBannerTitle}>
            Credit override approved
            {draft.creditOverrideApprovedBy?.name
              ? ` by ${draft.creditOverrideApprovedBy.name}`
              : ''}
          </Text>
        </View>
      ) : null}

      {isRejectedCreditOverride ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
          <Text style={styles.errorBannerText}>
            Credit override rejected: {draft.creditOverrideReason || 'Declined'}
          </Text>
          {isOpen && !isHardCreditBlocked && typeof onRequestCreditOverride === 'function' ? (
            <Pressable
              onPress={onRequestCreditOverride}
              style={styles.bannerActionError}
            >
              <Text style={styles.bannerActionErrorText}>Request again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Grand Total (Server-calculated) */}
      <View style={styles.totalBlock}>
        <Text style={styles.totalCaption}>BILL TOTAL</Text>
        {isApprovedDiscount && Number(approvedAmount) > 0 ? (
          <Text style={styles.struckTotal}>
            {formatRupees(originalTotalBeforeDiscount)}
          </Text>
        ) : null}
        <Text style={styles.grandTotal}>{formatRupees(totalAmount)}</Text>
      </View>

      {/* Admin-Only Financial Breakdown */}
      {isAdmin ? (
        <View style={styles.adminBreakdown}>
          {totals.subtotal !== undefined ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Subtotal</Text>
              <Text style={styles.breakdownValue}>{formatRupees(totals.subtotal)}</Text>
            </View>
          ) : null}

          {totals.discount ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Approved discount</Text>
              <Text style={[styles.breakdownValue, { color: COLORS.success }]}>
                -{formatRupees(totals.discount)}
              </Text>
            </View>
          ) : null}

          {totals.roundOff !== undefined ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Round off</Text>
              <Text style={styles.breakdownValue}>{formatRupees(totals.roundOff)}</Text>
            </View>
          ) : null}

          {taxBreakup.length > 0 ? (
            <View style={styles.taxSection}>
              <Pressable
                onPress={() => setTaxExpanded((prev) => !prev)}
                style={styles.taxHeaderRow}
              >
                <Text style={styles.taxHeaderText}>Tax breakup</Text>
                <Ionicons
                  name={taxExpanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={COLORS.muted}
                />
              </Pressable>

              {taxExpanded ? (
                <View style={styles.taxTable}>
                  {taxBreakup.map((tb, idx) => (
                    <View key={`${tb.ratePercent}-${idx}`} style={styles.taxRow}>
                      <Text style={styles.taxRateText}>GST @ {tb.ratePercent}%</Text>
                      <Text style={styles.taxAmountText}>
                        Taxable {formatRupees(tb.taxable)} | Tax {formatRupees(tb.tax)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Credit Impact */}
      {isCredit && impact ? (
        <View
          style={[
            styles.creditImpactCard,
            impact.overLimit && styles.creditImpactDanger,
          ]}
        >
          <Text style={styles.creditImpactTitle}>CREDIT IMPACT</Text>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>New outstanding</Text>
            <Text
              style={[
                styles.breakdownValue,
                impact.overLimit && { color: COLORS.error },
              ]}
            >
              {formatRupees(impact.newOutstanding)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Available after bill</Text>
            <Text
              style={[
                styles.breakdownValue,
                impact.overLimit && { color: COLORS.error },
              ]}
            >
              {formatRupees(impact.availableCreditAfter)}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Server Needs Attention */}
      {blockers.length > 0 || warnings.length > 0 || approvals.length > 0 ? (
        <View style={styles.attentionSection}>
          <Text style={styles.attentionTitle}>Needs attention</Text>

          {blockers.map((b, idx) => (
            <View key={`b-${idx}`} style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
              <Text style={styles.errorBannerText}>
                {typeof b === 'string' ? b : b?.message || 'Blocker'}
              </Text>
            </View>
          ))}

          {warnings.map((w, idx) => (
            <View key={`w-${idx}`} style={styles.amberBanner}>
              <Ionicons name="warning-outline" size={15} color="#b45309" />
              <Text style={styles.amberBannerText}>
                {typeof w === 'string' ? w : w?.message || 'Warning'}
              </Text>
            </View>
          ))}

          {approvals.map((a, idx) => (
            <View key={`a-${idx}`} style={styles.infoBanner}>
              <Ionicons name="information-circle-outline" size={15} color="#1d4ed8" />
              <Text style={styles.infoBannerText}>
                {typeof a === 'string' ? a : a?.message || 'Approval required'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Refresh Prices Action */}
      {isOpen && hasLines && typeof onRefreshPrices === 'function' ? (
        <Pressable
          disabled={isRefreshingPrices || savingStatus === 'saving'}
          onPress={onRefreshPrices}
          style={({ pressed }) => [
            hasPriceChange ? styles.refreshWarnBtn : styles.refreshNeutralBtn,
            pressed && styles.pressed,
            (isRefreshingPrices || savingStatus === 'saving') && styles.disabled,
          ]}
        >
          {isRefreshingPrices ? (
            <ActivityIndicator
              size="small"
              color={hasPriceChange ? '#92400e' : COLORS.text}
            />
          ) : (
            <Ionicons
              name="refresh-outline"
              size={15}
              color={hasPriceChange ? '#92400e' : COLORS.text}
            />
          )}
          <Text
            style={hasPriceChange ? styles.refreshWarnText : styles.refreshNeutralText}
          >
            {hasPriceChange ? 'Price changed — Refresh prices' : 'Refresh catalog prices'}
          </Text>
        </Pressable>
      ) : null}

      {/* Ready To Submit Readiness Status */}
      {readyToSubmit && !isPendingDiscount && !isPendingCreditOverride ? (
        <View style={styles.readyChipRow}>
          <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
          <Text style={styles.readyChipText}>Ready for settlement</Text>
        </View>
      ) : null}

      {/* Approvals, Save Draft & Continue to Payment Actions */}
      {isOpen ? (
        <View style={styles.actionsStack}>
          {canRequestCreditOverride ? (
            <Pressable
              disabled={savingStatus === 'saving'}
              onPress={onRequestCreditOverride}
              style={({ pressed }) => [
                styles.overrideBtn,
                pressed && styles.pressed,
                savingStatus === 'saving' && styles.disabled,
              ]}
            >
              <Ionicons name="shield-outline" size={15} color="#b45309" />
              <Text style={styles.overrideBtnText}>Request credit override</Text>
            </Pressable>
          ) : null}

          {canRequestDiscount ? (
            <Pressable
              disabled={!readyToSubmit || savingStatus === 'saving'}
              onPress={onRequestDiscount}
              style={({ pressed }) => [
                styles.discountBtn,
                pressed && styles.pressed,
                (!readyToSubmit || savingStatus === 'saving') && styles.disabled,
              ]}
            >
              <Ionicons name="pricetag-outline" size={15} color={COLORS.teal} />
              <Text style={styles.discountBtnText}>Request admin discount</Text>
            </Pressable>
          ) : null}

          <Pressable
            disabled={savingStatus === 'saving'}
            onPress={onSaveDraft}
            style={({ pressed }) => [
              styles.saveDraftBtn,
              pressed && styles.pressed,
              savingStatus === 'saving' && styles.disabled,
            ]}
          >
            {savingStatus === 'saving' ? (
              <ActivityIndicator size="small" color={COLORS.primaryDark} />
            ) : (
              <Ionicons name="bookmark-outline" size={16} color={COLORS.primaryDark} />
            )}
            <Text style={styles.saveDraftText}>
              {savingStatus === 'saving' ? 'Saving draft...' : 'Save draft'}
            </Text>
          </Pressable>

          <Pressable
            disabled={!canContinueToPayment || savingStatus === 'saving'}
            onPress={onContinueToPayment}
            style={({ pressed }) => [
              styles.continueBtn,
              pressed && styles.pressed,
              (!canContinueToPayment || savingStatus === 'saving') && styles.disabled,
            ]}
          >
            {!canContinueToPayment ? (
              <Ionicons name="lock-closed-outline" size={15} color="#ffffff" />
            ) : null}
            <Text style={styles.continueBtnText}>Continue to payment</Text>
            <Ionicons name="arrow-forward" size={16} color="#ffffff" />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusChip: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  amberBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  amberBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  bannerBody: {
    flex: 1,
    gap: 2,
  },
  successBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.success,
  },
  successBannerSub: {
    fontSize: 11,
    color: COLORS.success,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.error,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#1d4ed8',
  },
  totalBlock: {
    gap: 2,
  },
  totalCaption: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: COLORS.subtle,
  },
  struckTotal: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.subtle,
    textDecorationLine: 'line-through',
  },
  grandTotal: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.5,
  },
  adminBreakdown: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 6,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakdownLabel: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  breakdownValue: {
    fontSize: 12.5,
    color: COLORS.ink,
    fontWeight: '700',
  },
  taxSection: {
    gap: 6,
    marginTop: 2,
  },
  taxHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  taxHeaderText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  taxTable: {
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 9,
    gap: 5,
  },
  taxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  taxRateText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  taxAmountText: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  creditImpactCard: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 5,
  },
  creditImpactDanger: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  creditImpactTitle: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: COLORS.muted,
  },
  attentionSection: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 7,
  },
  attentionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  refreshWarnBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 11,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  refreshWarnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400e',
  },
  refreshNeutralBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 11,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  refreshNeutralText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  readyChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  readyChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.success,
  },
  saveDraftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  saveDraftText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  bannerActionAmber: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  bannerActionAmberText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400e',
  },
  bannerActionError: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f87171',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  bannerActionErrorText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  actionsStack: {
    gap: 8,
  },
  overrideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  overrideBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400e',
  },
  discountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.tealSoft,
    borderWidth: 1,
    borderColor: '#99f6e4',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  discountBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.teal,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  continueBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});

