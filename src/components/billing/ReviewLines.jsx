import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatQuantity,
  formatRupees,
  parseDecimalQuantity,
  sanitizeDecimalInput,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

const QTY_DEBOUNCE_MS = 500;

function getUnclearReasonText(reason) {
  switch (reason) {
    case 'not_found':
      return 'Item not found in catalog';
    case 'quantity_missing':
      return 'Quantity missing';
    case 'invalid_quantity':
      return 'Invalid quantity specified';
    case 'unit_not_recognised':
      return 'Unit not recognized';
    case 'no_pack_conversion':
      return 'Pack conversion not available';
    case 'item_not_priced':
      return 'Item has no selling price configured';
    case 'item_inactive':
      return 'Item is inactive';
    default:
      return reason || 'Needs attention';
  }
}

export function QuantityStepper({
  lineKey,
  value,
  onChange,
  registerFlushHandler,
  disabled = false,
  allowStepper = true,
}) {
  const [editState, setEditState] = useState(null);
  const [isFocused, setIsFocused] = useState(false);

  const timerRef = useRef(null);
  const pendingValRef = useRef(null);
  const committedValueRef = useRef(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    committedValueRef.current = value;
    onChangeRef.current = onChange;
  }, [value, onChange]);

  const cancel = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingValRef.current = null;
  }, []);

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const targetVal = pendingValRef.current;
    pendingValRef.current = null;
    if (typeof targetVal !== 'number') {
      return null;
    }
    const res = await onChangeRef.current?.(targetVal);
    if (res?.success === false) {
      setEditState(null);
    }
    return res;
  }, []);

  useEffect(() => {
    if (!registerFlushHandler || !lineKey) return undefined;
    registerFlushHandler(`qty:${lineKey}`, { flush, cancel });
    return () => {
      registerFlushHandler(`qty:${lineKey}`, null);
    };
  }, [cancel, flush, lineKey, registerFlushHandler]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const isLocalActive =
    editState !== null && (isFocused || editState.baseValue === value || editState.pending);
  const displayVal = isLocalActive
    ? editState.text
    : value !== undefined && value !== null && value !== ''
      ? formatQuantity(value)
      : '';

  const scheduleUpdate = (nextNum, nextText) => {
    pendingValRef.current = nextNum;
    setEditState({ baseValue: value, text: nextText, pending: true });
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(async () => {
      timerRef.current = null;
      const targetVal = pendingValRef.current;
      pendingValRef.current = null;
      if (typeof targetVal !== 'number') return;
      try {
        const res = await onChangeRef.current?.(targetVal);
        if (res?.success === false) {
          setEditState(null);
        } else {
          setEditState((prev) => (prev ? { ...prev, pending: false } : null));
        }
      } catch {
        setEditState(null);
      }
    }, QTY_DEBOUNCE_MS);
  };

  const handleStep = (delta) => {
    if (disabled) return;
    const parsed = parseDecimalQuantity(displayVal);
    const base = parsed.valid ? parsed.value : Number(value) || 1;
    let next;
    if (delta > 0) {
      next = Math.min(999999.999, Math.round((base + delta) * 1000) / 1000);
    } else {
      next = Math.max(0.001, Math.round((base + delta) * 1000) / 1000);
      if (base <= 1) return;
    }
    const nextText = formatQuantity(next);
    scheduleUpdate(next, nextText);
  };

  const handleChangeText = (rawText) => {
    const clean = sanitizeDecimalInput(rawText);
    const parsed = parseDecimalQuantity(clean);
    if (parsed.valid) {
      scheduleUpdate(parsed.value, clean);
    } else {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      pendingValRef.current = null;
      setEditState({ baseValue: value, text: clean, pending: false });
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const parsed = parseDecimalQuantity(displayVal);
    if (!parsed.valid) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      pendingValRef.current = null;
      setEditState(null);
      return;
    }
    const normalizedText = formatQuantity(parsed.value);
    if (parsed.value !== Number(committedValueRef.current) || pendingValRef.current !== null) {
      scheduleUpdate(parsed.value, normalizedText);
      flush();
    } else {
      setEditState(null);
    }
  };

  const currentNumeric = Number(displayVal);
  const isMinusDisabled = disabled || Number.isNaN(currentNumeric) || currentNumeric <= 1;
  const isPlusDisabled = disabled || (!Number.isNaN(currentNumeric) && currentNumeric >= 999999.999);

  if (!allowStepper) {
    return (
      <TextInput
        editable={!disabled}
        value={displayVal}
        onChangeText={handleChangeText}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        keyboardType="decimal-pad"
        placeholder="Qty"
        placeholderTextColor={COLORS.subtle}
        style={[styles.singleQtyInput, disabled && styles.disabled]}
      />
    );
  }

  return (
    <View style={styles.stepperWrap}>
      <Pressable
        disabled={isMinusDisabled}
        onPress={() => handleStep(-1)}
        accessibilityLabel="Decrease quantity"
        style={({ pressed }) => [
          styles.stepBtn,
          isMinusDisabled && styles.stepBtnDisabled,
          pressed && !isMinusDisabled && styles.pressed,
        ]}
      >
        <Ionicons
          name="remove"
          size={17}
          color={isMinusDisabled ? COLORS.subtle : COLORS.text}
        />
      </Pressable>

      <TextInput
        editable={!disabled}
        value={displayVal}
        onChangeText={handleChangeText}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        keyboardType="decimal-pad"
        accessibilityLabel="Item quantity"
        style={[styles.qtyInput, disabled && styles.disabled]}
      />

      <Pressable
        disabled={isPlusDisabled}
        onPress={() => handleStep(1)}
        accessibilityLabel="Increase quantity"
        style={({ pressed }) => [
          styles.stepBtn,
          isPlusDisabled && styles.stepBtnDisabled,
          pressed && !isPlusDisabled && styles.pressed,
        ]}
      >
        <Ionicons
          name="add"
          size={17}
          color={isPlusDisabled ? COLORS.subtle : COLORS.text}
        />
      </Pressable>
    </View>
  );
}

