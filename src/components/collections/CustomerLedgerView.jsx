import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatDateTime,
  formatPaise,
  formatShortDate,
} from '../../utils/collectionsModel';
import {
  COLL_COLORS,
  CollectionsEmptyOrError,
  CollectionsHeader,
  CollectionsNotice,
} from './CollectionsUi';

export default function CustomerLedgerView({
  customer,
  creditProfile,
  invoices = [],
  selectedIds = [],
  sessionReceipts = [],
  loading = false,
  error = '',
  timeZone = 'Asia/Kolkata',
  storeName = '',
  onBack,
  onRefresh,
  onToggleOne,
  onToggleAll,
  onQuickCollectInvoice,
  onOpenSessionReceipt,
}) {
  const [invoiceFilter, setInvoiceFilter] = useState('all'); // 'all' | 'overdue'

  const filteredInvoices = useMemo(() => {
    if (invoiceFilter === 'overdue') {
      return invoices.filter((inv) => (inv.overdueDays || 0) > 0);
    }
    return invoices;
  }, [invoices, invoiceFilter]);

  const overdueCount = useMemo(
    () => invoices.filter((inv) => (inv.overdueDays || 0) > 0).length,
    [invoices]
  );

  const totalOutstandingPaise = useMemo(() => {
    if (invoices.length > 0) {
      return invoices.reduce((sum, inv) => sum + (inv.balanceDuePaise || 0), 0);
    }
    return customer?.totalOutstandingPaise || 0;
  }, [invoices, customer]);

  const totalOverduePaise = useMemo(() => {
    if (invoices.length > 0) {
      return invoices.reduce(
        (sum, inv) => sum + ((inv.overdueDays || 0) > 0 ? inv.balanceDuePaise || 0 : 0),
        0
      );
    }
    return customer?.totalOverduePaise || 0;
  }, [invoices, customer]);

  const allSelected = invoices.length > 0 && selectedIds.length === invoices.length;

  return (
    <View style={styles.container}>
      <CollectionsHeader
        title="Customer Ledger"
        subtitle={storeName || undefined}
        back={onBack}
        onRefresh={onRefresh}
        refreshBusy={loading}
      />

      {/* Customer Summary & Credit Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.profileTop}>
          <View style={styles.avatarBox}>
            <Ionicons name="person-outline" size={22} color={COLL_COLORS.orangeDeep} />
          </View>
          <View style={styles.profileMeta}>
            <Text style={styles.customerName} numberOfLines={2}>
              {customer?.name || 'Customer'}
            </Text>
            <View style={styles.metaRow}>
              {!!customer?.mobile && <Text style={styles.mobileText}>{customer.mobile}</Text>}
              {!!customer?.customerCode && (
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{customer.customerCode}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        <View style={styles.totalsGrid}>
          <View style={styles.totalTile}>
            <Text style={styles.tileLabel}>Outstanding</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatPaise(totalOutstandingPaise)}
            </Text>
          </View>
          <View
            style={[
              styles.totalTile,
              totalOverduePaise > 0 && styles.totalTileOverdue,
            ]}
          >
            <Text style={styles.tileLabel}>Overdue</Text>
            <Text
              style={[
                styles.tileValue,
                { color: totalOverduePaise > 0 ? COLL_COLORS.red : COLL_COLORS.green },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {formatPaise(totalOverduePaise)}
            </Text>
          </View>
        </View>

        {creditProfile && creditProfile.creditEnabled ? (
          <View style={styles.creditTermsStrip}>
            <View style={styles.creditTermCell}>
              <Text style={styles.termLabel}>Credit Limit</Text>
              <Text style={styles.termValue}>
                {formatPaise(creditProfile.creditLimitPaise)}
              </Text>
            </View>
            <View style={styles.creditTermCell}>
              <Text style={styles.termLabel}>Available</Text>
              <Text
                style={[
                  styles.termValue,
                  {
                    color:
                      creditProfile.overLimitPaise > 0
                        ? COLL_COLORS.red
                        : COLL_COLORS.green,
                  },
                ]}
              >
                {formatPaise(creditProfile.availableCreditPaise)}
              </Text>
            </View>
            <View style={styles.creditTermCell}>
              <Text style={styles.termLabel}>Terms</Text>
              <Text style={styles.termValue}>
                {creditProfile.creditDays > 0 ? `${creditProfile.creditDays}d` : '—'}
              </Text>
            </View>
          </View>
        ) : null}

        {creditProfile?.creditRestricted ? (
          <CollectionsNotice
            tone="error"
            text="Credit billing is currently restricted for this customer."
          />
        ) : null}
      </View>

      {/* Filter & Selection Toolbar */}
      {!loading && !error && invoices.length > 0 ? (
        <View style={styles.toolbarCard}>
          <View style={styles.filterPillsRow}>
            <Pressable
              onPress={() => setInvoiceFilter('all')}
              accessibilityRole="button"
              style={[
                styles.filterChip,
                invoiceFilter === 'all' && styles.filterChipActive,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  invoiceFilter === 'all' && styles.filterChipTextActive,
                ]}
              >
                All Open ({invoices.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setInvoiceFilter('overdue')}
              accessibilityRole="button"
              style={[
                styles.filterChip,
                invoiceFilter === 'overdue' && styles.filterChipActiveRed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  invoiceFilter === 'overdue' && styles.filterChipTextActive,
                ]}
              >
                Overdue ({overdueCount})
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={onToggleAll}
            accessibilityRole="button"
            accessibilityLabel={allSelected ? 'Clear invoice selection' : 'Select all invoices'}
            style={({ pressed }) => [styles.selectAllBtn, pressed && styles.pressed]}
          >
            <Ionicons
              name={allSelected ? 'checkbox' : 'square-outline'}
              size={18}
              color={allSelected ? COLL_COLORS.orange : COLL_COLORS.muted}
            />
            <Text style={styles.selectAllText}>
              {allSelected ? 'Deselect All' : 'Select All'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Open Invoices List */}
      {loading && invoices.length === 0 ? (
        <CollectionsEmptyOrError loading title="Loading open invoices…" />
      ) : error ? (
        <CollectionsEmptyOrError
          iconName="alert-circle-outline"
          title="Could not load open invoices"
          subtitle={error}
          actionLabel="Try Again"
          onAction={onRefresh}
        />
      ) : invoices.length === 0 ? (
        <CollectionsEmptyOrError
          iconName="checkmark-circle-outline"
          title="All invoices settled"
          subtitle="This customer has no remaining unpaid or part-paid bills."
          actionLabel="Back to Customers"
          onAction={onBack}
        />
      ) : filteredInvoices.length === 0 ? (
        <CollectionsEmptyOrError
          iconName="checkmark-done-outline"
          title="No overdue invoices"
          subtitle="All open bills for this customer are currently within their due date."
          actionLabel="Show All Open"
          onAction={() => setInvoiceFilter('all')}
        />
      ) : (
        <View style={styles.invoicesList}>
          {filteredInvoices.map((inv) => {
            const isChecked = selectedIds.includes(inv.invoiceId);
            const isOverdue = (inv.overdueDays || 0) > 0;
            const isPartPaid = inv.settlementStatus === 'part_paid';

            return (
              <Pressable
                key={inv.invoiceId}
                onPress={() => onToggleOne?.(inv.invoiceId)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isChecked }}
                accessibilityLabel={`Select invoice ${inv.invoiceNumber}`}
                style={({ pressed }) => [
                  styles.invoiceCard,
                  isChecked && styles.invoiceCardSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.invTopRow}>
                  <View style={styles.invLeftTitle}>
                    <Ionicons
                      name={isChecked ? 'checkbox' : 'square-outline'}
                      size={21}
                      color={isChecked ? COLL_COLORS.orange : COLL_COLORS.muted}
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.invNumber} numberOfLines={1}>
                        {inv.invoiceNumber}
                      </Text>
                      <Text style={styles.invDates} numberOfLines={1}>
                        Bill: {formatShortDate(inv.postingDate, timeZone)}
                        {inv.dueDate ? ` · Due: ${formatShortDate(inv.dueDate, timeZone)}` : ''}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.invBadges}>
                    <View
                      style={[
                        styles.statusBadge,
                        isPartPaid ? styles.statusPartPaid : styles.statusUnpaid,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          { color: isPartPaid ? COLL_COLORS.amber : '#475569' },
                        ]}
                      >
                        {isPartPaid ? 'Part Paid' : 'Unpaid'}
                      </Text>
                    </View>

                    {isOverdue ? (
                      <View style={styles.overdueTag}>
                        <Text style={styles.overdueTagText}>
                          {inv.overdueDays}d overdue
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.invAmountsRow}>
                  <View style={styles.invAmtCell}>
                    <Text style={styles.invAmtLabel}>Bill Total</Text>
                    <Text style={styles.invAmtVal}>{formatPaise(inv.billAmountPaise)}</Text>
                  </View>
                  <View style={styles.invAmtCell}>
                    <Text style={styles.invAmtLabel}>Paid</Text>
                    <Text style={[styles.invAmtVal, { color: COLL_COLORS.green }]}>
                      {formatPaise(inv.paidAmountPaise)}
                    </Text>
                  </View>
                  <View style={[styles.invAmtCell, { alignItems: 'flex-end' }]}>
                    <Text style={styles.invAmtLabel}>Balance Due</Text>
                    <Text
                      style={[
                        styles.invAmtDue,
                        isOverdue && { color: COLL_COLORS.red },
                      ]}
                    >
                      {formatPaise(inv.balanceDuePaise)}
                    </Text>
                  </View>
                </View>

                <View style={styles.invActionRow}>
                  <Pressable
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onQuickCollectInvoice?.(inv);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Collect ${inv.invoiceNumber}`}
                    hitSlop={6}
                    style={({ pressed }) => [styles.quickCollectBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="wallet-outline" size={14} color={COLL_COLORS.orangeDeep} />
                    <Text style={styles.quickCollectText}>Collect This Bill</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Receipts Recorded During This Session */}
      {sessionReceipts.length > 0 ? (
        <View style={styles.sessionSection}>
          <Text style={styles.sessionHeading}>Receipts Recorded This Session</Text>
          {sessionReceipts.map((entry) => (
            <Pressable
              key={entry.receipt.id || entry.receipt.receiptNumber}
              onPress={() => onOpenSessionReceipt?.(entry)}
              style={({ pressed }) => [styles.sessionReceiptCard, pressed && styles.pressed]}
            >
              <View style={styles.sessionReceiptLeft}>
                <View style={styles.receiptIconCircle}>
                  <Ionicons name="checkmark" size={16} color={COLL_COLORS.green} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sessionReceiptNum}>
                    {entry.receipt.receiptNumber} · {entry.receipt.mode}
                  </Text>
                  <Text style={styles.sessionReceiptMeta}>
                    {formatDateTime(entry.receipt.receiptDate, timeZone)}
                  </Text>
                </View>
              </View>
              <View style={styles.sessionReceiptRight}>
                <Text style={styles.sessionReceiptAmt}>
                  {formatPaise(entry.receipt.amountPaise)}
                </Text>
                <Text style={styles.viewShareText}>View / Share</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingBottom: 16,
  },
  profileCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    gap: 12,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  avatarBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLL_COLORS.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  customerName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  mobileText: {
    fontSize: 12.5,
    color: COLL_COLORS.muted,
    fontWeight: '500',
  },
  codeBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  codeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  totalsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  totalTile: {
    flex: 1,
    backgroundColor: '#FAF8F5',
    borderRadius: 13,
    padding: 11,
    borderWidth: 1,
    borderColor: '#ECE9E4',
    gap: 2,
  },
  totalTileOverdue: {
    backgroundColor: '#FFF7F7',
    borderColor: '#F5CFD2',
  },
  tileLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  tileValue: {
    fontSize: 17,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  creditTermsStrip: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F0ECE6',
    paddingTop: 10,
    gap: 8,
  },
  creditTermCell: {
    flex: 1,
    gap: 2,
  },
  termLabel: {
    fontSize: 11,
    color: COLL_COLORS.muted,
    fontWeight: '600',
  },
  termValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  toolbarCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    padding: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    backgroundColor: '#FFFFFF',
  },
  filterChipActive: {
    backgroundColor: COLL_COLORS.orange,
    borderColor: COLL_COLORS.orange,
  },
  filterChipActiveRed: {
    backgroundColor: COLL_COLORS.red,
    borderColor: COLL_COLORS.red,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLL_COLORS.muted,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  selectAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLL_COLORS.ink,
  },
  invoicesList: {
    gap: 10,
  },
  invoiceCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 17,
    padding: 14,
    borderWidth: 1,
    borderColor: COLL_COLORS.line,
    gap: 10,
  },
  invoiceCardSelected: {
    borderColor: COLL_COLORS.orange,
    backgroundColor: '#FFFDF9',
  },
  invTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  invLeftTitle: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  invNumber: {
    fontSize: 15,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  invDates: {
    fontSize: 11.5,
    color: COLL_COLORS.muted,
    marginTop: 2,
  },
  invBadges: {
    alignItems: 'flex-end',
    gap: 4,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPartPaid: {
    backgroundColor: COLL_COLORS.amberBg,
  },
  statusUnpaid: {
    backgroundColor: '#F1F5F9',
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  overdueTag: {
    backgroundColor: COLL_COLORS.redBg,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  overdueTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLL_COLORS.red,
  },
  invAmountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FAF8F5',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 8,
  },
  invAmtCell: {
    flex: 1,
    gap: 2,
  },
  invAmtLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLL_COLORS.muted,
  },
  invAmtVal: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  invAmtDue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  invActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  quickCollectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLL_COLORS.orangeSoft,
  },
  quickCollectText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
  },
  sessionSection: {
    marginTop: 4,
    gap: 8,
  },
  sessionHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: COLL_COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingHorizontal: 2,
  },
  sessionReceiptCard: {
    backgroundColor: COLL_COLORS.surface,
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: '#C8E8DA',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sessionReceiptLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  receiptIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLL_COLORS.greenBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionReceiptNum: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLL_COLORS.ink,
  },
  sessionReceiptMeta: {
    fontSize: 11.5,
    color: COLL_COLORS.muted,
  },
  sessionReceiptRight: {
    alignItems: 'flex-end',
  },
  sessionReceiptAmt: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLL_COLORS.green,
    fontVariant: ['tabular-nums'],
  },
  viewShareText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLL_COLORS.orangeDeep,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.78,
  },
});
