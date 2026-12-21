import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatQuantity } from '../../utils/billingHelpers';
import {
  formatInr,
  formatMarginOrDash,
  toFiniteNumberOrNull,
} from '../../utils/reportHelpers';
import { COLORS } from '../../utils/theme';

export default function ReportsProductsTab({
  topProducts = [],
  fullTotals = null,
  isAdmin = false,
  loading = false,
}) {
  const [expandedKey, setExpandedKey] = useState(null);
  const products = Array.isArray(topProducts) ? topProducts : [];
  const totalProductCount = toFiniteNumberOrNull(fullTotals?.productCount);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Top products by net sales (excl. GST)</Text>
          <Text style={styles.subtitle}>
            Ranked by net sales excl. GST — tap any item to inspect margin details
          </Text>
        </View>
        <Text style={styles.countText}>
          {totalProductCount !== null && totalProductCount > products.length
            ? `Top ${products.length} of ${totalProductCount}`
            : `${products.length} ${products.length === 1 ? 'product' : 'products'}`}
        </Text>
      </View>

      {products.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="cube-outline" size={28} color={COLORS.subtle} />
          <Text style={styles.emptyTitle}>
            {loading ? 'Loading top products...' : 'No product sales found'}
          </Text>
          <Text style={styles.emptySubtitle}>
            Posted bills within this date range will appear here.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {products.map((item, idx) => {
            const rowKey = `${item.itemId || 'sku'}:${item.productCode || ''}:${
              item.productName || ''
            }:${idx}`;
            const isExpanded = expandedKey === rowKey;
            const profitNum = toFiniteNumberOrNull(item.profit);
            const marginNum = toFiniteNumberOrNull(item.margin);
            const canShowProfitMargin =
              isAdmin && profitNum !== null && marginNum !== null;

            return (
              <View
                key={rowKey}
                style={[styles.rowWrap, idx > 0 && styles.rowDivider]}
              >
                <Pressable
                  onPress={() =>
                    setExpandedKey((prev) => (prev === rowKey ? null : rowKey))
                  }
                  accessibilityLabel={`Inspect ${item.productName || 'product'}`}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                >
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>#{idx + 1}</Text>
                  </View>

                  <View style={styles.nameCol}>
                    <Text style={styles.productName} numberOfLines={2}>
                      {item.productName || 'Unknown Item'}
                    </Text>
                    <Text style={styles.metaText} numberOfLines={1}>
                      {[
                        item.productCode || null,
                        `Qty ${formatQuantity(item.qty)}`,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>

                  <View style={styles.amountCol}>
                    <Text style={styles.netSales}>{formatInr(item.netSales)}</Text>
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={COLORS.muted}
                    />
                  </View>
                </Pressable>

                {isExpanded ? (
                  <View style={styles.expandedStrip}>
                    {!isAdmin ? (
                      <Text style={styles.restrictedText}>
                        Cost-based profit and margin are restricted to Admin access.
                      </Text>
                    ) : canShowProfitMargin ? (
                      <>
                        <View style={styles.detailCell}>
                          <Text style={styles.detailLabel}>Profit</Text>
                          <Text
                            style={[
                              styles.detailValue,
                              profitNum < 0 && { color: COLORS.error },
                            ]}
                          >
                            {formatInr(profitNum)}
                          </Text>
                        </View>

                        <View style={styles.detailCell}>
                          <Text style={styles.detailLabel}>Margin</Text>
                          <View
                            style={[
                              styles.marginPill,
                              marginNum < 0
                                ? styles.marginNegative
                                : styles.marginPositive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.marginText,
                                marginNum < 0
                                  ? { color: COLORS.error }
                                  : { color: COLORS.primaryDark },
                              ]}
                            >
                              {formatMarginOrDash(marginNum)}
                            </Text>
                          </View>
                        </View>
                      </>
                    ) : (
                      <Text style={styles.restrictedText}>
                        {item.costDataComplete === false
                          ? 'Profit and margin unavailable — missing or unverified historical cost.'
                          : 'Profit and margin unavailable for this item.'}
                      </Text>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  countText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
  },
  list: {
    gap: 2,
  },
  rowWrap: {
    paddingVertical: 4,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  rowMain: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rankText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  nameCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  productName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  metaText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  amountCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  netSales: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
  },
  expandedStrip: {
    marginLeft: 40,
    marginBottom: 6,
    backgroundColor: COLORS.background,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailCell: {
    gap: 2,
  },
  detailLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.muted,
    textTransform: 'uppercase',
  },
  detailValue: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  marginPill: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  marginPositive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: '#f5c299',
  },
  marginNegative: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  marginText: {
    fontSize: 12,
    fontWeight: '800',
  },
  restrictedText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.78,
  },
});

