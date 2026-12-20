import React, { useState } from 'react';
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
import { COLORS } from '../../utils/theme';
import {
  classifyBillingError,
  formatRupees,
  getDraftTotalAmount,
  validateCreditOverrideReason,
} from '../../utils/billingHelpers';

export default function RequestCreditOverrideModal({
  visible,
  draft,
  onSubmit,
  onClose,
}) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!draft) return null;

  const credit = draft.credit || {};
  const creditLimit = Number(credit.creditLimit || 0);
  const outstanding = Number(credit.outstanding || 0);
  const overdue = Number(credit.overdue || 0);
  const oldestOverdueDays = Number(credit.oldestOverdueDays || 0);
  const proposedBillTotal = Math.max(0, getDraftTotalAmount(draft));
  const projectedExposure = outstanding + proposedBillTotal;
  const isOverLimit = projectedExposure > creditLimit;

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError('');

    const checked = validateCreditOverrideReason(reason);
    if (!checked.valid) {
      setError(checked.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onSubmit?.({ reason: checked.reason });
      if (res?.success === false) {
        setError(
          res?.message ||
            classifyBillingError(res?.error, 'Failed to submit credit override request').message
        );
        return;
      }
      onClose?.();
    } catch (err) {
      setError(
        classifyBillingError(err, 'Failed to submit credit override request').message
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!isSubmitting) onClose?.();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Text style={styles.eyebrow}>
                CREDIT APPROVAL • {draft.draftNumber || draft.id}
              </Text>
              <Text style={styles.title}>Request Credit Override</Text>
            </View>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close credit override modal"
            >
              <Ionicons name="close" size={22} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {error ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Exposure Check Card */}
            <View style={styles.exposureCard}>
              <View style={styles.exposureHeader}>
                <Text style={styles.custName} numberOfLines={1}>
                  {draft.customer?.name || 'Customer'}
                  {draft.customer?.code ? ` (${draft.customer.code})` : ''}
                </Text>
                <Text style={styles.exposureHint}>Exposure preview</Text>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Credit limit</Text>
                  <Text style={styles.metricValue}>{formatRupees(creditLimit)}</Text>
                </View>

                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Outstanding</Text>
                  <Text
                    style={[
                      styles.metricValue,
                      outstanding > creditLimit && { color: COLORS.error },
                    ]}
                  >
                    {formatRupees(outstanding)}
                  </Text>
                </View>

                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Overdue</Text>
                  <Text
                    style={[
                      styles.metricValue,
                      overdue > 0 && { color: '#b45309' },
                    ]}
                  >
                    {formatRupees(overdue)}
                    {oldestOverdueDays > 0 ? ` (${oldestOverdueDays}d)` : ''}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.projectionBox,
                  isOverLimit ? styles.projectionDanger : styles.projectionWarn,
                ]}
              >
                <View style={styles.projRow}>
                  <Text style={styles.projLabel}>Proposed bill total</Text>
                  <Text style={styles.projVal}>{formatRupees(proposedBillTotal)}</Text>
                </View>
                <View style={styles.projRow}>
                  <Text style={styles.projTotalLabel}>Projected total exposure</Text>
                  <Text style={styles.projTotalVal}>{formatRupees(projectedExposure)}</Text>
                </View>
                {isOverLimit ? (
                  <Text style={styles.excessText}>
                    Exceeds limit by {formatRupees(projectedExposure - creditLimit)}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Reason Input */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>
                  Reason for credit override <Text style={styles.required}>*</Text>
                </Text>
                <Text style={styles.charCounter}>{reason.length}/500</Text>
              </View>
              <TextInput
                editable={!isSubmitting}
                value={reason}
                onChangeText={(txt) => {
                  setReason(txt);
                  if (error) setError('');
                }}
                multiline
                maxLength={500}
                textAlignVertical="top"
                placeholder="e.g. Regular contractor, payment committed for Monday (min 3 chars)"
                placeholderTextColor={COLORS.subtle}
                style={styles.reasonInput}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>

            <Pressable
              disabled={isSubmitting || reason.trim().length < 3}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && styles.pressed,
                (isSubmitting || reason.trim().length < 3) && styles.disabled,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Text style={styles.submitBtnText}>Submit Request</Text>
                  <Ionicons name="arrow-forward" size={15} color="#ffffff" />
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
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '90%',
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
  headerTitleWrap: {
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
    gap: 13,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 12,
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  exposureCard: {
    backgroundColor: COLORS.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
  },
  exposureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  custName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  exposureHint: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 8,
    gap: 2,
  },
  metricLabel: {
    fontSize: 10.5,
    color: COLORS.muted,
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ink,
  },
  projectionBox: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  projectionDanger: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  projectionWarn: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  projRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  projLabel: {
    fontSize: 12,
    color: COLORS.text,
  },
  projVal: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  projTotalLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  projTotalVal: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  excessText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.error,
    marginTop: 2,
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
    color: COLORS.text,
  },
  required: {
    color: COLORS.error,
  },
  charCounter: {
    fontSize: 11,
    color: COLORS.subtle,
    fontWeight: '600',
  },
  reasonInput: {
    minHeight: 82,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 148,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: COLORS.teal,
  },
  submitBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.5,
  },
});

