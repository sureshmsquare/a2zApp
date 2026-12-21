import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  buildGroupedHeatmap,
  buildMetricComparison,
  COMPARE_GRANULARITIES,
  formatBillCount,
  formatInrFromPaise,
  getHeatmapOpacity,
  HEATMAP_BLOCKS,
  resolveComparisonSource,
} from '../../utils/reportHelpers';
import { COLORS } from '../../utils/theme';

export default function ReportsInsightsTab({
  report,
  storeId = '',
  loading = false,
}) {
  const [granularity, setGranularity] = useState('month');
  const [userSelection, setUserSelection] = useState(null); // { scopeKey, cellId }

  const compareSource = resolveComparisonSource(report, granularity);
  const compareSubtitle =
    compareSource.label ||
    compareSource.previousPeriodLabel ||
    'Previous period';
  const compareDatesText =
    compareSource.currentStartDate &&
    compareSource.currentEndDate &&
    compareSource.previousStartDate &&
    compareSource.previousEndDate
      ? `${compareSource.currentStartDate} → ${compareSource.currentEndDate} vs ${compareSource.previousStartDate} → ${compareSource.previousEndDate}`
      : compareSource.previousStartDate && compareSource.previousEndDate
        ? `prev: ${compareSource.previousStartDate} → ${compareSource.previousEndDate}`
        : '';

  const compareRows = [
    {
      key: 'totalBilled',
      label: 'Total billed (incl. GST)',
      currentText: loading ? '—' : formatInrFromPaise(compareSource.totalBilled.currentPaise),
      previousText: loading ? '—' : formatInrFromPaise(compareSource.totalBilled.previousPaise),
      delta: loading
        ? buildMetricComparison(null, null, { unit: 'money', unavailable: true })
        : compareSource.totalBilled.comparison,
    },
    {
      key: 'netSales',
      label: 'Net sales (excl. GST)',
      currentText: loading ? '—' : formatInrFromPaise(compareSource.netSales.currentPaise),
      previousText: loading ? '—' : formatInrFromPaise(compareSource.netSales.previousPaise),
      delta: loading
        ? buildMetricComparison(null, null, { unit: 'money', unavailable: true })
        : compareSource.netSales.comparison,
    },
    {
      key: 'grossProfit',
      label: 'Gross profit',
      currentText: loading ? '—' : formatInrFromPaise(compareSource.grossProfit.currentPaise),
      previousText: loading ? '—' : formatInrFromPaise(compareSource.grossProfit.previousPaise),
      delta: loading
        ? buildMetricComparison(null, null, { unit: 'money', unavailable: true })
        : compareSource.grossProfit.comparison,
    },
    {
      key: 'bills',
      label: 'Bills',
      currentText: loading ? '—' : formatBillCount(compareSource.bills.currentCount),
      previousText: loading ? '—' : formatBillCount(compareSource.bills.previousCount),
      delta: loading
        ? buildMetricComparison(null, null, { unit: 'count', unavailable: true })
        : compareSource.bills.comparison,
    },
    {
      key: 'averageBill',
      label: 'Average bill',
      currentText: loading ? '—' : formatInrFromPaise(compareSource.averageBill.currentPaise),
      previousText: loading ? '—' : formatInrFromPaise(compareSource.averageBill.previousPaise),
      delta: loading
        ? buildMetricComparison(null, null, { unit: 'money', unavailable: true })
        : compareSource.averageBill.comparison,
    },
  ];

  const grouped = buildGroupedHeatmap(report?.heatmapData || []);
  const scopeKey = `${storeId || ''}:${report?.range?.startDate || ''}:${
    report?.range?.endDate || ''
  }:${grouped.totalBills}`;

  let selectedBlock = null;
  if (userSelection && userSelection.scopeKey === scopeKey) {
    for (const row of grouped.rows) {
      const hit = row.blocks.find((b) => b.id === userSelection.cellId);
      if (hit) {
        selectedBlock = hit;
        break;
      }
    }
  }
  if (!selectedBlock) {
    selectedBlock = grouped.busiestBlock;
  }

  return (
    <View style={styles.container}>
      {/* 1. Day / Week / Month Comparison Card */}
      <View style={styles.card}>
        <View style={styles.compareHeader}>
          <View style={styles.compareTitleWrap}>
            <Text style={styles.cardTitle}>Compare</Text>
            <Text style={styles.cardSubtitle} numberOfLines={1}>
              vs {compareSubtitle}
            </Text>
            {compareDatesText ? (
              <Text style={styles.dateHint}>{compareDatesText}</Text>
            ) : null}
          </View>

          <View style={styles.granularityBar}>
            {COMPARE_GRANULARITIES.map(({ key, label }) => {
              const active = granularity === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setGranularity(key)}
                  accessibilityLabel={`Compare ${label}`}
                  style={[styles.granBtn, active && styles.granBtnActive]}
                >
                  <Text
                    style={[styles.granBtnText, active && styles.granBtnTextActive]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.compareList}>
          {compareRows.map((row, idx) => {
            const delta = row.delta;
            const deltaBg =
              delta.sign === 'up'
                ? COLORS.successBg
                : delta.sign === 'down'
                  ? COLORS.errorBg
                  : '#f1f5f9';
            const deltaColor =
              delta.sign === 'up'
                ? COLORS.success
                : delta.sign === 'down'
                  ? COLORS.error
                  : COLORS.muted;

            return (
              <View
                key={row.key}
                style={[styles.compareRow, idx > 0 && styles.rowDivider]}
              >
                <View style={styles.compareLeft}>
                  <Text style={styles.compareLabel}>{row.label}</Text>
                  <Text style={styles.compareCurr}>{row.currentText}</Text>
                  <Text style={styles.comparePrev}>prev: {row.previousText}</Text>
                </View>

                <View style={styles.deltaRightCol}>
                  <View style={[styles.deltaPill, { backgroundColor: deltaBg }]}>
                    <Text style={[styles.deltaPillText, { color: deltaColor }]}>
                      {delta.arrowLabel}
                    </Text>
                  </View>
                  {delta.detailText ? (
                    <Text style={styles.deltaDetailText} numberOfLines={1}>
                      {delta.detailText}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* 2. Grouped 7 x 6 Billing Heatmap ("When customers buy") */}
      <View style={styles.card}>
        <View style={styles.heatmapHeader}>
          <View>
            <Text style={styles.cardTitle}>When customers buy</Text>
            <Text style={styles.cardSubtitle}>
              Bills grouped in 4-hour blocks ({grouped.totalBills} total)
            </Text>
          </View>

          <View style={styles.legendRow}>
            <Text style={styles.legendText}>Less</Text>
            <View style={[styles.legendDot, { backgroundColor: '#f1f5f9' }]} />
            <View style={[styles.legendDot, { backgroundColor: 'rgba(237, 121, 34, 0.2)' }]} />
            <View style={[styles.legendDot, { backgroundColor: 'rgba(237, 121, 34, 0.42)' }]} />
            <View style={[styles.legendDot, { backgroundColor: 'rgba(237, 121, 34, 0.7)' }]} />
            <View style={[styles.legendDot, { backgroundColor: '#ed7922' }]} />
            <Text style={styles.legendText}>More</Text>
          </View>
        </View>

        {/* Column Headers (6 x 4-hour blocks) */}
        <View style={styles.gridRow}>
          <View style={styles.dayLabelCol} />
          <View style={styles.blocksRow}>
            {HEATMAP_BLOCKS.map((b) => (
              <Text
                key={b.key}
                style={styles.blockHeaderLabel}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {b.shortLabel}
              </Text>
            ))}
          </View>
        </View>

        {/* 7 Weekdays x 6 Blocks */}
        <View style={styles.gridRowsWrap}>
          {grouped.rows.map((row) => (
            <View key={row.dayLabel} style={styles.gridRow}>
              <Text style={styles.dayLabelText}>{row.dayLabel}</Text>
              <View style={styles.blocksRow}>
                {row.blocks.map((block) => {
                  const opacity = getHeatmapOpacity(
                    block.count,
                    grouped.maxBlockCount
                  );
                  const isSelected = selectedBlock?.id === block.id;
                  const cellBg =
                    opacity > 0
                      ? `rgba(237, 121, 34, ${opacity})`
                      : '#f1f5f9';
                  const lightText = opacity >= 0.7;

                  return (
                    <Pressable
                      key={block.id}
                      onPress={() =>
                        setUserSelection({ scopeKey, cellId: block.id })
                      }
                      accessibilityLabel={`${block.dayLabel} ${block.fullLabel} (${block.shortLabel}): ${block.count} bills`}
                      style={({ pressed }) => [
                        styles.heatCell,
                        { backgroundColor: cellBg },
                        isSelected && styles.heatCellSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.heatCellText,
                          lightText && styles.heatCellTextLight,
                        ]}
                      >
                        {block.count}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>

        {/* Selected Block 4-Hour Breakdown Panel */}
        {grouped.totalBills === 0 && !selectedBlock ? (
          <View style={styles.noSalesNote}>
            <Text style={styles.noSalesText}>
              No sales recorded in this period. Tap any block to inspect hourly counts.
            </Text>
          </View>
        ) : selectedBlock ? (
          <View style={styles.breakdownBox}>
            <View style={styles.breakdownHeader}>
              <Text style={styles.breakdownTitle}>
                {selectedBlock.dayLabel} • {selectedBlock.fullLabel}
              </Text>
              <Text style={styles.breakdownTotal}>
                {selectedBlock.count} {selectedBlock.count === 1 ? 'bill' : 'bills'}
                {grouped.tiedBusiestCount > 1 &&
                selectedBlock.count === grouped.maxBlockCount &&
                selectedBlock.count > 0
                  ? ` (${grouped.tiedBusiestCount} blocks tied at peak)`
                  : ''}
              </Text>
            </View>

            <View style={styles.hourlyRow}>
              {selectedBlock.hourly.map((slot) => (
                <View key={slot.hour} style={styles.hourChip}>
                  <Text style={styles.hourChipLabel}>{slot.label}</Text>
                  <Text style={styles.hourChipCount}>
                    {slot.billCount} {slot.billCount === 1 ? 'bill' : 'bills'}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
  },
  compareHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  compareTitleWrap: {
    flex: 1,
    minWidth: 140,
    gap: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ink,
  },
  cardSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  dateHint: {
    fontSize: 11,
    color: COLORS.subtle,
    fontWeight: '500',
  },
  granularityBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    padding: 3,
    gap: 3,
  },
  granBtn: {
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  granBtnActive: {
    backgroundColor: COLORS.primary,
  },
  granBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  granBtnTextActive: {
    color: '#ffffff',
  },
  compareList: {
    gap: 2,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  compareLeft: {
    flex: 1,
    gap: 2,
  },
  compareLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  compareCurr: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ink,
  },
  comparePrev: {
    fontSize: 11.5,
    color: COLORS.subtle,
    fontWeight: '500',
  },
  deltaRightCol: {
    alignItems: 'flex-end',
    gap: 3,
    flexShrink: 0,
  },
  deltaPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  deltaPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  deltaDetailText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  heatmapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendText: {
    fontSize: 10.5,
    color: COLORS.muted,
    fontWeight: '600',
  },
  legendDot: {
    width: 11,
    height: 11,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
  },
  gridRowsWrap: {
    gap: 5,
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dayLabelCol: {
    width: 30,
  },
  dayLabelText: {
    width: 30,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.muted,
  },
  blocksRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
  },
  blockHeaderLabel: {
    flex: 1,
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
    textAlign: 'center',
  },
  heatCell: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.06)',
  },
  heatCellSelected: {
    borderWidth: 2,
    borderColor: COLORS.ink,
  },
  heatCellText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  heatCellTextLight: {
    color: '#ffffff',
  },
  noSalesNote: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  noSalesText: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
  },
  breakdownBox: {
    backgroundColor: COLORS.primaryTint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#f5c299',
    padding: 12,
    gap: 8,
  },
  breakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  breakdownTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  breakdownTotal: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  hourlyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  hourChip: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hourChipLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  hourChipCount: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ink,
  },
  pressed: {
    opacity: 0.78,
  },
});

