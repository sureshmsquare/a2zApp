import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { billingApi } from '../../api/billingApi';
import {
  classifyBillingError,
  formatQuantity,
  formatRupees,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

const ITEM_SEARCH_DEBOUNCE_MS = 250;

export default function ItemFinder({
  onAddItem,
  userRole = 'salesman',
  disabled = false,
  lowStockLimit = 5,
}) {
  const isAdmin = userRole === 'admin';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [addingItemId, setAddingItemId] = useState(null);
  const [addedFeedbackId, setAddedFeedbackId] = useState(null);

  const debounceRef = useRef(null);
  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const handleQueryChange = (text) => {
    setQuery(text);
    setSearchError('');

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    const trimmed = String(text || '').trim();
    if (!trimmed || disabled) {
      requestSeqRef.current += 1;
      setResults([]);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    setLoading(true);
    const seq = ++requestSeqRef.current;

    debounceRef.current = setTimeout(async () => {
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      abortControllerRef.current = controller;

      try {
        const res = await billingApi.searchItems(
          trimmed,
          10,
          controller ? { signal: controller.signal } : {}
        );
        if (seq !== requestSeqRef.current) return;
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        setResults(list);
        setHasSearched(true);
        setSearchError('');
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        const classified = classifyBillingError(err, 'Failed to search catalog.');
        if (classified.isCanceled) return;
        setResults([]);
        setHasSearched(true);
        setSearchError(classified.message);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, ITEM_SEARCH_DEBOUNCE_MS);
  };

  const handleAdd = async (item) => {
    if (!item || disabled || addingItemId) return;
    const resolvedItemId = item.itemId || item.id || item._id;
    if (!resolvedItemId || typeof onAddItem !== 'function') return;

    setAddingItemId(resolvedItemId);
    try {
      const res = await onAddItem({
        itemId: resolvedItemId,
        quantity: 1,
        unitType: 'UNIT',
      });
      if (res?.success !== false) {
        setAddedFeedbackId(resolvedItemId);
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = setTimeout(() => {
          setAddedFeedbackId(null);
        }, 1200);
      }
    } finally {
      setAddingItemId(null);
    }
  };

  const cleanQuery = query.trim();

  return (
    <View style={styles.container}>
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={17} color={COLORS.subtle} />
        <TextInput
          value={query}
          editable={!disabled}
          onChangeText={handleQueryChange}
          placeholder="Search product code, name, or spec..."
          placeholderTextColor={COLORS.subtle}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
        />
        {loading ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : query.length > 0 ? (
          <Pressable
            onPress={() => handleQueryChange('')}
            hitSlop={8}
            accessibilityLabel="Clear item search"
          >
            <Ionicons name="close-circle" size={17} color={COLORS.subtle} />
          </Pressable>
        ) : null}
      </View>

      {searchError ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
          <Text style={styles.errorText}>{searchError}</Text>
        </View>
      ) : null}

      {results.length > 0 ? (
        <View style={styles.resultsCard}>
          {results.map((item, idx) => {
            const itemId = item.itemId || item.id || item._id;
            const rawQty =
              item.availableQty !== undefined ? item.availableQty : item.stock?.availableBase;
            const isUnknown =
              rawQty === null || rawQty === undefined || Number.isNaN(Number(rawQty));
            const stockQty = !isUnknown ? Number(rawQty) : null;
            const isOutOfStock = !isUnknown && stockQty <= 0;
            const isLow = !isUnknown && stockQty > 0 && stockQty <= lowStockLimit;
            const isBusy = addingItemId === itemId;
            const isRecentlyAdded = addedFeedbackId === itemId;
            const packCount = Number(item.unitsPerPack || item.packConfig?.packQuantity || 1);

            return (
              <Pressable
                key={itemId || idx}
                disabled={disabled || isBusy}
                onPress={() => handleAdd(item)}
                style={({ pressed }) => [
                  styles.resultRow,
                  idx > 0 && styles.resultDivider,
                  pressed && !disabled && styles.resultPressed,
                ]}
              >
                <View style={styles.itemMeta}>
                  <View style={styles.titleLine}>
                    {item.productCode ? (
                      <Text style={styles.productCode}>{item.productCode}</Text>
                    ) : null}
                    <Text style={styles.itemName} numberOfLines={2}>
                      {item.name}
                    </Text>
                  </View>

                  {item.specText ? (
                    <Text style={styles.specText} numberOfLines={1}>
                      {item.specText}
                    </Text>
                  ) : null}

                  <View style={styles.metaFooter}>
                    <Text style={styles.unitInfo} numberOfLines={1}>
                      {item.unitLabel || item.primaryUnit || 'PCS'}
                      {packCount > 1 ? ` (${packCount}/pack)` : ''}
                      {isAdmin && item.rate !== undefined ? ` • ${formatRupees(item.rate)}` : ''}
                    </Text>

                    <View
                      style={[
                        styles.stockPill,
                        isUnknown
                          ? styles.stockUnknown
                          : isOutOfStock
                            ? styles.stockOut
                            : isLow
                              ? styles.stockLow
                              : styles.stockOk,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stockPillText,
                          isUnknown
                            ? styles.stockUnknownText
                            : isOutOfStock
                              ? styles.stockOutText
                              : isLow
                                ? styles.stockLowText
                                : styles.stockOkText,
                        ]}
                      >
                        {isUnknown
                          ? 'Stock unknown'
                          : isOutOfStock
                            ? 'Out of stock'
                            : isLow
                              ? `Only ${formatQuantity(stockQty)} left`
                              : `In stock (${formatQuantity(stockQty)})`}
                      </Text>
                    </View>
                  </View>
                </View>

                <Pressable
                  disabled={disabled || isBusy}
                  onPress={() => handleAdd(item)}
                  style={({ pressed }) => [
                    styles.addBtn,
                    isRecentlyAdded && styles.addBtnAdded,
                    pressed && styles.pressed,
                    disabled && styles.disabled,
                  ]}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : isRecentlyAdded ? (
                    <>
                      <Ionicons name="checkmark" size={14} color="#ffffff" />
                      <Text style={styles.addBtnText}>Added</Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="add" size={15} color="#ffffff" />
                      <Text style={styles.addBtnText}>Add</Text>
                    </>
                  )}
                </Pressable>
              </Pressable>
            );
          })}
        </View>
      ) : cleanQuery.length >= 2 && hasSearched && !loading && !searchError ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>
            No items found matching &quot;{cleanQuery}&quot;.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 9,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  resultsCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resultDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  resultPressed: {
    backgroundColor: COLORS.primaryTint,
  },
  itemMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  productCode: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.teal,
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
    flexShrink: 1,
  },
  specText: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  unitInfo: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  stockPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  stockUnknown: {
    backgroundColor: '#f1f5f9',
    borderColor: COLORS.border,
  },
  stockOut: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  stockLow: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
  },
  stockOk: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
  },
  stockPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  stockUnknownText: { color: COLORS.muted },
  stockOutText: { color: COLORS.error },
  stockLowText: { color: '#b45309' },
  stockOkText: { color: COLORS.success },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 72,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: COLORS.teal,
  },
  addBtnAdded: {
    backgroundColor: COLORS.success,
  },
  addBtnText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyBox: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.5,
  },
});

