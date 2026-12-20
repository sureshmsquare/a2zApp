import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../utils/theme';

export default function BillTypeToggle({
  value = 'cash',
  onChange,
  disabled = false,
}) {
  const isCash = value !== 'credit';
  const isCredit = value === 'credit';

  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel="Bill type">
      <Pressable
        disabled={disabled}
        onPress={() => onChange?.('cash')}
        accessibilityRole="radio"
        accessibilityState={{ checked: isCash, disabled }}
        style={({ pressed }) => [
          styles.option,
          isCash && styles.optionActive,
          disabled && styles.disabled,
          pressed && !disabled && styles.pressed,
        ]}
      >
        <View style={[styles.iconBox, isCash ? styles.iconCashActive : styles.iconInactive]}>
          <Ionicons
            name="cash-outline"
            size={18}
            color={isCash ? COLORS.teal : COLORS.muted}
          />
        </View>
        <View style={styles.textWrap}>
          <Text style={[styles.optionTitle, isCash && styles.optionTitleActive]} numberOfLines={1}>
            Cash bill
          </Text>
          <Text style={styles.optionSubtitle} numberOfLines={1}>
            Cash / UPI / Card
          </Text>
        </View>
      </Pressable>

      <Pressable
        disabled={disabled}
        onPress={() => onChange?.('credit')}
        accessibilityRole="radio"
        accessibilityState={{ checked: isCredit, disabled }}
        style={({ pressed }) => [
          styles.option,
          isCredit && styles.optionActive,
          disabled && styles.disabled,
          pressed && !disabled && styles.pressed,
        ]}
      >
        <View style={[styles.iconBox, isCredit ? styles.iconCreditActive : styles.iconInactive]}>
          <Ionicons
            name="card-outline"
            size={18}
            color={isCredit ? '#1d4ed8' : COLORS.muted}
          />
        </View>
        <View style={styles.textWrap}>
          <Text style={[styles.optionTitle, isCredit && styles.optionTitleActive]} numberOfLines={1}>
            Credit bill
          </Text>
          <Text style={styles.optionSubtitle} numberOfLines={1}>
            Customer required
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 6,
  },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionActive: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    shadowColor: '#0f172a',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconInactive: {
    backgroundColor: '#e2e8f0',
  },
  iconCashActive: {
    backgroundColor: COLORS.tealSoft,
  },
  iconCreditActive: {
    backgroundColor: '#eff6ff',
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
  },
  optionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.muted,
  },
  optionTitleActive: {
    color: COLORS.ink,
  },
  optionSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.subtle,
    marginTop: 1,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
});

