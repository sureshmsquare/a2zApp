import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { reportsApi } from '../../api/reportsApi';
import { classifyBillingError } from '../../utils/billingHelpers';
import {
  formatInrFromPaise,
  formatMonthDisplay,
  shiftYearMonth,
  TAX_EXPORT_OPTIONS,
} from '../../utils/reportHelpers';
import { exportAndShareTaxCsv } from '../../utils/taxExportShare';
import ReportMonthPickerModal from './ReportMonthPickerModal';
import { COLORS } from '../../utils/theme';

export default function ReportsTaxTab({
  selectedMonth,
  onChangeMonth,
  isAdmin = false,
  storeId = '',
  storeName = '',
}) {
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [exportStatus, setExportStatus] = useState(null); // { type: 'success' | 'error' | 'info', message }
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);

  const currentScopeKey = `${storeId || ''}::${selectedMonth || ''}::${isAdmin ? '1' : '0'}`;

  const [taxStatusState, setTaxStatusState] = useState({ scopeKey: '', payload: null });
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusErrorState, setStatusErrorState] = useState({ scopeKey: '', message: null });

  const taxStatus =
    taxStatusState.scopeKey === currentScopeKey ? taxStatusState.payload : null;
  const statusError =
    statusErrorState.scopeKey === currentScopeKey ? statusErrorState.message : null;

  const exportLockRef = useRef(false);
  const statusSeqRef = useRef(0);
  const statusAbortRef = useRef(null);

  const loadTaxStatus = useCallback(async () => {
    if (!isAdmin || !selectedMonth) {
      setStatusLoading(false);
      return;
    }

    if (typeof reportsApi?.getTaxStatus !== 'function') {
      return;
    }

    statusAbortRef.current?.abort?.();
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    statusAbortRef.current = controller;

    const seq = ++statusSeqRef.current;
    setStatusLoading(true);
    setStatusErrorState({ scopeKey: currentScopeKey, message: null });

    try {
      const response = await reportsApi.getTaxStatus(
        { month: selectedMonth },
        controller ? { signal: controller.signal } : {}
      );
      if (seq !== statusSeqRef.current) return;
      const payload = response?.data || response || null;
      setTaxStatusState({ scopeKey: currentScopeKey, payload });
    } catch (err) {
      if (seq !== statusSeqRef.current || err?.isCanceled) return;
      const classified = classifyBillingError(
        err,
        'Failed to verify tax export readiness.'
      );
      setTaxStatusState({ scopeKey: currentScopeKey, payload: null });
      setStatusErrorState({
        scopeKey: currentScopeKey,
        message: classified.isForbidden
          ? 'Tax exports require store Admin access.'
          : classified.message,
      });
    } finally {
      if (seq === statusSeqRef.current) {
        setStatusLoading(false);
      }
    }
  }, [currentScopeKey, isAdmin, selectedMonth]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadTaxStatus();
      }
    });
    return () => {
      active = false;
      statusAbortRef.current?.abort?.();
    };
  }, [loadTaxStatus]);

  const handleStepMonth = (delta) => {
    if (downloadingKey) return;
    const next = shiftYearMonth(selectedMonth, delta);
    if (next < '2020-01' || next > '2099-12') return;
    setExportStatus(null);
    onChangeMonth?.(next);
  };

  const handleExport = async (exportType, section = null) => {
    if (!isAdmin || exportLockRef.current || !selectedMonth) return;

    const busyKey = section ? `${exportType}:${section}` : exportType;
    exportLockRef.current = true;
    setDownloadingKey(busyKey);
    setExportStatus(null);

    try {
      const result = await exportAndShareTaxCsv({
        type: exportType,
        month: selectedMonth,
        section,
      });

      if (result?.unavailable) {
        setExportStatus({
          type: 'info',
          message: `Saved ${result.filename} in app cache. Sharing is unavailable on this device.`,
        });
      } else {
        setExportStatus({
          type: 'success',
          message: `Prepared ${result.filename} for ${formatMonthDisplay(selectedMonth)}.`,
        });
      }
    } catch (err) {
      const classified = classifyBillingError(
        err,
        'Failed to export tax filing CSV.'
      );
      setExportStatus({
        type: 'error',
        message: classified.isForbidden
          ? 'Tax exports require store Admin access.'
          : classified.message,
      });
    } finally {
      exportLockRef.current = false;
      setDownloadingKey(null);
    }
  };

  const reconciliation = taxStatus?.reconciliation || null;
  const allBlockers = Array.isArray(taxStatus?.blockers) ? taxStatus.blockers : [];
  const allWarnings = Array.isArray(taxStatus?.warnings) ? taxStatus.warnings : [];
  const templateNotes = Array.isArray(taxStatus?.templateUncertaintyNotes)
    ? taxStatus.templateUncertaintyNotes
    : [];

  return (
    <View style={styles.container}>
      {/* Month Selection & Compliance Notice */}
      <View style={styles.card}>
        <View style={styles.headerTop}>
          <View style={styles.iconBox}>
            <Ionicons name="document-text-outline" size={20} color={COLORS.primaryDark} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Tax filing exports</Text>
            <Text style={styles.subtitle}>
              {storeName ? `${storeName} • ` : ''}GSTR-1 offline-tool CSV sections &amp; internal tax summary
            </Text>
          </View>
        </View>

        <View style={styles.monthBar}>
          <Pressable
            disabled={Boolean(downloadingKey) || selectedMonth <= '2020-01'}
            onPress={() => handleStepMonth(-1)}
            accessibilityLabel="Previous tax month"
            style={({ pressed }) => [styles.monthStepBtn, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={18} color={COLORS.text} />
          </Pressable>

          <Pressable
            disabled={Boolean(downloadingKey)}
            onPress={() => setMonthPickerOpen(true)}
            accessibilityLabel="Select tax filing month"
            style={({ pressed }) => [styles.monthCenterBtn, pressed && styles.pressed]}
          >
            <Ionicons name="calendar-outline" size={16} color={COLORS.primary} />
            <Text style={styles.monthCenterText}>
              {formatMonthDisplay(selectedMonth)}
            </Text>
            <Ionicons name="chevron-down" size={15} color={COLORS.muted} />
          </Pressable>

          <Pressable
            disabled={Boolean(downloadingKey) || selectedMonth >= '2099-12'}
            onPress={() => handleStepMonth(1)}
            accessibilityLabel="Next tax month"
            style={({ pressed }) => [styles.monthStepBtn, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-forward" size={18} color={COLORS.text} />
          </Pressable>
        </View>

        <Text style={styles.noteText}>
          Review with your accountant before filing. Affected sections with missing GST snapshots are paused cleanly while internal summaries stay available.
        </Text>
      </View>

      {/* Backend Tax Status Loading / Error */}
      {statusLoading ? (
        <View style={styles.statusLoadingRow}>
          <ActivityIndicator size="small" color={COLORS.primaryDark} />
          <Text style={styles.statusLoadingText}>
            Verifying tax snapshots &amp; reconciliation...
          </Text>
        </View>
      ) : null}

      {statusError ? (
        <View style={[styles.statusBanner, styles.statusError]}>
          <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
          <Text style={[styles.statusText, { color: COLORS.error }]}>{statusError}</Text>
          <Pressable
            onPress={loadTaxStatus}
            accessibilityLabel="Retry tax readiness check"
            style={({ pressed }) => [styles.retryPill, pressed && styles.pressed]}
          >
            <Text style={styles.retryPillText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Integer-Paise Sales & GST Reconciliation Card */}
      {reconciliation ? (
        <View style={styles.card}>
          <View style={styles.reconHeaderRow}>
            <Text style={styles.reconTitle}>
              Period reconciliation ({taxStatus?.month || selectedMonth})
            </Text>
            <Text style={styles.reconCounts}>
              {reconciliation.postedInvoiceCount} posted · {reconciliation.cancelledInvoiceCount} cancelled · {reconciliation.totalLines} lines
            </Text>
          </View>

          <View style={styles.reconGrid}>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Total billed</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.totalBilledPaise)}
              </Text>
            </View>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Net sales (excl. GST)</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.netSalesExGstPaise)}
              </Text>
            </View>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Total GST</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.taxTotalPaise)}
              </Text>
            </View>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Taxable B2B (net)</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.b2bTaxableNetPaise)}
              </Text>
            </View>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Taxable B2CS (net)</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.b2csTaxableNetPaise)}
              </Text>
            </View>
            <View style={styles.reconCell}>
              <Text style={styles.reconLabel}>Table 8 (Nil/Exempt)</Text>
              <Text style={styles.reconValue}>
                {formatInrFromPaise(reconciliation.table8?.totalNetPaise ?? 0)}
              </Text>
            </View>
          </View>

          {reconciliation.table8?.totalNetPaise > 0 ? (
            <Text style={styles.table8DetailText}>
              Table 8 split — Reg Intra: {formatInrFromPaise(reconciliation.table8.registeredIntra?.totalPaise ?? 0)} · Reg Inter: {formatInrFromPaise(reconciliation.table8.registeredInter?.totalPaise ?? 0)} · Unreg Intra: {formatInrFromPaise(reconciliation.table8.unregisteredIntra?.totalPaise ?? 0)} · Unreg Inter: {formatInrFromPaise(reconciliation.table8.unregisteredInter?.totalPaise ?? 0)}
            </Text>
          ) : null}

          {reconciliation.unresolvedNetPaise > 0 ||
          reconciliation.b2clUnsupportedNetPaise > 0 ||
          reconciliation.b2csAdjustmentNetPaise !== 0 ||
          reconciliation.roundOffPaise !== 0 ? (
            <View style={styles.reconChipsWrap}>
              {reconciliation.unresolvedNetPaise > 0 ? (
                <View style={styles.reconWarnChip}>
                  <Text style={styles.reconWarnChipText}>
                    Unresolved: {formatInrFromPaise(reconciliation.unresolvedNetPaise)} ({reconciliation.unresolvedLineCount} line(s))
                  </Text>
                </View>
              ) : null}
              {reconciliation.b2clUnsupportedNetPaise > 0 ? (
                <View style={styles.reconAlertChip}>
                  <Text style={styles.reconAlertChipText}>
                    Unsupported B2CL: {formatInrFromPaise(reconciliation.b2clUnsupportedNetPaise)} ({reconciliation.b2clUnsupportedCount} bill(s))
                  </Text>
                </View>
              ) : null}
              {reconciliation.b2csAdjustmentNetPaise !== 0 ? (
                <View style={styles.reconInfoChip}>
                  <Text style={styles.reconInfoChipText}>
                    B2CS net adjustment: {formatInrFromPaise(reconciliation.b2csAdjustmentNetPaise)}
                  </Text>
                </View>
              ) : null}
              {reconciliation.roundOffPaise !== 0 ? (
                <View style={styles.reconNeutralChip}>
                  <Text style={styles.reconNeutralChipText}>
                    Round-off: {formatInrFromPaise(reconciliation.roundOffPaise)}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Shared Backend Blockers & Warnings */}
      {allBlockers.length > 0 || allWarnings.length > 0 ? (
        <View style={styles.noticeCard} accessibilityLabel="Tax compliance notices">
          <View style={styles.noticeHeader}>
            <Ionicons name="warning-outline" size={16} color="#b45309" />
            <Text style={styles.noticeHeaderTitle}>Tax export compliance notices</Text>
          </View>

          {allBlockers.map((item, idx) => {
            const refs = Array.isArray(item?.affected?.invoiceRefs)
              ? item.affected.invoiceRefs
              : [];
            const previewNums = refs
              .slice(0, 5)
              .map((r) => r.invoiceNumber)
              .filter(Boolean);
            const extraCount = Math.max(0, refs.length - previewNums.length);
            return (
              <View key={`blocker-${item.code}-${idx}`} style={styles.noticeItem}>
                <Text style={styles.noticeBlockerText}>• {item.message}</Text>
                {previewNums.length > 0 ? (
                  <Text style={styles.noticeRefsText}>
                    Affected bills: {previewNums.join(', ')}
                    {extraCount > 0 ? ` (+${extraCount} more)` : ''}
                  </Text>
                ) : null}
              </View>
            );
          })}

          {allWarnings.map((item, idx) => (
            <Text key={`warning-${item.code}-${idx}`} style={styles.noticeWarningText}>
              • {item.message}
            </Text>
          ))}

          {templateNotes.map((note, idx) => (
            <Text key={`tpl-${idx}`} style={styles.noticeFootnote}>
              {note}
            </Text>
          ))}
        </View>
      ) : null}

      {exportStatus ? (
        <View
          style={[
            styles.statusBanner,
            exportStatus.type === 'error'
              ? styles.statusError
              : exportStatus.type === 'info'
                ? styles.statusInfo
                : styles.statusSuccess,
          ]}
        >
          <Ionicons
            name={
              exportStatus.type === 'error'
                ? 'alert-circle-outline'
                : 'checkmark-circle-outline'
            }
            size={16}
            color={
              exportStatus.type === 'error'
                ? COLORS.error
                : exportStatus.type === 'info'
                  ? COLORS.teal
                  : COLORS.success
            }
          />
          <Text
            style={[
              styles.statusText,
              {
                color:
                  exportStatus.type === 'error'
                    ? COLORS.error
                    : exportStatus.type === 'info'
                      ? COLORS.teal
                      : COLORS.success,
              },
            ]}
          >
            {exportStatus.message}
          </Text>
        </View>
      ) : null}

      {/* Six Export Rows */}
      <View style={styles.exportsCard}>
        {TAX_EXPORT_OPTIONS.map((item, idx) => {
          const secStatus = taxStatus?.sections?.[item.type] || null;
          const isSplitHsn = item.type === 'HSN' && secStatus?.splitRequired;
          const isBlocked = Boolean(secStatus?.blocked);
          const isUnsupported = Boolean(secStatus?.unsupported);
          const isBusySingle = downloadingKey === item.type;
          const isDisabled =
            !isAdmin || Boolean(downloadingKey) || isBlocked || isUnsupported;

          const primaryReason =
            secStatus?.blockers?.[0]?.message || secStatus?.warnings?.[0]?.message || '';

          const statusBadgeLabel = item.internalOnly
            ? 'Internal'
            : isUnsupported
              ? 'Unsupported'
              : isBlocked
                ? 'Paused'
                : secStatus?.empty
                  ? '0 rows'
                  : secStatus
                    ? 'Ready'
                    : null;

          if (isSplitHsn) {
            const b2bDisabled =
              !isAdmin || Boolean(downloadingKey) || Boolean(secStatus?.b2bBlocked);
            const b2cDisabled =
              !isAdmin || Boolean(downloadingKey) || Boolean(secStatus?.b2cBlocked);

            return (
              <View
                key={item.type}
                style={[styles.exportRowSplit, idx > 0 && styles.exportRowDivider]}
              >
                <View style={styles.exportTextCol}>
                  <View style={styles.exportTitleRow}>
                    <Text style={styles.exportTitle}>{item.title}</Text>
                    {statusBadgeLabel ? (
                      <View
                        style={[
                          styles.sectionBadge,
                          isBlocked ? styles.sectionBadgeWarn : styles.sectionBadgeReady,
                        ]}
                      >
                        <Text
                          style={[
                            styles.sectionBadgeText,
                            isBlocked ? styles.sectionBadgeTextWarn : styles.sectionBadgeTextReady,
                          ]}
                        >
                          {statusBadgeLabel}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.exportSubtitle}>{item.subtitle}</Text>
                  {primaryReason ? (
                    <Text style={styles.exportReasonText}>{primaryReason}</Text>
                  ) : null}
                </View>

                <View style={styles.splitActionCol}>
                  <Pressable
                    disabled={b2bDisabled}
                    onPress={() => handleExport('HSN', 'B2B')}
                    accessibilityLabel="Export GSTR-1 HSN B2B"
                    style={({ pressed }) => [
                      styles.splitActionPill,
                      pressed && !b2bDisabled && styles.pressed,
                      b2bDisabled && downloadingKey !== 'HSN:B2B' && styles.disabledRow,
                    ]}
                  >
                    {downloadingKey === 'HSN:B2B' ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : (
                      <Text style={styles.exportActionText}>B2B</Text>
                    )}
                  </Pressable>
                  <Pressable
                    disabled={b2cDisabled}
                    onPress={() => handleExport('HSN', 'B2C')}
                    accessibilityLabel="Export GSTR-1 HSN B2C"
                    style={({ pressed }) => [
                      styles.splitActionPill,
                      pressed && !b2cDisabled && styles.pressed,
                      b2cDisabled && downloadingKey !== 'HSN:B2C' && styles.disabledRow,
                    ]}
                  >
                    {downloadingKey === 'HSN:B2C' ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : (
                      <Text style={styles.exportActionText}>B2C</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          }

          return (
            <Pressable
              key={item.type}
              disabled={isDisabled}
              onPress={() => handleExport(item.type)}
              accessibilityLabel={`Export ${item.title}`}
              style={({ pressed }) => [
                styles.exportRow,
                idx > 0 && styles.exportRowDivider,
                pressed && !isDisabled && styles.pressed,
                isDisabled && !isBusySingle && styles.disabledRow,
              ]}
            >
              <View style={styles.exportTextCol}>
                <View style={styles.exportTitleRow}>
                  <Text style={styles.exportTitle}>{item.title}</Text>
                  {statusBadgeLabel ? (
                    <View
                      style={[
                        styles.sectionBadge,
                        item.internalOnly
                          ? styles.sectionBadgeNeutral
                          : isBlocked || isUnsupported
                            ? styles.sectionBadgeWarn
                            : styles.sectionBadgeReady,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sectionBadgeText,
                          item.internalOnly
                            ? styles.sectionBadgeTextNeutral
                            : isBlocked || isUnsupported
                              ? styles.sectionBadgeTextWarn
                              : styles.sectionBadgeTextReady,
                        ]}
                      >
                        {statusBadgeLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.exportSubtitle}>{item.subtitle}</Text>
                {primaryReason ? (
                  <Text style={styles.exportReasonText}>{primaryReason}</Text>
                ) : null}
              </View>

              <View style={styles.exportActionPill}>
                {isBusySingle ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <>
                    <Ionicons
                      name={isBlocked || isUnsupported ? 'lock-closed-outline' : 'download-outline'}
                      size={16}
                      color={isBlocked || isUnsupported ? COLORS.muted : COLORS.primaryDark}
                    />
                    <Text
                      style={[
                        styles.exportActionText,
                        (isBlocked || isUnsupported) && styles.disabledActionText,
                      ]}
                    >
                      {isUnsupported ? 'N/A' : isBlocked ? 'Hold' : 'CSV'}
                    </Text>
                  </>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>

      {monthPickerOpen ? (
        <ReportMonthPickerModal
          visible={monthPickerOpen}
          selectedMonth={selectedMonth}
          onSelectMonth={(ym) => {
            setExportStatus(null);
            onChangeMonth?.(ym);
          }}
          onClose={() => setMonthPickerOpen(false)}
        />
      ) : null}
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
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
    lineHeight: 16,
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
  },
  monthStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCenterBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
  },
  monthCenterText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
  },
  noteText: {
    fontSize: 11.5,
    color: COLORS.muted,
    lineHeight: 16,
  },
  statusLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusLoadingText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  retryPill: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    justifyContent: 'center',
  },
  retryPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.error,
  },
  reconHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  reconTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  reconCounts: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  reconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  reconCell: {
    width: '48%',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  reconLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  reconValue: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  table8DetailText: {
    fontSize: 11,
    color: COLORS.muted,
    lineHeight: 15,
  },
  reconChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  reconWarnChip: {
    backgroundColor: '#fef3c7',
    borderColor: '#fcd34d',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reconWarnChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400e',
  },
  reconAlertChip: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reconAlertChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.error,
  },
  reconInfoChip: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reconInfoChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  reconNeutralChip: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  reconNeutralChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.text,
  },
  noticeCard: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noticeHeaderTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#92400e',
  },
  noticeItem: {
    gap: 2,
  },
  noticeBlockerText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#78350f',
    lineHeight: 16,
  },
  noticeRefsText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400e',
    paddingLeft: 8,
  },
  noticeWarningText: {
    fontSize: 11.5,
    color: '#92400e',
    lineHeight: 16,
  },
  noticeFootnote: {
    fontSize: 10.5,
    color: '#b45309',
    lineHeight: 14,
    marginTop: 2,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
  },
  statusError: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  statusInfo: {
    backgroundColor: COLORS.tealSoft,
    borderColor: '#99f6e4',
  },
  statusText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  exportsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  exportRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
  },
  exportRowSplit: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  exportRowDivider: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  exportTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  exportTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  exportTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  sectionBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  sectionBadgeReady: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  sectionBadgeWarn: {
    backgroundColor: '#fef3c7',
    borderColor: '#fcd34d',
  },
  sectionBadgeNeutral: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
  },
  sectionBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  sectionBadgeTextReady: {
    color: '#047857',
  },
  sectionBadgeTextWarn: {
    color: '#92400e',
  },
  sectionBadgeTextNeutral: {
    color: COLORS.muted,
  },
  exportSubtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
    lineHeight: 15,
  },
  exportReasonText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400e',
    lineHeight: 14,
    marginTop: 2,
  },
  exportActionPill: {
    minWidth: 66,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  splitActionCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  splitActionPill: {
    minWidth: 46,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  disabledActionText: {
    color: COLORS.muted,
  },
  pressed: {
    opacity: 0.78,
  },
  disabledRow: {
    opacity: 0.52,
  },
});
