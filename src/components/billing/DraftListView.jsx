import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../../utils/theme';
import {
  formatRelativeTime,
  formatRupees,
  getDraftCustomerLabel,
  getDraftLineCount,
  getDraftTotalAmount,
} from '../../utils/billingHelpers';
import DiscardDraftModal from './DiscardDraftModal';

const BILL_TYPE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'cash', label: 'Cash' },
  { key: 'credit', label: 'Credit' },
];

export default function DraftListView({
  drafts = [],
  loading = false,
  error = null,
  filters = { billType: 'all', search: '', showDiscarded: false },
  pagination = { page: 1, totalPages: 1, total: 0, hasNext: false, hasPrev: false },
  userRole,
  storeName,
  isCreating = false,
  creatingError = null,
  onDismissCreatingError,
  discardingDraft = null,
  isDiscarding = false,
  discardError = null,
  onSearchChange,
  onBillTypeChange,
  onShowDiscardedChange,
  onRefresh,
  onCreateDraft,
  onOpenDraft,
  onRequestDiscard,
  onCancelDiscard,
  onConfirmDiscard,
  onPageChange,
}) {
  const isAdmin = userRole === 'admin';
  const hasActiveFilters =
    Boolean(filters.search?.trim()) ||
    filters.billType !== 'all' ||
    Boolean(filters.showDiscarded);

  return (
    <View style={styles.container}>
      {/* Header Card */}
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>Billing</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {storeName ? `${storeName} • Draft bills` : 'Prepare and resume draft bills'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={onRefresh}
            disabled={loading}
            accessibilityLabel="Refresh bill drafts"
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.pressed,
              loading && styles.disabled,
            ]}
          >
            {loading && drafts.length > 0 ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={19} color={COLORS.text} />
            )}
          </Pressable>

          <Pressable
            onPress={onCreateDraft}
            disabled={isCreating}
            style={({ pressed }) => [
              styles.newBillButton,
              pressed && styles.pressed,
              isCreating && styles.disabled,
            ]}
          >
            {isCreating ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Ionicons name="add" size={18} color="#ffffff" />
                <Text style={styles.newBillButtonText}>New bill</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>

      {creatingError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={17} color={COLORS.error} />
          <Text style={styles.errorBannerText}>{creatingError}</Text>
          <Pressable onPress={onDismissCreatingError} hitSlop={8}>
            <Ionicons name="close" size={17} color={COLORS.error} />
          </Pressable>
        </View>
      ) : null}

      {/* Search & Filters */}
      <View style={styles.filterCard}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color={COLORS.subtle} />
          <TextInput
            value={filters.search}
            onChangeText={onSearchChange}
            placeholder="Search draft no. or customer..."
            placeholderTextColor={COLORS.subtle}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
          />
          {filters.search ? (
            <Pressable onPress={() => onSearchChange('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={COLORS.subtle} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          <View style={styles.segmentGroup}>
            {BILL_TYPE_FILTERS.map((item) => {
              const active = filters.billType === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => onBillTypeChange(item.key)}
                  style={[styles.segmentPill, active && styles.segmentPillActive]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => onShowDiscardedChange(!filters.showDiscarded)}
            style={[
              styles.discardedToggle,
              filters.showDiscarded && styles.discardedToggleActive,
            ]}
          >
            <Ionicons
              name={filters.showDiscarded ? 'checkbox' : 'square-outline'}
              size={15}
              color={filters.showDiscarded ? COLORS.primary : COLORS.muted}
            />
            <Text
              style={[
                styles.discardedToggleText,
                filters.showDiscarded && styles.discardedToggleTextActive,
              ]}
            >
              Show discarded
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Draft List States */}
      {loading && drafts.length === 0 ? (
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.stateTitle}>Loading bill drafts...</Text>
        </View>
      ) : error ? (
        <View style={styles.stateCard}>
          <View style={[styles.stateIconBadge, { backgroundColor: COLORS.errorBg }]}>
            <Ionicons name="warning-outline" size={24} color={COLORS.error} />
          </View>
          <Text style={styles.stateTitle}>Unable to load drafts</Text>
          <Text style={styles.stateMessage}>{error}</Text>
          <Pressable
            onPress={onRefresh}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={16} color="#ffffff" />
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : drafts.length === 0 ? (
        <View style={styles.stateCard}>
          <View style={styles.stateIconBadge}>
            <Ionicons name="document-text-outline" size={26} color={COLORS.primary} />
          </View>
          <Text style={styles.stateTitle}>
            {hasActiveFilters ? 'No matching drafts' : 'No bill drafts yet'}
          </Text>
          <Text style={styles.stateMessage}>
            {hasActiveFilters
              ? 'Try clearing filters or start a new bill.'
              : 'Tap New bill to start billing a customer.'}
          </Text>
          <Pressable
            onPress={onCreateDraft}
            disabled={isCreating}
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={17} color="#ffffff" />
            <Text style={styles.retryButtonText}>New bill</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.listStack}>
          {drafts.map((item) => {
            const isCash = item.billType !== 'credit';
            const isDiscarded = item.status === 'discarded';
            const lineCount = getDraftLineCount(item);
            const totalAmount = getDraftTotalAmount(item);
            const customerLabel = getDraftCustomerLabel(item);
            const ownerName = item.createdByName || item.createdBy?.name;

            return (
              <Pressable
                key={item.id}
                onPress={() => onOpenDraft(item.id)}
                style={({ pressed }) => [
                  styles.draftCard,
                  isDiscarded && styles.draftCardDiscarded,
                  pressed && styles.draftCardPressed,
                ]}
              >
                <View style={styles.draftTopRow}>
                  <View style={styles.draftTitleGroup}>
                    <Text style={styles.draftNumber}>
                      {item.draftNumber || `D-${String(item.id).slice(-6)}`}
                    </Text>

                    <View
                      style={[
                        styles.typeBadge,
                        isCash ? styles.typeBadgeCash : styles.typeBadgeCredit,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeBadgeText,
                          isCash ? styles.typeBadgeTextCash : styles.typeBadgeTextCredit,
                        ]}
                      >
                        {isCash ? 'Cash' : 'Credit'}
                      </Text>
                    </View>

                    {isDiscarded ? (
                      <View style={styles.discardedBadge}>
                        <Text style={styles.discardedBadgeText}>Discarded</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.draftTotal}>{formatRupees(totalAmount)}</Text>
                </View>

                <View style={styles.draftMetaRow}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    {customerLabel}
                  </Text>
                  <Text style={styles.updatedAt}>
                    {formatRelativeTime(item.updatedAt)}
                  </Text>
                </View>

                <View style={styles.draftFooterRow}>
                  <View style={styles.metaChips}>
                    <Text style={styles.metaDetail}>
                      {lineCount} {lineCount === 1 ? 'item' : 'items'}
                    </Text>
                    {isAdmin && ownerName ? (
                      <Text style={styles.metaDetail} numberOfLines={1}>
                        • {ownerName}
                      </Text>
                    ) : null}
                  </View>

                  <View style={styles.cardActions}>
                    {!isDiscarded ? (
                      <Pressable
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          onRequestDiscard(item);
                        }}
                        accessibilityLabel={`Discard draft ${item.draftNumber || item.id}`}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.discardIconBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Ionicons name="trash-outline" size={16} color={COLORS.error} />
                      </Pressable>
                    ) : null}

                    <View style={styles.openPill}>
                      <Text style={styles.openPillText}>
                        {isDiscarded ? 'View' : 'Resume'}
                      </Text>
                      <Ionicons name="chevron-forward" size={13} color={COLORS.primaryDark} />
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Pagination Bar */}
      {pagination.totalPages > 1 ? (
        <View style={styles.paginationBar}>
          <Pressable
            disabled={!pagination.hasPrev || loading}
            onPress={() => onPageChange(pagination.page - 1)}
            style={[
              styles.pageButton,
              (!pagination.hasPrev || loading) && styles.disabled,
            ]}
          >
            <Ionicons name="chevron-back" size={15} color={COLORS.text} />
            <Text style={styles.pageButtonText}>Prev</Text>
          </Pressable>

          <Text style={styles.pageInfo}>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total})
          </Text>

          <Pressable
            disabled={!pagination.hasNext || loading}
            onPress={() => onPageChange(pagination.page + 1)}
            style={[
              styles.pageButton,
              (!pagination.hasNext || loading) && styles.disabled,
            ]}
          >
            <Text style={styles.pageButtonText}>Next</Text>
            <Ionicons name="chevron-forward" size={15} color={COLORS.text} />
          </Pressable>
        </View>
      ) : null}

      <DiscardDraftModal
        visible={Boolean(discardingDraft)}
        draft={discardingDraft}
        isDiscarding={isDiscarding}
        error={discardError}
        onCancel={onCancelDiscard}
        onConfirm={onConfirmDiscard}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 12.5,
    color: COLORS.muted,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minWidth: 104,
    justifyContent: 'center',
  },
  newBillButtonText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.error,
  },
  filterCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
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
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: COLORS.ink,
    paddingVertical: 6,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  segmentGroup: {
    flexDirection: 'row',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  segmentPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
  },
  segmentPillActive: {
    backgroundColor: COLORS.surface,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  segmentTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  discardedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  discardedToggleActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: '#f5c299',
  },
  discardedToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  discardedToggleTextActive: {
    color: COLORS.primaryDark,
  },
  stateCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 10,
  },
  stateIconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  stateMessage: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 4,
  },
  retryButtonText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
  listStack: {
    gap: 10,
  },
  draftCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  draftCardDiscarded: {
    opacity: 0.72,
    backgroundColor: '#fafafa',
  },
  draftCardPressed: {
    backgroundColor: COLORS.primaryTint,
  },
  draftTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  draftTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  draftNumber: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.teal,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  typeBadgeCash: {
    backgroundColor: COLORS.tealSoft,
    borderColor: '#b7e4df',
  },
  typeBadgeCredit: {
    backgroundColor: '#eff6ff',
    borderColor: '#bfdbfe',
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  typeBadgeTextCash: {
    color: COLORS.teal,
  },
  typeBadgeTextCredit: {
    color: '#1d4ed8',
  },
  discardedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  discardedBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
  },
  draftTotal: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  draftMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  customerName: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  updatedAt: {
    fontSize: 12,
    color: COLORS.subtle,
    fontWeight: '500',
  },
  draftFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  metaChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  metaDetail: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  discardIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  openPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  pageButtonText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  pageInfo: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.5,
  },
});

