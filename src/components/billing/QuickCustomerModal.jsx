import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { customerApi } from '../../api/customerApi';
import {
  classifyBillingError,
  isValidGSTIN,
  isValidIndianMobile,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

export default function QuickCustomerModal({
  visible,
  userRole = 'salesman',
  onClose,
  onSaved,
}) {
  const isAdmin = userRole === 'admin';

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [locality, setLocality] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [creditEnabled, setCreditEnabled] = useState(false);
  const [creditLimit, setCreditLimit] = useState('');
  const [creditDays, setCreditDays] = useState('30');

  const [fieldErrors, setFieldErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [duplicateLimitError, setDuplicateLimitError] = useState(null);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setName('');
    setMobile('');
    setLocality('');
    setBusinessName('');
    setGstNumber('');
    setCreditEnabled(false);
    setCreditLimit('');
    setCreditDays('30');
    setFieldErrors({});
    setGeneralError('');
    setDuplicateWarning(null);
    setDuplicateLimitError(null);
    setSaving(false);
  };

  const handleRequestClose = () => {
    if (saving) return;
    resetForm();
    onClose?.();
  };

  const validateForm = () => {
    const errors = {};
    const cleanName = name.trim();
    if (!cleanName) {
      errors.name = 'Customer name is required';
    } else if (cleanName.length < 2 || cleanName.length > 100) {
      errors.name = 'Customer name must be between 2 and 100 characters';
    }

    if (!mobile.trim() || !isValidIndianMobile(mobile)) {
      errors.mobile = 'Enter a valid 10-digit mobile number';
    }

    if (gstNumber.trim() && !isValidGSTIN(gstNumber)) {
      errors.gstNumber = 'Enter a valid 15-character GSTIN';
    }

    if (isAdmin && creditEnabled) {
      if (creditLimit.trim() === '' || Number.isNaN(Number(creditLimit)) || Number(creditLimit) < 0) {
        errors.creditLimit = 'Enter a valid non-negative credit limit';
      }
      if (!creditDays.trim() || !Number.isInteger(Number(creditDays)) || Number(creditDays) < 1) {
        errors.creditDays = 'Credit days must be at least 1';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (confirmDuplicate = false) => {
    if (saving || !validateForm()) return;

    setSaving(true);
    setGeneralError('');
    setDuplicateLimitError(null);
    if (!confirmDuplicate) {
      setDuplicateWarning(null);
    }

    try {
      const payload = {
        name: name.trim(),
        mobile: mobile.trim(),
        locality: locality.trim(),
        business_name: businessName.trim(),
        gst_number: gstNumber.trim().toUpperCase(),
        credit_enabled: isAdmin ? creditEnabled : false,
        credit_limit: isAdmin && creditEnabled ? Number(creditLimit) : undefined,
        credit_days: isAdmin && creditEnabled ? Number(creditDays) : undefined,
        confirmDuplicate: Boolean(confirmDuplicate),
      };

      const res = await customerApi.createCustomer(payload);
      const created = res?.data || res;
      resetForm();
      onSaved?.(created);
    } catch (err) {
      const classified = classifyBillingError(err, 'Failed to create customer.');
      if (err?.status === 409 && err?.data?.code === 'DUPLICATE_MOBILE_LIMIT') {
        setDuplicateWarning(null);
        setDuplicateLimitError({
          message:
            err.data.message ||
            'Maximum 2 customers are allowed with the same mobile number in this store.',
          duplicates: err.data.duplicates || [],
        });
        setFieldErrors((prev) => ({
          ...prev,
          mobile:
            err.data.message ||
            'Maximum 2 customers are allowed with this mobile number.',
        }));
      } else if (err?.status === 409 && err?.data?.warning === 'DUPLICATE_MOBILE') {
        setDuplicateWarning({
          message:
            err.data.message ||
            'A customer with this mobile number already exists in this store.',
          duplicates: err.data.duplicates || [],
        });
      } else if (classified.isForbidden) {
        setGeneralError('You do not have Customers permission to create customers.');
      } else if (Array.isArray(err?.data?.errors) && err.data.errors.length > 0) {
        const mapped = {};
        for (const item of err.data.errors) {
          const field = item.field || item.path;
          const msg = item.message || item.msg;
          if (field === 'name') mapped.name = msg;
          if (field === 'mobile') mapped.mobile = msg;
          if (field === 'gst_number' || field === 'gstNumber') mapped.gstNumber = msg;
          if (field === 'credit_limit' || field === 'creditLimit') mapped.creditLimit = msg;
          if (field === 'credit_days' || field === 'creditDays') mapped.creditDays = msg;
        }
        setFieldErrors(mapped);
        setGeneralError(classified.message);
      } else {
        setGeneralError(classified.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          {/* Modal Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Quick Add Customer</Text>
              <Text style={styles.subtitle}>Create and link customer to this bill</Text>
            </View>
            <Pressable onPress={handleRequestClose} hitSlop={8} disabled={saving}>
              <Ionicons name="close" size={22} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {generalError ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                <Text style={styles.errorBannerText}>{generalError}</Text>
              </View>
            ) : null}

            {duplicateLimitError ? (
              <View style={styles.duplicateLimitBox}>
                <Text style={styles.duplicateLimitTitle}>{duplicateLimitError.message}</Text>
                {(duplicateLimitError.duplicates || []).map((dup, i) => (
                  <Text key={dup.id || i} style={styles.duplicateItemText}>
                    • {dup.name} ({dup.mobile})
                  </Text>
                ))}
              </View>
            ) : null}

            {duplicateWarning ? (
              <View style={styles.duplicateWarnBox}>
                <Text style={styles.duplicateWarnTitle}>{duplicateWarning.message}</Text>
                {(duplicateWarning.duplicates || []).map((dup, i) => (
                  <Text key={dup.id || i} style={styles.duplicateWarnItem}>
                    • {dup.name} ({dup.mobile})
                    {dup.locality ? ` • ${dup.locality}` : ''}
                  </Text>
                ))}
                <Pressable
                  disabled={saving}
                  onPress={() => handleSubmit(true)}
                  style={({ pressed }) => [styles.confirmDuplicateBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.confirmDuplicateText}>
                    Create duplicate customer anyway
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Customer name <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
                }}
                placeholder="Full name"
                placeholderTextColor={COLORS.subtle}
                style={[styles.input, fieldErrors.name && styles.inputError]}
              />
              {fieldErrors.name ? (
                <Text style={styles.fieldError}>{fieldErrors.name}</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>
                Mobile number <Text style={styles.required}>*</Text>
              </Text>
              <TextInput
                value={mobile}
                onChangeText={(t) => {
                  setMobile(t);
                  setDuplicateWarning(null);
                  setDuplicateLimitError(null);
                  if (fieldErrors.mobile) setFieldErrors((p) => ({ ...p, mobile: '' }));
                }}
                placeholder="10-digit Indian mobile"
                placeholderTextColor={COLORS.subtle}
                keyboardType="phone-pad"
                maxLength={13}
                style={[styles.input, fieldErrors.mobile && styles.inputError]}
              />
              {fieldErrors.mobile ? (
                <Text style={styles.fieldError}>{fieldErrors.mobile}</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Locality (optional)</Text>
              <TextInput
                value={locality}
                onChangeText={setLocality}
                placeholder="Area or street"
                placeholderTextColor={COLORS.subtle}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Business name (optional)</Text>
              <TextInput
                value={businessName}
                onChangeText={setBusinessName}
                placeholder="Shop or firm name"
                placeholderTextColor={COLORS.subtle}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>GSTIN (optional)</Text>
              <TextInput
                value={gstNumber}
                onChangeText={(t) => {
                  setGstNumber(t.toUpperCase());
                  if (fieldErrors.gstNumber) setFieldErrors((p) => ({ ...p, gstNumber: '' }));
                }}
                placeholder="15-character GSTIN"
                placeholderTextColor={COLORS.subtle}
                autoCapitalize="characters"
                maxLength={15}
                style={[styles.input, fieldErrors.gstNumber && styles.inputError]}
              />
              {fieldErrors.gstNumber ? (
                <Text style={styles.fieldError}>{fieldErrors.gstNumber}</Text>
              ) : null}
            </View>

            {isAdmin ? (
              <View style={styles.creditSection}>
                <View style={styles.switchRow}>
                  <View style={styles.switchLabelWrap}>
                    <Text style={styles.switchTitle}>Enable store credit</Text>
                    <Text style={styles.switchSubtitle}>
                      Allow credit bills up to limit
                    </Text>
                  </View>
                  <Switch
                    value={creditEnabled}
                    onValueChange={setCreditEnabled}
                    trackColor={{ false: '#cbd5e1', true: '#fdba74' }}
                    thumbColor={creditEnabled ? COLORS.primary : '#f8fafc'}
                  />
                </View>

                {creditEnabled ? (
                  <View style={styles.creditFieldsRow}>
                    <View style={[styles.fieldGroup, { flex: 1 }]}>
                      <Text style={styles.label}>
                        Credit limit (₹) <Text style={styles.required}>*</Text>
                      </Text>
                      <TextInput
                        value={creditLimit}
                        onChangeText={setCreditLimit}
                        placeholder="e.g. 25000"
                        placeholderTextColor={COLORS.subtle}
                        keyboardType="numeric"
                        style={[styles.input, fieldErrors.creditLimit && styles.inputError]}
                      />
                      {fieldErrors.creditLimit ? (
                        <Text style={styles.fieldError}>{fieldErrors.creditLimit}</Text>
                      ) : null}
                    </View>

                    <View style={[styles.fieldGroup, { width: 100 }]}>
                      <Text style={styles.label}>Days</Text>
                      <TextInput
                        value={creditDays}
                        onChangeText={setCreditDays}
                        placeholder="30"
                        placeholderTextColor={COLORS.subtle}
                        keyboardType="number-pad"
                        style={[styles.input, fieldErrors.creditDays && styles.inputError]}
                      />
                      {fieldErrors.creditDays ? (
                        <Text style={styles.fieldError}>{fieldErrors.creditDays}</Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              disabled={saving}
              onPress={handleRequestClose}
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>

            <Pressable
              disabled={saving}
              onPress={() => handleSubmit(false)}
              style={({ pressed }) => [
                styles.saveBtn,
                pressed && styles.pressed,
                saving && styles.disabled,
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={styles.saveText}>Create & select</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '88%',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 1,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 18,
    gap: 12,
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
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  duplicateLimitBox: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 12,
    padding: 11,
    gap: 4,
  },
  duplicateLimitTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  duplicateItemText: {
    fontSize: 12,
    color: COLORS.text,
  },
  duplicateWarnBox: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  duplicateWarnTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400e',
  },
  duplicateWarnItem: {
    fontSize: 12,
    color: COLORS.text,
  },
  confirmDuplicateBtn: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    marginTop: 2,
  },
  confirmDuplicateText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  required: {
    color: COLORS.error,
  },
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  inputError: {
    borderColor: COLORS.error,
  },
  fieldError: {
    fontSize: 11.5,
    color: COLORS.error,
    fontWeight: '500',
  },
  creditSection: {
    backgroundColor: COLORS.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchLabelWrap: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  switchSubtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  creditFieldsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  cancelText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  saveBtn: {
    minWidth: 132,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.6,
  },
});

