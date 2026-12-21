import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatRupees } from '../../utils/billingHelpers';
import { computeLoadedSalesSummary } from '../../utils/salesHelpers';
import { COLORS } from '../../utils/theme';

export default function SalesSummaryCards({
  invoices = [],
  totalMatched = 0,
  totalPages = 1,
}) {
  const stats = computeLoadedSalesSummary(invoices, totalMatched);
  const isMultiPage = totalPages > 1;
  const pageHint = isMultiPage ? 'On page' : 'Matching';

  return (
    <View style={styles.grid}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons name="receipt-outline" size={15} color={COLORS.primary} />
          <Text style={styles.label} numberOfLines={1}>
            Posted Bills
          </Text>
        </View>
        <Text
          style={styles.value}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {stats.totalMatched}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {stats.unsettledCount > 0
            ? `${stats.unsettledCount} unsettled (${pageHint.toLowerCase()})`
            : 'All settled in view'}
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons name="cash-outline" size={15} color={COLORS.teal} />
          <Text style={styles.label} numberOfLines={1}>
            Billed ({pageHint})
          </Text>
        </View>
        <Text
          style={styles.value}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {formatRupees(stats.loadedBilledTotal)}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {stats.loadedCount} {stats.loadedCount === 1 ? 'bill' : 'bills'} loaded
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons name="checkmark-circle-outline" size={15} color={COLORS.success} />
          <Text style={styles.label} numberOfLines={1}>
            Collected ({pageHint})
          </Text>
        </View>
        <Text
          style={[styles.value, { color: COLORS.success }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {formatRupees(stats.loadedPaidTotal)}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          Paid at billing
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Ionicons
            name="time-outline"
            size={15}
            color={stats.loadedBalanceDue > 0 ? COLORS.error : COLORS.muted}
          />
          <Text style={styles.label} numberOfLines={1}>
            Balance Due
          </Text>
        </View>
        <Text
          style={[
            styles.value,
            stats.loadedBalanceDue > 0 ? { color: COLORS.error } : null,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {formatRupees(stats.loadedBalanceDue)}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {stats.overdueCount > 0
            ? `${stats.overdueCount} overdue`
            : 'Credit outstanding'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  card: {
    width: '48.4%',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
    flexShrink: 1,
  },
  value: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 2,
  },
  caption: {
    fontSize: 11,
    color: COLORS.subtle,
    fontWeight: '500',
  },
});

