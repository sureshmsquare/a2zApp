import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import {
  averageBillGrowthPercentExact,
  buildMetricComparison,
  CATEGORY_COLORS,
  computeAverageBillPaise,
  formatBillCount,
  formatInr,
  formatInrFromPaise,
  formatMarginOrDash,
  formatRangeDisplay,
  formatShortDate,
  pickVisibleDateTicks,
  resolvePaise,
  toFiniteNumberOrNull,
} from '../../utils/reportHelpers';
import { COLORS } from '../../utils/theme';

const CHART_HEIGHT = 148;
const CHART_PAD_X = 10;
const CHART_PAD_TOP = 14;
const CHART_PAD_BOTTOM = 12;

export default function ReportsOverviewTab({
  report,
  rangeSelection,
  loading = false,
}) {
  const [chartWidth, setChartWidth] = useState(280);
  const [selectedTouch, setSelectedTouch] = useState(null); // { scopeKey, index }

  const kpis = report?.kpis || {};
  const previousKpis = kpis.previous || {};
  const revenueByDay = Array.isArray(report?.revenueByDay) ? report.revenueByDay : [];
  const warnings = Array.isArray(report?.dataQuality?.warnings)
    ? report.dataQuality.warnings
    : [];
  const rawByCategory = Array.isArray(report?.byCategory) ? report.byCategory : [];
  const byCategory = rawByCategory
    .slice()
    .sort((a, b) => {
      const aVal = toFiniteNumberOrNull(a?.netSales ?? a?.revenue);
      const bVal = toFiniteNumberOrNull(b?.netSales ?? b?.revenue);
      if (aVal === null && bVal === null) return 0;
      if (aVal === null) return 1;
      if (bVal === null) return -1;
      return bVal - aVal;
    });

  const scopeKey = `${report?.range?.startDate || rangeSelection?.preset || ''}:${
    report?.range?.endDate || ''
  }:${revenueByDay.length}`;

  const activePointIndex =
    selectedTouch &&
    selectedTouch.scopeKey === scopeKey &&
    selectedTouch.index >= 0 &&
    selectedTouch.index < revenueByDay.length
      ? selectedTouch.index
      : null;

  const activePoint =
    activePointIndex !== null ? revenueByDay[activePointIndex] : null;

  // Compute all KPI comparisons from finite, unrounded, same-unit paise / count values.
  // Never rely on backend zero-base 100% pctChange fallbacks or coerce missing values to 0.
  const currBilledPaise = loading
    ? null
    : resolvePaise(kpis.totalBilledPaise, kpis.totalBilled ?? kpis.totalRevenue);
  const prevBilledPaise = loading
    ? null
    : resolvePaise(
        previousKpis.totalBilledPaise,
        previousKpis.totalBilled ?? previousKpis.totalRevenue
      );
  const currNetSalesPaise = loading
    ? null
    : resolvePaise(kpis.netSalesPaise, kpis.netSales);
  const prevNetSalesPaise = loading
    ? null
    : resolvePaise(previousKpis.netSalesPaise, previousKpis.netSales);
  const currProfitPaise = loading
    ? null
    : resolvePaise(kpis.grossProfitPaise, kpis.grossProfit);
  const prevProfitPaise = loading
    ? null
    : resolvePaise(previousKpis.grossProfitPaise, previousKpis.grossProfit);
  const currGrossMargin = loading ? null : toFiniteNumberOrNull(kpis.grossMargin);

  const currBillsRaw = loading ? null : toFiniteNumberOrNull(kpis.totalBills);
  const prevBillsRaw = loading ? null : toFiniteNumberOrNull(previousKpis.totalBills);
  const currBills = currBillsRaw !== null && currBillsRaw >= 0 ? currBillsRaw : null;
  const prevBills = prevBillsRaw !== null && prevBillsRaw >= 0 ? prevBillsRaw : null;

  const currAvgPaise = computeAverageBillPaise(currBilledPaise, currBills);
  const prevAvgPaise = computeAverageBillPaise(prevBilledPaise, prevBills);

  const billedDelta = buildMetricComparison(currBilledPaise, prevBilledPaise, {
    unit: 'money',
    unavailable: loading,
  });
  const netSalesDelta = buildMetricComparison(currNetSalesPaise, prevNetSalesPaise, {
    unit: 'money',
    unavailable: loading,
  });
  const profitDelta = buildMetricComparison(currProfitPaise, prevProfitPaise, {
    unit: 'money',
    unavailable: loading,
  });
  const billsDelta = buildMetricComparison(currBills, prevBills, {
    unit: 'count',
    unavailable: loading,
  });
  const avgDelta = buildMetricComparison(currAvgPaise, prevAvgPaise, {
    unit: 'money',
    unavailable: loading,
    exactPercent: averageBillGrowthPercentExact(
      currBilledPaise,
      currBills,
      prevBilledPaise,
      prevBills
    ),
  });

  // Build SVG coordinates retaining every single daily observation
  const count = revenueByDay.length;
  const maxRevenue = revenueByDay.reduce(
    (max, item) => Math.max(max, Number(item?.revenue || 0)),
    0
  );
  const innerWidth = Math.max(40, chartWidth - CHART_PAD_X * 2);
  const innerHeight = Math.max(40, CHART_HEIGHT - CHART_PAD_TOP - CHART_PAD_BOTTOM);
  const baseY = CHART_PAD_TOP + innerHeight;

  const points = revenueByDay.map((entry, idx) => {
    const val = Math.max(0, Number(entry?.revenue || 0));
    const x =
      count <= 1
        ? CHART_PAD_X + innerWidth / 2
        : CHART_PAD_X + (idx / (count - 1)) * innerWidth;
    const y =
      maxRevenue > 0
        ? CHART_PAD_TOP + (1 - val / maxRevenue) * innerHeight
        : baseY;
    return {
      index: idx,
      date: entry?.date || '',
      revenue: Number(entry?.revenue || 0),
      x,
      y,
    };
  });

  const linePath =
    points.length === 1
      ? `M ${CHART_PAD_X} ${points[0].y} L ${CHART_PAD_X + innerWidth} ${points[0].y}`
      : points
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');

  const areaPath =
    points.length === 1
      ? `M ${CHART_PAD_X} ${baseY} L ${CHART_PAD_X} ${points[0].y} L ${CHART_PAD_X + innerWidth} ${points[0].y} L ${CHART_PAD_X + innerWidth} ${baseY} Z`
      : points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
        : '';

  const visibleTicks = pickVisibleDateTicks(revenueByDay);

  const handleChartTouch = (event) => {
    if (points.length === 0) return;
    const rawX = Number(event?.nativeEvent?.locationX ?? 0);
    if (points.length === 1) {
      setSelectedTouch({ scopeKey, index: 0 });
      return;
    }
    const clampedX = Math.max(CHART_PAD_X, Math.min(chartWidth - CHART_PAD_X, rawX));
    const ratio = (clampedX - CHART_PAD_X) / Math.max(1, innerWidth);
    const nearestIdx = Math.max(
      0,
      Math.min(points.length - 1, Math.round(ratio * (points.length - 1)))
    );
    setSelectedTouch({ scopeKey, index: nearestIdx });
  };

  const renderDeltaChip = (delta, darkBg = false) => {
    const color = darkBg
      ? '#ffffff'
      : delta.sign === 'up'
        ? COLORS.success
        : delta.sign === 'down'
          ? COLORS.error
          : COLORS.muted;
    const bg = darkBg
      ? 'rgba(255,255,255,0.18)'
      : delta.sign === 'up'
        ? COLORS.successBg
        : delta.sign === 'down'
          ? COLORS.errorBg
          : '#f1f5f9';
    return (
      <View style={darkBg ? styles.deltaStackRight : styles.deltaStackLeft}>
        <View style={[styles.deltaBadge, { backgroundColor: bg }]}>
          <Text style={[styles.deltaBadgeText, { color }]}>{delta.arrowLabel}</Text>
        </View>
        {delta.detailText ? (
          <Text
            style={darkBg ? styles.heroDeltaDetail : styles.deltaDetail}
            numberOfLines={1}
          >
            {delta.detailText}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Admin Data-Quality Warning Card */}
      {!loading && warnings.length > 0 ? (
        <View style={styles.warningCard} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={18} color="#b45309" />
          <View style={styles.warningTextCol}>
            <Text style={styles.warningTitle}>Data quality notice</Text>
            {warnings.map((msg, idx) => (
              <Text key={idx} style={styles.warningBody}>
                {msg}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      {/* 1. Full-width Orange Gradient Hero Card with Daily Total Billed Line */}
      <View style={styles.heroCard}>
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="heroBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#f79238" />
              <Stop offset="55%" stopColor="#ed7922" />
              <Stop offset="100%" stopColor="#cf5e0e" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill="url(#heroBgGrad)" />
        </Svg>

        <View style={styles.heroHeaderRow}>
          <View style={styles.heroTitleCol}>
            <Text style={styles.heroEyebrow}>Total billed (incl. GST)</Text>
            <Text
              style={styles.heroAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
            >
              {formatInrFromPaise(currBilledPaise)}
            </Text>
          </View>

          <View style={styles.heroDeltaCol}>
            {renderDeltaChip(billedDelta, true)}
            <Text style={styles.heroCompareCaption} numberOfLines={1}>
              {formatRangeDisplay(rangeSelection, report?.range)}
            </Text>
          </View>
        </View>

        {/* Interactive Point Readout Pill */}
        <View style={styles.scrubStrip}>
          {activePoint ? (
            <View style={styles.scrubActivePill}>
              <Text style={styles.scrubActiveDate}>
                {formatShortDate(activePoint.date)} ({activePoint.date})
              </Text>
              <Text style={styles.scrubActiveAmount}>
                {formatInr(activePoint.revenue)}
              </Text>
              <Pressable
                onPress={() => setSelectedTouch(null)}
                hitSlop={8}
                accessibilityLabel="Clear chart point selection"
              >
                <Ionicons name="close-circle" size={16} color="#fff7ed" />
              </Pressable>
            </View>
          ) : (
            <Text style={styles.scrubHint}>
              {points.length > 0
                ? `Tap or drag chart (${points.length}d) for daily total billed`
                : 'No daily billed points'}
            </Text>
          )}
        </View>

        {/* SVG Chart Area */}
        {points.length > 0 ? (
          <View
            style={styles.chartTouchWrap}
            onLayout={(e) => {
              const w = Math.round(e.nativeEvent.layout.width);
              if (w > 40 && w !== chartWidth) {
                setChartWidth(w);
              }
            }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={handleChartTouch}
            onResponderMove={handleChartTouch}
          >
            <Svg width={chartWidth} height={CHART_HEIGHT}>
              <Defs>
                <LinearGradient id="areaWhiteFill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
                  <Stop offset="100%" stopColor="#ffffff" stopOpacity="0.02" />
                </LinearGradient>
              </Defs>

              {/* Subtle horizontal guides */}
              <Line
                x1={CHART_PAD_X}
                y1={CHART_PAD_TOP}
                x2={chartWidth - CHART_PAD_X}
                y2={CHART_PAD_TOP}
                stroke="rgba(255,255,255,0.16)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <Line
                x1={CHART_PAD_X}
                y1={CHART_PAD_TOP + innerHeight / 2}
                x2={chartWidth - CHART_PAD_X}
                y2={CHART_PAD_TOP + innerHeight / 2}
                stroke="rgba(255,255,255,0.16)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <Line
                x1={CHART_PAD_X}
                y1={baseY}
                x2={chartWidth - CHART_PAD_X}
                y2={baseY}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth={1}
              />

              {areaPath ? <Path d={areaPath} fill="url(#areaWhiteFill)" /> : null}
              {linePath ? (
                <Path
                  d={linePath}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}

              {/* Single-day dot or active selected point marker */}
              {points.length === 1 ? (
                <Circle
                  cx={points[0].x}
                  cy={points[0].y}
                  r={5}
                  fill="#ffffff"
                  stroke="#ed7922"
                  strokeWidth={2}
                />
              ) : null}

              {activePointIndex !== null && points[activePointIndex] ? (
                <>
                  <Line
                    x1={points[activePointIndex].x}
                    y1={CHART_PAD_TOP}
                    x2={points[activePointIndex].x}
                    y2={baseY}
                    stroke="rgba(255,255,255,0.65)"
                    strokeWidth={1.2}
                    strokeDasharray="3 3"
                  />
                  <Circle
                    cx={points[activePointIndex].x}
                    cy={points[activePointIndex].y}
                    r={6}
                    fill="#ffffff"
                    stroke="#d46010"
                    strokeWidth={2.5}
                  />
                </>
              ) : null}
            </Svg>

            {/* Max 4 date axis labels */}
            {visibleTicks.length > 0 ? (
              <View style={styles.axisRow}>
                {visibleTicks.map((tick) => (
                  <Text
                    key={`${tick.index}-${tick.date}`}
                    style={styles.axisLabel}
                    numberOfLines={1}
                  >
                    {tick.label}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.emptyChartBox}>
            <Text style={styles.emptyChartText}>
              No revenue data available for this period.
            </Text>
          </View>
        )}
      </View>

      {/* 2. White KPI Card: Net sales (excl. GST), Gross profit, Bills, Average bill */}
      <View style={styles.kpiStripCard}>
        <View style={styles.kpiCellHalf}>
          <Text style={styles.kpiLabel}>Net sales (excl. GST)</Text>
          <Text
            style={styles.kpiValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formatInrFromPaise(currNetSalesPaise)}
          </Text>
          <View style={styles.kpiDeltaRow}>{renderDeltaChip(netSalesDelta)}</View>
        </View>

        <View style={styles.kpiCellHalf}>
          <Text style={styles.kpiLabel}>
            Gross profit{currGrossMargin !== null ? ` (${formatMarginOrDash(currGrossMargin)})` : ''}
          </Text>
          <Text
            style={styles.kpiValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formatInrFromPaise(currProfitPaise)}
          </Text>
          <View style={styles.kpiDeltaRow}>{renderDeltaChip(profitDelta)}</View>
        </View>

        <View style={styles.kpiCellHalf}>
          <Text style={styles.kpiLabel}>Bills</Text>
          <Text
            style={styles.kpiValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatBillCount(currBills)}
          </Text>
          <View style={styles.kpiDeltaRow}>{renderDeltaChip(billsDelta)}</View>
        </View>

        <View style={styles.kpiCellHalf}>
          <Text style={styles.kpiLabel}>Average bill</Text>
          <Text
            style={styles.kpiValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formatInrFromPaise(currAvgPaise)}
          </Text>
          <View style={styles.kpiDeltaRow}>{renderDeltaChip(avgDelta)}</View>
        </View>
      </View>

      {/* 3. Net Sales by Category (excl. GST): Descending Horizontal Bars */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Net sales by category (excl. GST)</Text>
            <Text style={styles.sectionSubtitle}>
              After discounts, excluding GST &amp; round-off
            </Text>
          </View>
          <Text style={styles.countText}>
            {byCategory.length} {byCategory.length === 1 ? 'category' : 'categories'}
          </Text>
        </View>

        {byCategory.length === 0 ? (
          <View style={styles.emptyCategoryBox}>
            <Ionicons name="pie-chart-outline" size={22} color={COLORS.subtle} />
            <Text style={styles.emptyCategoryText}>
              No category sales in this period.
            </Text>
          </View>
        ) : (
          <View style={styles.categoryList}>
            {byCategory.map((cat, idx) => {
              const rawPct = toFiniteNumberOrNull(cat?.percentage);
              const rawNet = toFiniteNumberOrNull(cat?.netSales ?? cat?.revenue);
              const pct = rawPct !== null ? Math.max(0, rawPct) : 0;
              const rev = rawNet !== null ? rawNet : 0;
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              const barPct = rawNet !== null && rev > 0 ? Math.max(4, Math.min(100, pct)) : 0;

              return (
                <View
                  key={`${cat.categoryName || 'Uncategorized'}-${idx}`}
                  style={[styles.catRow, idx > 0 && styles.catRowDivider]}
                >
                  <View style={styles.catTopRow}>
                    <View style={styles.catNameGroup}>
                      <View style={[styles.catDot, { backgroundColor: color }]} />
                      <Text style={styles.catName} numberOfLines={1}>
                        {cat.categoryName || 'Uncategorized'}
                      </Text>
                    </View>

                    <View style={styles.catMetricsGroup}>
                      <Text style={styles.catPct}>{formatMarginOrDash(rawPct)}</Text>
                      <Text style={styles.catAmount}>{formatInr(rawNet)}</Text>
                    </View>
                  </View>

                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${barPct}%`, backgroundColor: color },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  heroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    padding: 16,
    gap: 10,
    shadowColor: '#c2570b',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroEyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff3e6',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: '#ffffff',
  },
  heroDeltaCol: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
  heroCompareCaption: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffedd5',
  },
  deltaStackLeft: {
    alignItems: 'flex-start',
    gap: 2,
  },
  deltaStackRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  deltaBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  deltaBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  deltaDetail: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.muted,
  },
  heroDeltaDetail: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#ffedd5',
  },
  scrubStrip: {
    minHeight: 28,
    justifyContent: 'center',
  },
  scrubActivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.25)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scrubActiveDate: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#fff7ed',
  },
  scrubActiveAmount: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  scrubHint: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 247, 237, 0.85)',
  },
  chartTouchWrap: {
    width: '100%',
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 4,
  },
  axisLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#ffedd5',
  },
  emptyChartBox: {
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChartText: {
    fontSize: 12,
    color: '#ffedd5',
    fontWeight: '600',
  },
  kpiStripCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  warningCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#fffbeb',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#fde68a',
    padding: 12,
  },
  warningTextCol: {
    flex: 1,
    gap: 3,
  },
  warningTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400e',
  },
  warningBody: {
    fontSize: 11.5,
    color: '#92400e',
    lineHeight: 16,
  },
  kpiCell: {
    flexGrow: 1,
    flexBasis: '29%',
    minWidth: 78,
    gap: 4,
  },
  kpiCellHalf: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 124,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
  },
  kpiValue: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  kpiDeltaRow: {
    marginTop: 1,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
    marginTop: 1,
  },
  countText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
  },
  emptyCategoryBox: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyCategoryText: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  categoryList: {
    gap: 10,
  },
  catRow: {
    gap: 6,
  },
  catRowDivider: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  catTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catNameGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  catDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  catName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    flexShrink: 1,
  },
  catMetricsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  catPct: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  catAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#f1f5f9',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
});

