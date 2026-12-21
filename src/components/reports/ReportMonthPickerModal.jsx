import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isValidYearMonth } from '../../utils/reportHelpers';
import { COLORS } from '../../utils/theme';

const MONTHS_GRID = [
  'Jan', 'Feb', 'Mar', 'Apr',
  'May', 'Jun', 'Jul', 'Aug',
  'Sep', 'Oct', 'Nov', 'Dec',
];

export default function ReportMonthPickerModal({
  visible,
  selectedMonth,
  onSelectMonth,
  onClose,
}) {
  const safeMonth = isValidYearMonth(selectedMonth) ? selectedMonth : '2026-01';
  const [initialYear, initialM] = safeMonth.split('-').map(Number);

  const [displayYear, setDisplayYear] = useState(initialYear || 2026);

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Select Filing Month</Text>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close month picker"
              hitSlop={8}
              style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="close" size={20} color={COLORS.muted} />
            </Pressable>
          </View>

          {/* Year Stepper */}
          <View style={styles.yearRow}>
            <Pressable
              onPress={() => setDisplayYear((y) => Math.max(2020, y - 1))}
              accessibilityLabel="Previous year"
              style={({ pressed }) => [styles.yearBtn, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={18} color={COLORS.text} />
            </Pressable>

            <Text style={styles.yearText}>{displayYear}</Text>

            <Pressable
              onPress={() => setDisplayYear((y) => Math.min(2099, y + 1))}
              accessibilityLabel="Next year"
              style={({ pressed }) => [styles.yearBtn, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-forward" size={18} color={COLORS.text} />
            </Pressable>
          </View>

          {/* 3x4 Month Grid */}
          <View style={styles.grid}>
            {MONTHS_GRID.map((label, idx) => {
              const monthNum = idx + 1;
              const ym = `${displayYear}-${String(monthNum).padStart(2, '0')}`;
              const isSelected = displayYear === initialYear && monthNum === initialM;
              return (
                <Pressable
                  key={ym}
                  onPress={() => {
                    onSelectMonth?.(ym);
                    onClose?.();
                  }}
                  accessibilityLabel={`Select ${label} ${displayYear}`}
                  style={({ pressed }) => [
                    styles.monthCell,
                    isSelected && styles.monthCellActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.monthText,
                      isSelected && styles.monthTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.54)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ink,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
  },
  yearBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ink,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  monthCell: {
    width: '31.5%',
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCellActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  monthText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  monthTextActive: {
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.78,
  },
});

