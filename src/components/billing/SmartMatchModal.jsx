import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { billingApi } from '../../api/billingApi';
import {
  classifyBillingError,
  formatQuantity,
  formatRupees,
  parseDecimalQuantity,
  sanitizeDecimalInput,
} from '../../utils/billingHelpers';
import { COLORS } from '../../utils/theme';

function buildInitialRows(unresolvedItems = []) {
  return unresolvedItems.map((item, idx) => ({
    rowKey: `${idx}-${item.inputText || item.name || 'item'}`,
    status: item.status === 'multiple' ? 'multiple' : 'none',
    name: item.name || item.rawName || item.inputText || '',
    inputText: item.inputText || item.name || '',
    qtyText: formatQuantity(Number(item.qty) > 0 ? Number(item.qty) : 1),
    unitType: item.unitType === 'PACK' ? 'PACK' : 'UNIT',
    options: Array.isArray(item.options) ? item.options : [],
    selectedItemId: '',
    retryQuery: item.name || item.rawName || '',
    retrying: false,
    retryHint: '',
  }));
}

export default function SmartMatchModal({
  visible,
  unresolvedItems = [],
  userRole = 'salesman',
  onConfirm,
  onClose,
}) {
  const isAdmin = userRole === 'admin';
  const [rows, setRows] = useState(() => buildInitialRows(unresolvedItems));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const updateRow = (rowKey, patch) => {
    setRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? { ...row, ...patch } : row))
    );
  };

  const handleSelectOption = (rowKey, option) => {
    const optId = option.itemId || option.id || option._id;
    const supportsPack = Number(option.unitsPerPack || 1) > 1;
    setSubmitError('');
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        return {
          ...row,
          selectedItemId: optId,
          unitType: supportsPack ? row.unitType : 'UNIT',
        };
      })
    );
  };

  const handleRemoveRow = (rowKey) => {
    setSubmitError('');
    setRows((prev) => prev.filter((row) => row.rowKey !== rowKey));
  };

  const handleRetrySearch = async (row) => {
    const q = String(row.retryQuery || '').trim();
    if (!q || row.retrying) return;
    updateRow(row.rowKey, { retrying: true, retryHint: '' });

    try {
      const res = await billingApi.searchItems(q, 10);
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      if (list.length === 0) {
        updateRow(row.rowKey, {
          retrying: false,
          status: 'none',
          options: [],
          selectedItemId: '',
          retryHint: `No items found matching "${q}".`,
        });
      } else if (list.length === 1) {
        const single = list[0];
        const singleId = single.itemId || single.id || single._id || '';
        const supportsPack = Number(single.unitsPerPack || 1) > 1;
        updateRow(row.rowKey, {
          retrying: false,
          status: 'multiple',
          options: list,
          selectedItemId: singleId,
          unitType: supportsPack ? row.unitType : 'UNIT',
          retryHint: '',
        });
      } else {
        updateRow(row.rowKey, {
          retrying: false,
          status: 'multiple',
          options: list,
          selectedItemId: '',
          retryHint: '',
        });
      }
    } catch (err) {
      const classified = classifyBillingError(err, 'Search failed. Please try again.');
      updateRow(row.rowKey, {
        retrying: false,
        retryHint: classified.message,
      });
    }
  };

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setSubmitError('');

    const multipleRows = rows.filter((r) => r.status === 'multiple');
    const selectedRows = rows.filter((r) => r.status === 'multiple' && r.selectedItemId);

    if (multipleRows.length > 0 && selectedRows.length === 0) {
      setSubmitError('Select at least one item option or remove unresolved rows.');
      return;
    }

    const payloads = [];
    for (const row of selectedRows) {
      const parsedQty = parseDecimalQuantity(row.qtyText);
      if (!parsedQty.valid) {
        setSubmitError(`Invalid quantity for "${row.name}": ${parsedQty.error}`);
        return;
      }
      const picked = row.options.find(
        (opt) => (opt.itemId || opt.id || opt._id) === row.selectedItemId
      );
      const canUsePack = row.unitType === 'PACK' && Number(picked?.unitsPerPack || 1) > 1;
      payloads.push({
        itemId: row.selectedItemId,
        quantity: parsedQty.value,
        unitType: canUsePack ? 'PACK' : 'UNIT',
      });
    }

    setIsSubmitting(true);
    try {
      if (payloads.length > 0 && typeof onConfirm === 'function') {
        await onConfirm(payloads);
      } else {
        onClose?.();
      }
    } catch (err) {
      const classified = classifyBillingError(err, 'Failed to add selected items.');
      setSubmitError(classified.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedCount = rows.filter((r) => r.status === 'multiple' && r.selectedItemId).length;

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!isSubmitting) onClose?.();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Text style={styles.title}>Resolve Unmatched Items</Text>
              <Text style={styles.subtitle}>
                Pick an item match, adjust quantity/unit, or remove lines.
              </Text>
            </View>
            <Pressable
              disabled={isSubmitting}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close smart match modal"
            >
              <Ionicons name="close" size={22} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {submitError ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                <Text style={styles.errorBannerText}>{submitError}</Text>
              </View>
            ) : null}

            {rows.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  All unresolved lines were removed. Tap Close or Confirm & Add.
                </Text>
              </View>
            ) : (
              rows.map((row) => {
                const pickedOption = row.options.find(
                  (o) => (o.itemId || o.id || o._id) === row.selectedItemId
                );
                const supportsPack = Number(pickedOption?.unitsPerPack || 1) > 1;
                const unitLabel = pickedOption?.unitLabel || 'Unit';

                return (
                  <View
                    key={row.rowKey}
                    style={[
                      styles.rowCard,
                      row.status === 'none' ? styles.rowCardNone : styles.rowCardMulti,
                    ]}
                  >
                    <View style={styles.rowHeader}>
                      <View style={styles.rowBadgeGroup}>
                        <View style={styles.rawInputTag}>
                          <Text style={styles.rawInputText} numberOfLines={2}>
                            {row.inputText || row.name}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.matchCountTag,
                            row.status === 'multiple'
                              ? styles.matchMultiTag
                              : styles.matchNoneTag,
                          ]}
                        >
                          <Text
                            style={[
                              styles.matchCountText,
                              row.status === 'multiple'
                                ? styles.matchMultiText
                                : styles.matchNoneText,
                            ]}
                          >
                            {row.status === 'multiple'
                              ? `${row.options.length} ${row.options.length === 1 ? 'match' : 'matches'}`
                              : 'Not found'}
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        disabled={isSubmitting}
                        onPress={() => handleRemoveRow(row.rowKey)}
                        style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                      >
                        <Ionicons name="trash-outline" size={14} color={COLORS.error} />
                        <Text style={styles.removeBtnText}>Remove</Text>
                      </Pressable>
                    </View>

                    {row.status === 'multiple' ? (
                      <>
                        {/* Qty & Unit Controls */}
                        <View style={styles.qtyUnitRow}>
                          <View style={styles.qtyInputGroup}>
                            <Text style={styles.smallLabel}>Qty</Text>
                            <TextInput
                              editable={!isSubmitting}
                              value={row.qtyText}
                              onChangeText={(txt) =>
                                updateRow(row.rowKey, { qtyText: sanitizeDecimalInput(txt) })
                              }
                              keyboardType="decimal-pad"
                              style={styles.qtyInput}
                            />
                          </View>

                          <View style={styles.unitPills}>
                            <Pressable
                              disabled={isSubmitting}
                              onPress={() => updateRow(row.rowKey, { unitType: 'UNIT' })}
                              style={[
                                styles.unitPill,
                                row.unitType === 'UNIT' && styles.unitPillActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.unitPillText,
                                  row.unitType === 'UNIT' && styles.unitPillTextActive,
                                ]}
                              >
                                {unitLabel}
                              </Text>
                            </Pressable>

                            {supportsPack ? (
                              <Pressable
                                disabled={isSubmitting}
                                onPress={() => updateRow(row.rowKey, { unitType: 'PACK' })}
                                style={[
                                  styles.unitPill,
                                  row.unitType === 'PACK' && styles.unitPillActive,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.unitPillText,
                                    row.unitType === 'PACK' && styles.unitPillTextActive,
                                  ]}
                                >
                                  Pack ({pickedOption.unitsPerPack})
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>

                        {/* Candidate List */}
                        <View style={styles.optionsList}>
                          {row.options.map((opt) => {
                            const optId = opt.itemId || opt.id || opt._id;
                            const isSelected = row.selectedItemId === optId;
                            const rawStock =
                              opt.availableQty !== undefined
                                ? opt.availableQty
                                : opt.stock?.availableBase;
                            const hasStock =
                              rawStock !== null &&
                              rawStock !== undefined &&
                              !Number.isNaN(Number(rawStock));
                            const stockNum = hasStock ? Number(rawStock) : null;

                            return (
                              <Pressable
                                key={optId}
                                disabled={isSubmitting}
                                onPress={() => handleSelectOption(row.rowKey, opt)}
                                style={[
                                  styles.optionCard,
                                  isSelected && styles.optionCardSelected,
                                ]}
                              >
                                <View style={styles.optionTop}>
                                  <View style={styles.optionTextWrap}>
                                    <View style={styles.optionCodeRow}>
                                      <Text style={styles.optionCode}>{opt.productCode}</Text>
                                      {opt.specText ? (
                                        <Text style={styles.optionSpec} numberOfLines={1}>
                                          • {opt.specText}
                                        </Text>
                                      ) : null}
                                    </View>
                                    <Text style={styles.optionName}>{opt.name}</Text>
                                  </View>

                                  <Ionicons
                                    name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                                    size={19}
                                    color={isSelected ? COLORS.teal : COLORS.subtle}
                                  />
                                </View>

                                <View style={styles.optionFooter}>
                                  <Text style={styles.optionStock}>
                                    {!hasStock
                                      ? 'Stock unknown'
                                      : stockNum <= 0
                                        ? 'Out of stock'
                                        : `In stock (${formatQuantity(stockNum)})`}
                                    {Number(opt.unitsPerPack || 1) > 1
                                      ? ` • ${opt.unitsPerPack}/pack`
                                      : ''}
                                  </Text>

                                  {isAdmin && opt.rate !== undefined ? (
                                    <Text style={styles.optionPrice}>
                                      {formatRupees(opt.rate)}
                                    </Text>
                                  ) : null}
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      </>
                    ) : (
                      <View style={styles.noneBody}>
                        <Text style={styles.noneError}>
                          Item not found. Edit query to try again or remove this line.
                        </Text>

                        <View style={styles.retryRow}>
                          <TextInput
                            editable={!isSubmitting && !row.retrying}
                            value={row.retryQuery}
                            onChangeText={(txt) =>
                              updateRow(row.rowKey, { retryQuery: txt })
                            }
                            placeholder="Item name or code..."
                            placeholderTextColor={COLORS.subtle}
                            style={styles.retryInput}
                            returnKeyType="search"
                            onSubmitEditing={() => handleRetrySearch(row)}
                          />
                          <Pressable
                            disabled={!String(row.retryQuery || '').trim() || row.retrying}
                            onPress={() => handleRetrySearch(row)}
                            style={({ pressed }) => [
                              styles.retryBtn,
                              pressed && styles.pressed,
                              (!String(row.retryQuery || '').trim() || row.retrying) &&
                                styles.disabled,
                            ]}
                          >
                            {row.retrying ? (
                              <ActivityIndicator size="small" color={COLORS.teal} />
                            ) : (
                              <Text style={styles.retryBtnText}>Search</Text>
                            )}
                          </Pressable>
                        </View>

                        {row.retryHint ? (
                          <Text style={styles.retryHint}>{row.retryHint}</Text>
                        ) : null}
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Text style={styles.selectedCountText}>
              {selectedCount} {selectedCount === 1 ? 'item' : 'items'} selected
            </Text>

            <View style={styles.footerBtns}>
              <Pressable
                disabled={isSubmitting}
                onPress={onClose}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>

              <Pressable
                disabled={isSubmitting}
                onPress={handleConfirm}
                style={({ pressed }) => [
                  styles.confirmBtn,
                  pressed && styles.pressed,
                  isSubmitting && styles.disabled,
                ]}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.confirmBtnText}>Confirm & Add</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '90%',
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
  headerTitleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 12,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 12,
    padding: 10,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  emptyBox: {
    padding: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
  },
  rowCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  rowCardMulti: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
  },
  rowCardNone: {
    backgroundColor: '#fff7f7',
    borderColor: COLORS.errorBorder,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowBadgeGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  rawInputTag: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rawInputText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
  },
  matchCountTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  matchMultiTag: {
    backgroundColor: '#fef3c7',
  },
  matchNoneTag: {
    backgroundColor: '#fee2e2',
  },
  matchCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  matchMultiText: {
    color: '#92400e',
  },
  matchNoneText: {
    color: COLORS.error,
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  removeBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  qtyUnitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  qtyInputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  qtyInput: {
    width: 72,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  unitPills: {
    flexDirection: 'row',
    gap: 6,
  },
  unitPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  unitPillActive: {
    backgroundColor: COLORS.tealSoft,
    borderColor: COLORS.teal,
  },
  unitPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  unitPillTextActive: {
    color: COLORS.teal,
    fontWeight: '700',
  },
  optionsList: {
    gap: 8,
  },
  optionCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 10,
    gap: 5,
  },
  optionCardSelected: {
    backgroundColor: COLORS.tealSoft,
    borderColor: COLORS.teal,
  },
  optionTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  optionCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  optionCode: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.teal,
  },
  optionSpec: {
    fontSize: 11.5,
    color: COLORS.muted,
    flexShrink: 1,
  },
  optionName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  optionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionStock: {
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  optionPrice: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  noneBody: {
    gap: 8,
  },
  noneError: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.error,
  },
  retryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  retryInput: {
    flex: 1,
    height: 38,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 9,
    paddingHorizontal: 10,
    fontSize: 13,
    color: COLORS.ink,
  },
  retryBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.teal,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.teal,
  },
  retryHint: {
    fontSize: 11.5,
    color: COLORS.error,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  selectedCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  footerBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  confirmBtn: {
    minWidth: 124,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.5,
  },
});

