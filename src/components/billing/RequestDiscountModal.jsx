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
  sanitizeDecimalInput,
  validateDiscountRequestInput,
} from '../../utils/billingHelpers';

export default function RequestDiscountModal({
  visible,
  draft,
  onSubmit,
  onClose,
}) {
  const [discountType, setDiscountType] = useState('amount'); // 'amount' | 'percent'
  const [discountValue, setDiscountValue] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!draft) return null;

  const totalAmount = Math.max(0, getDraftTotalAmount(draft));
  const numVal = Number(discountValue) || 0;
  const calculatedDiscount =
    discountType === 'percent'
      ? Math.round((totalAmount * Math.min(100, Math.max(0, numVal))) / 100)
      : Math.min(totalAmount, Math.max(0, numVal));
  const previewNewTotal = Math.max(0, totalAmount - calculatedDiscount);

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setError('');

    const checked = validateDiscountRequestInput({
      discountType,
      discountValue,
      reason,
      totalAmount,
    });
    if (!checked.valid) {
      setError(checked.error);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onSubmit?.(checked.payload);
      if (res?.success === false) {
        setError(
          res?.message ||
            classifyBillingError(res?.error, 'Failed to submit discount request').message
        );
        return;
      }
      onClose?.();
    } catch (err) {
      setError(classifyBillingError(err, 'Failed to submit discount request').message);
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
                DISCOUNT APPROVAL • {draft.draftNumber || draft.id}
              </Text>
              <Text style={styles.title}>Request Admin Discount</Text>
            </View>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close discount modal"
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

            {/* Type Selector */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Discount type</Text>
              <View style={styles.segmentTrack}>
                <Pressable
                  disabled={isSubmitting}
                  onPress={() => {
                    setDiscountType('amount');
                    setError('');
                  }}
                  style={[
                    styles.segmentBtn,
                    discountType === 'amount' && styles.segmentBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      discountType === 'amount' && styles.segmentTextActive,
                    ]}
                  >
                    Amount (₹)
                  </Text>
                </Pressable>

                <Pressable
                  disabled={isSubmitting}
                  onPress={() => {
                    setDiscountType('percent');
                    setError('');
                  }}
                  style={[
                    styles.segmentBtn,
                    discountType === 'percent' && styles.segmentBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      discountType === 'percent' && styles.segmentTextActive,
                    ]}
                  >
                    Percentage (%)
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Value Input */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                {discountType === 'amount'
                  ? 'Discount amount (₹)'
                  : 'Discount percentage (0.01–100%)'}
              </Text>
              <View style={styles.valueRow}>
                <TextInput
                  editable={!isSubmitting}
                  value={discountValue}
                  onChangeText={(txt) => {
                    setDiscountValue(sanitizeDecimalInput(txt));
                    if (error) setError('');
                  }}
                  placeholder={discountType === 'amount' ? 'e.g. 50' : 'e.g. 5'}
                  placeholderTextColor={COLORS.subtle}
                  keyboardType="decimal-pad"
                  style={styles.valueInput}
                />
                <Text style={styles.unitTag}>
                  {discountType === 'amount' ? 'INR' : '%'}
                </Text>
              </View>
              <Text style={styles.helperText}>
                Eligible bill total: {formatRupees(totalAmount)}
              </Text>
            </View>

            {/* Reason Input */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>
                  Reason for discount <Text style={styles.required}>*</Text>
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
                placeholder="e.g. Loyal contractor bulk purchase (min 3 chars)"
                placeholderTextColor={COLORS.subtle}
                style={styles.reasonInput}
              />
            </View>

            {/* Live Bill Preview */}
            <View style={styles.previewCard}>
              <Text style={styles.previewHeading}>BILL PREVIEW</Text>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Original total</Text>
                <Text style={styles.previewVal}>{formatRupees(totalAmount)}</Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={styles.previewDiscountLabel}>Requested discount</Text>
                <Text style={styles.previewDiscountVal}>
                  -{formatRupees(calculatedDiscount)}
                  {discountType === 'percent' && numVal > 0 ? ` (${numVal}%)` : ''}
                </Text>
              </View>
              <View style={styles.previewTotalRow}>
                <Text style={styles.previewTotalLabel}>New bill total</Text>
                <Text style={styles.previewTotalVal}>{formatRupees(previewNewTotal)}</Text>
              </View>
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
              disabled={isSubmitting || numVal <= 0 || reason.trim().length < 3}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && styles.pressed,
                (isSubmitting || numVal <= 0 || reason.trim().length < 3) &&
                  styles.disabled,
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
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  segmentTextActive: {
    color: COLORS.ink,
    fontWeight: '800',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
  },
  valueInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
  },
  unitTag: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.muted,
  },
  helperText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  reasonInput: {
    minHeight: 78,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  previewCard: {
    backgroundColor: COLORS.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 6,
  },
  previewHeading: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: COLORS.subtle,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  previewVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  previewDiscountLabel: {
    fontSize: 12.5,
    color: '#b45309',
    fontWeight: '600',
  },
  previewDiscountVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#b45309',
  },
  previewTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  previewTotalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
  },
  previewTotalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.teal,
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

