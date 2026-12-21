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
  INITIAL_SALES_FILTERS,
  isValidIsoDateInput,
  SALES_BILL_TYPE_OPTIONS,
  SALES_PAGE_SIZE_OPTIONS,
  SALES_PERIOD_OPTIONS,
  SALES_STATUS_OPTIONS,
} from '../../utils/salesHelpers';
import { COLORS } from '../../utils/theme';

export default function SalesFilterSheet({
  visible,
  filters,
  limit = 20,
  onApply,
  onReset,
  onClose,
}) {
  const [draftFilters, setDraftFilters] = useState(() => ({
    ...INITIAL_SALES_FILTERS,
    ...(filters || {}),
  }));
  const [draftLimit, setDraftLimit] = useState(limit || 20);
  const [dateError, setDateError] = useState('');

  const handleApply = () => {
    const cleanFrom = String(draftFilters.fromDate || '').trim();
    const cleanTo = String(draftFilters.toDate || '').trim();

    if (!isValidIsoDateInput(cleanFrom) || !isValidIsoDateInput(cleanTo)) {
      setDateError('Enter dates in YYYY-MM-DD format (e.g. 2026-12-20).');
      return;
    }

    if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
      setDateError('From Date cannot be after To Date.');
      return;
    }

    setDateError('');
    onApply?.(
      {
        ...draftFilters,
        fromDate: cleanFrom,
        toDate: cleanTo,
      },
      draftLimit
    );
    onClose?.();
  };

  const handleReset = () => {
    setDateError('');
    setDraftFilters({ ...INITIAL_SALES_FILTERS, search: filters?.search || '' });
    setDraftLimit(20);
    onReset?.();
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
              <Text style={styles.title}>Filter Invoices</Text>
              <Text style={styles.subtitle}>
                Narrow bills by status, bill type, period, or date range
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close filter sheet"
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
            {/* Status Filter */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Settlement status</Text>
              <View style={styles.chipsRow}>
                {SALES_STATUS_OPTIONS.map((opt) => {
                  const active = draftFilters.settlementStatus === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() =>
                        setDraftFilters((prev) => ({
                          ...prev,
                          settlementStatus: opt.id,
                        }))
                      }
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Bill Type Filter */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Bill type</Text>
              <View style={styles.chipsRow}>
                {SALES_BILL_TYPE_OPTIONS.map((opt) => {
                  const active = draftFilters.billType === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() =>
                        setDraftFilters((prev) => ({
                          ...prev,
                          billType: opt.id,
                        }))
                      }
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Period Filter */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Period</Text>
              <View style={styles.chipsRow}>
                {SALES_PERIOD_OPTIONS.map((opt) => {
                  const active =
                    draftFilters.period === opt.id &&
                    !draftFilters.fromDate &&
                    !draftFilters.toDate;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        setDateError('');
                        setDraftFilters((prev) => ({
                          ...prev,
                          period: opt.id,
                          fromDate:
                            opt.id === 'today' || opt.id === 'week'
                              ? ''
                              : prev.fromDate,
                          toDate:
                            opt.id === 'today' || opt.id === 'week'
                              ? ''
                              : prev.toDate,
                        }));
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Custom Date Range (optional YYYY-MM-DD backed by backend validators) */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Custom date range (optional)</Text>
              <View style={styles.dateRow}>
                <View style={styles.dateCol}>
                  <Text style={styles.dateCaption}>From (YYYY-MM-DD)</Text>
                  <TextInput
                    value={draftFilters.fromDate}
                    onChangeText={(txt) => {
                      setDateError('');
                      setDraftFilters((prev) => ({
                        ...prev,
                        period: txt.trim() ? 'all' : prev.period,
                        fromDate: txt,
                      }));
                    }}
                    placeholder="2026-12-01"
                    placeholderTextColor={COLORS.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={10}
                    style={styles.dateInput}
                  />
                </View>

                <View style={styles.dateCol}>
                  <Text style={styles.dateCaption}>To (YYYY-MM-DD)</Text>
                  <TextInput
                    value={draftFilters.toDate}
                    onChangeText={(txt) => {
                      setDateError('');
                      setDraftFilters((prev) => ({
                        ...prev,
                        period: txt.trim() ? 'all' : prev.period,
                        toDate: txt,
                      }));
                    }}
                    placeholder="2026-12-31"
                    placeholderTextColor={COLORS.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={10}
                    style={styles.dateInput}
                  />
                </View>
              </View>

              {dateError ? (
                <Text style={styles.errorText}>{dateError}</Text>
              ) : null}
            </View>

            {/* Page Size */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Bills per page</Text>
              <View style={styles.chipsRow}>
                {SALES_PAGE_SIZE_OPTIONS.map((size) => {
                  const active = draftLimit === size;
                  return (
                    <Pressable
                      key={size}
                      onPress={() => setDraftLimit(size)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {size}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={handleReset}
              style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
            >
              <Text style={styles.resetBtnText}>Reset</Text>
            </Pressable>

            <Pressable
              onPress={handleApply}
              style={({ pressed }) => [styles.applyBtn, pressed && styles.pressed]}
            >
              <Text style={styles.applyBtnText}>Apply Filters</Text>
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
    maxHeight: '88%',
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
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    maxHeight: 460,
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
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  chipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateCol: {
    flex: 1,
    gap: 4,
  },
  dateCaption: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  dateInput: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.ink,
  },
  errorText: {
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
  resetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  applyBtn: {
    flex: 1,
    paddingVertical: 12,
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

