import React, { useState } from 'react';
import {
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
import {
  REPORT_PRESETS,
  validateCustomDateRange,
} from '../../utils/reportHelpers';
import { COLORS } from '../../utils/theme';

export default function ReportDateRangeSheet({
  visible,
  rangeSelection,
  loadedRange,
  onApplyPreset,
  onApplyCustomRange,
  onClose,
}) {
  const [selectedMode, setSelectedMode] = useState(
    () => rangeSelection?.preset || '30d'
  );
  const [fromText, setFromText] = useState(
    () => rangeSelection?.startDate || loadedRange?.startDate || ''
  );
  const [toText, setToText] = useState(
    () => rangeSelection?.endDate || loadedRange?.endDate || ''
  );
  const [validationError, setValidationError] = useState('');

  const handleSelectPreset = (key) => {
    setSelectedMode(key);
    setValidationError('');
  };

  const handleApply = () => {
    if (selectedMode !== 'custom') {
      onApplyPreset?.(selectedMode);
      onClose?.();
      return;
    }

    const checked = validateCustomDateRange(fromText, toText);
    if (!checked.valid) {
      setValidationError(checked.error);
      return;
    }

    setValidationError('');
    onApplyCustomRange?.({
      startDate: checked.startDate,
      endDate: checked.endDate,
    });
    onClose?.();
  };

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Select Report Range</Text>
              <Text style={styles.subtitle}>
                Dates use your store timezone and inclusive boundaries
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close date range picker"
              hitSlop={8}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Quick Presets: 7d / 30d / 90d */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Quick window</Text>
              <View style={styles.presetRow}>
                {REPORT_PRESETS.map((opt) => {
                  const active = selectedMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => handleSelectPreset(opt.key)}
                      accessibilityLabel={`Select ${opt.label}`}
                      style={[styles.presetBtn, active && styles.presetBtnActive]}
                    >
                      <Text
                        style={[
                          styles.presetBtnText,
                          active && styles.presetBtnTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Custom From / To Dates */}
            <View style={styles.section}>
              <Pressable
                onPress={() => {
                  setSelectedMode('custom');
                  setValidationError('');
                }}
                style={styles.customHeaderRow}
              >
                <Text style={styles.sectionLabel}>Custom date range</Text>
                {selectedMode === 'custom' ? (
                  <View style={styles.activeCustomBadge}>
                    <Text style={styles.activeCustomBadgeText}>Custom active</Text>
                  </View>
                ) : null}
              </Pressable>

              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <Text style={styles.inputLabel}>From (YYYY-MM-DD)</Text>
                  <TextInput
                    value={fromText}
                    onFocus={() => setSelectedMode('custom')}
                    onChangeText={(txt) => {
                      setSelectedMode('custom');
                      setValidationError('');
                      setFromText(txt);
                    }}
                    placeholder="2026-11-20"
                    placeholderTextColor={COLORS.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={10}
                    accessibilityLabel="Report from date"
                    style={styles.dateInput}
                  />
                </View>

                <View style={styles.dateCol}>
                  <Text style={styles.inputLabel}>To (YYYY-MM-DD)</Text>
                  <TextInput
                    value={toText}
                    onFocus={() => setSelectedMode('custom')}
                    onChangeText={(txt) => {
                      setSelectedMode('custom');
                      setValidationError('');
                      setToText(txt);
                    }}
                    placeholder="2026-12-20"
                    placeholderTextColor={COLORS.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={10}
                    accessibilityLabel="Report to date"
                    style={styles.dateInput}
                  />
                </View>
              </View>

              {validationError ? (
                <View style={styles.errorBanner}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={15}
                    color={COLORS.error}
                  />
                  <Text style={styles.errorText}>{validationError}</Text>
                </View>
              ) : null}
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={handleApply}
              accessibilityLabel="Apply report date range"
              style={({ pressed }) => [styles.applyBtn, pressed && styles.pressed]}
            >
              <Text style={styles.applyBtnText}>Apply</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.54)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    maxHeight: 380,
  },
  bodyContent: {
    padding: 16,
    gap: 16,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  presetBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  presetBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  presetBtnTextActive: {
    color: '#ffffff',
  },
  customHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeCustomBadge: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  activeCustomBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateCol: {
    flex: 1,
    gap: 4,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  dateInput: {
    minHeight: 44,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.ink,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 2,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  cancelBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  applyBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.78,
  },
});