export default function ReviewLines({
  lines = [],
  summary = { lineCount: 0, matchedCount: 0, unclearCount: 0, unitCount: 0 },
  userRole = 'salesman',
  allowNegativeStock = false,
  onUpdateLine,
  onDeleteLine,
  onFocusInput,
  registerFlushHandler,
  flushPendingEdits,
  disabled = false,
}) {
  const isAdmin = userRole === 'admin';
  const unclearLines = lines.filter((l) => l.status === 'unclear');
  const matchedLines = lines.filter((l) => l.status === 'matched');

  const handleUnitChange = async (line, nextUnitType) => {
    if (disabled || !line?.lineId || line.unitType === nextUnitType) return;
    if (typeof flushPendingEdits === 'function') {
      await flushPendingEdits();
    }
    await onUpdateLine?.(line.lineId, { unitType: nextUnitType });
  };

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Review items</Text>
          <View style={styles.chipNeutral}>
            <Text style={styles.chipNeutralText}>{summary.matchedCount || 0} items</Text>
          </View>
          <View style={styles.chipTeal}>
            <Text style={styles.chipTealText}>
              {formatQuantity(summary.unitCount || 0)} units
            </Text>
          </View>
          {unclearLines.length > 0 ? (
            <View style={styles.chipAmber}>
              <Text style={styles.chipAmberText}>{unclearLines.length} unclear</Text>
            </View>
          ) : null}
        </View>

        {typeof onFocusInput === 'function' ? (
          <Pressable
            onPress={onFocusInput}
            style={({ pressed }) => [styles.addMoreBtn, pressed && styles.pressed]}
          >
            <Text style={styles.addMoreText}>+ Add more</Text>
          </Pressable>
        ) : null}
      </View>

      {lines.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="cube-outline" size={26} color={COLORS.subtle} />
          <Text style={styles.emptyTitle}>No items added yet</Text>
          <Text style={styles.emptySubtitle}>
            Type items above or search your catalog to build this bill.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {/* 1. Unclear Lines Prioritized First */}
          {unclearLines.map((line, idx) => (
            <View
              key={line.lineId || `unclear-${idx}`}
              style={styles.unclearRow}
            >
              <View style={styles.unclearHeader}>
                <View style={styles.unclearBadge}>
                  <Ionicons name="warning-outline" size={12} color="#b45309" />
                  <Text style={styles.unclearBadgeText}>
                    {getUnclearReasonText(line.unclearReason)}
                  </Text>
                </View>

                <Pressable
                  disabled={disabled}
                  onPress={() => onDeleteLine?.(line.lineId)}
                  accessibilityLabel="Delete unclear line"
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.deleteBtn,
                    pressed && styles.pressed,
                    disabled && styles.disabled,
                  ]}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.error} />
                </Pressable>
              </View>

              {line.inputText ? (
                <Text style={styles.unclearRaw}>&quot;{line.inputText}&quot;</Text>
              ) : null}

              {Array.isArray(line.suggestions) && line.suggestions.length > 0 ? (
                <View style={styles.suggestionsWrap}>
                  <Text style={styles.suggestionsLabel}>Tap suggestion to match:</Text>
                  <View style={styles.suggestionsList}>
                    {line.suggestions.map((sug) => (
                      <Pressable
                        key={sug.itemId}
                        disabled={disabled}
                        onPress={() => onUpdateLine?.(line.lineId, { itemId: sug.itemId })}
                        style={({ pressed }) => [
                          styles.suggestionChip,
                          pressed && styles.pressed,
                          disabled && styles.disabled,
                        ]}
                      >
                        <Text style={styles.suggestionCode}>{sug.productCode}</Text>
                        <Text style={styles.suggestionName} numberOfLines={1}>
                          {sug.name}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              {line.unclearReason === 'quantity_missing' ? (
                <View style={styles.missingQtyRow}>
                  <Text style={styles.missingQtyLabel}>Enter qty:</Text>
                  <QuantityStepper
                    lineKey={line.lineId}
                    value={line.quantity || ''}
                    onChange={(qty) => onUpdateLine?.(line.lineId, { quantity: qty })}
                    registerFlushHandler={registerFlushHandler}
                    disabled={disabled}
                    allowStepper={Boolean(line.quantity && Number(line.quantity) >= 1)}
                  />
                </View>
              ) : null}
            </View>
          ))}

          {/* 2. Matched Lines */}
          {matchedLines.map((line, idx) => {
            const availableBase = line.stock?.availableBase;
            const isStockUnknown = availableBase === null || availableBase === undefined;
            const isShort = Boolean(line.stock && line.stock.enough === false);
            const activeUnit = line.unitType === 'PACK' ? 'PACK' : 'UNIT';
            const unitDisplay = line.unitLabel || 'Piece';

            return (
              <View
                key={line.lineId || `matched-${idx}`}
                style={[
                  styles.matchedRow,
                  (idx > 0 || unclearLines.length > 0) && styles.matchedDivider,
                ]}
              >
                <View style={styles.matchedTopRow}>
                  <View style={styles.matchedInfo}>
                    <View style={styles.nameLine}>
                      {line.productCode ? (
                        <Text style={styles.productCode}>{line.productCode}</Text>
                      ) : null}
                      <Text style={styles.itemName} numberOfLines={2}>
                        {line.itemName}
                      </Text>
                    </View>

                    {line.specText ? (
                      <Text style={styles.specText}>{line.specText}</Text>
                    ) : null}

                    {line.inputText ? (
                      <Text style={styles.inputSource}>from: {line.inputText}</Text>
                    ) : null}

                    <View style={styles.badgesRow}>
                      {isStockUnknown ? (
                        <View style={styles.stockUnknownChip}>
                          <Text style={styles.stockUnknownText}>Stock unknown</Text>
                        </View>
                      ) : isShort ? (
                        <View
                          style={
                            allowNegativeStock
                              ? styles.stockWarnChipAmber
                              : styles.stockWarnChipRed
                          }
                        >
                          <Text
                            style={
                              allowNegativeStock
                                ? styles.stockWarnTextAmber
                                : styles.stockWarnTextRed
                            }
                          >
                            Only {formatQuantity(availableBase)} left
                            {allowNegativeStock ? ' (neg. stock on)' : ''}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {isAdmin ? (
                    <View style={styles.priceBox}>
                      {line.rate !== undefined ? (
                        <Text style={styles.rateText}>
                          @ {formatRupees(line.rate)}
                        </Text>
                      ) : null}
                      {line.amount !== undefined ? (
                        <Text style={styles.amountText}>
                          {formatRupees(line.amount)}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>

                {/* Controls Row: QuantityStepper, UNIT/PACK toggle, Delete */}
                <View style={styles.controlsRow}>
                  <QuantityStepper
                    lineKey={line.lineId}
                    value={line.quantity}
                    onChange={(newQty) =>
                      onUpdateLine?.(line.lineId, { quantity: newQty })
                    }
                    registerFlushHandler={registerFlushHandler}
                    disabled={disabled}
                  />

                  <View style={styles.unitSwitch}>
                    <Pressable
                      disabled={disabled}
                      onPress={() => handleUnitChange(line, 'UNIT')}
                      accessibilityRole="button"
                      style={[
                        styles.unitBtn,
                        activeUnit === 'UNIT' && styles.unitBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitBtnText,
                          activeUnit === 'UNIT' && styles.unitBtnTextActive,
                        ]}
                      >
                        {unitDisplay}
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={disabled}
                      onPress={() => handleUnitChange(line, 'PACK')}
                      accessibilityRole="button"
                      style={[
                        styles.unitBtn,
                        activeUnit === 'PACK' && styles.unitBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitBtnText,
                          activeUnit === 'PACK' && styles.unitBtnTextActive,
                        ]}
                      >
                        Pack
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    disabled={disabled}
                    onPress={() => onDeleteLine?.(line.lineId)}
                    accessibilityLabel={`Delete ${line.itemName || 'item'}`}
                    style={({ pressed }) => [
                      styles.deleteBtn,
                      pressed && styles.pressed,
                      disabled && styles.disabled,
                    ]}
                  >
                    <Ionicons name="trash-outline" size={17} color={COLORS.error} />
                  </Pressable>
                </View>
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
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  chipNeutral: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chipNeutralText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.text,
  },
  chipTeal: {
    backgroundColor: COLORS.tealSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chipTealText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.teal,
  },
  chipAmber: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chipAmberText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400e',
  },
  addMoreBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  addMoreText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.teal,
  },
  emptyBox: {
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  emptySubtitle: {
    fontSize: 12.5,
    color: COLORS.muted,
    textAlign: 'center',
  },
  list: {
    gap: 0,
  },
  unclearRow: {
    backgroundColor: '#fffbeb',
    borderLeftWidth: 4,
    borderLeftColor: '#f59e0b',
    padding: 13,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#fde68a',
  },
  unclearHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  unclearBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fef3c7',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  unclearBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400e',
  },
  unclearRaw: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  suggestionsWrap: {
    gap: 6,
  },
  suggestionsLabel: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '600',
  },
  suggestionsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  suggestionCode: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.teal,
  },
  suggestionName: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.ink,
    maxWidth: 180,
  },
  missingQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  missingQtyLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  matchedRow: {
    padding: 13,
    gap: 10,
  },
  matchedDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  matchedTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  matchedInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameLine: {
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
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
    flexShrink: 1,
  },
  specText: {
    fontSize: 12,
    color: COLORS.muted,
  },
  inputSource: {
    fontSize: 11,
    color: COLORS.subtle,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  stockUnknownChip: {
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stockUnknownText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  stockWarnChipRed: {
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stockWarnTextRed: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  stockWarnChipAmber: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stockWarnTextAmber: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#b45309',
  },
  priceBox: {
    alignItems: 'flex-end',
    gap: 2,
  },
  rateText: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  amountText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.45,
  },
  qtyInput: {
    width: 58,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  singleQtyInput: {
    width: 72,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  unitSwitch: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 2,
    gap: 2,
  },
  unitBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  unitBtnActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  unitBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  unitBtnTextActive: {
    color: COLORS.teal,
    fontWeight: '700',
  },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});
