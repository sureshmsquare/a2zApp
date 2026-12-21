import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SETTINGS_GROUPS, summarizeSettings } from '../../utils/settingsModel';
import { Card, CardSectionLabel, SETTINGS_COLORS } from './SettingsUi';

const HERO_SHOP_IMAGE = require('../../../assets/settings-shop.png');

export default function SettingsHome({
  settings,
  storeName,
  onOpenSection,
  onBackToDashboard,
}) {
  const [query, setQuery] = useState('');
  const summaries = useMemo(() => summarizeSettings(settings), [settings]);

  const trimmedQuery = query.trim().toLowerCase();
  const visibleGroups = useMemo(() => {
    if (!trimmedQuery) return SETTINGS_GROUPS;
    return SETTINGS_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const subtitle = String(summaries[item.key] || '').toLowerCase();
        return (
          item.label.toLowerCase().includes(trimmedQuery) ||
          subtitle.includes(trimmedQuery)
        );
      }),
    })).filter((group) => group.items.length > 0);
  }, [summaries, trimmedQuery]);

  const shopDisplayName =
    settings?.company?.shopName?.trim() || storeName || 'Your Store';
  const cityDisplay = settings?.company?.city?.trim() || '';

  return (
    <View style={styles.container}>
      {/* Compact Header Row */}
      <View style={styles.topRow}>
        {onBackToDashboard ? (
          <Pressable
            onPress={onBackToDashboard}
            hitSlop={8}
            style={styles.backChip}
            accessibilityLabel="Back to Dashboard"
          >
            <Ionicons name="arrow-back" size={16} color={SETTINGS_COLORS.ink} />
            <Text style={styles.backChipText}>Dashboard</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Store Settings</Text>
        </View>
      </View>

      {/* Illustrated Warm Peach Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroCopy}>
          <View style={styles.heroBadge}>
            <Ionicons name="storefront-outline" size={12} color={SETTINGS_COLORS.peachDeep} />
            <Text style={styles.heroBadgeText}>Active store</Text>
          </View>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {shopDisplayName}
          </Text>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            {cityDisplay
              ? `${cityDisplay} · Billing, GST, receipts & staff`
              : 'Configure tax, billing rules, receipts & team access'}
          </Text>
        </View>
        <Image
          source={HERO_SHOP_IMAGE}
          style={styles.heroImage}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </View>

      {/* Search Bar */}
      <View style={styles.searchShell}>
        <Ionicons name="search-outline" size={18} color={SETTINGS_COLORS.subtle} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search settings…"
          placeholderTextColor={SETTINGS_COLORS.subtle}
          style={styles.searchInput}
          accessibilityLabel="Search settings"
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityLabel="Clear settings search"
          >
            <Ionicons name="close-circle" size={18} color={SETTINGS_COLORS.subtle} />
          </Pressable>
        ) : null}
      </View>

      {/* Grouped Navigation Sections */}
      {visibleGroups.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="search-outline" size={24} color={SETTINGS_COLORS.subtle} />
          <Text style={styles.emptyTitle}>No matching setting sections</Text>
          <Text style={styles.emptyHint}>Try searching Company, Tax, Receipt, or Staff.</Text>
        </Card>
      ) : (
        visibleGroups.map((group) => (
          <View key={group.title} style={styles.groupWrap}>
            <CardSectionLabel>{group.title}</CardSectionLabel>
            <Card style={styles.groupCard}>
              {group.items.map((item, idx) => {
                const isLast = idx === group.items.length - 1;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => onOpenSection?.(item.key)}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    style={({ pressed }) => [
                      styles.row,
                      !isLast && styles.rowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={styles.rowIconWrap}>
                      <Ionicons
                        name={item.iconName}
                        size={19}
                        color={SETTINGS_COLORS.orangeDeep}
                      />
                    </View>
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.rowTitle}>{item.label}</Text>
                      <Text style={styles.rowSummary} numberOfLines={1}>
                        {summaries[item.key]}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={SETTINGS_COLORS.subtle}
                    />
                  </Pressable>
                );
              })}
            </Card>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: SETTINGS_COLORS.card,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
  },
  backChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: SETTINGS_COLORS.ink,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: SETTINGS_COLORS.ink,
    letterSpacing: -0.3,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SETTINGS_COLORS.peach,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F6CCA4',
    gap: 10,
    minHeight: 124,
  },
  heroCopy: {
    flex: 1,
    gap: 6,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: SETTINGS_COLORS.peachDeep,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: SETTINGS_COLORS.ink,
    lineHeight: 22,
  },
  heroSubtitle: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
    lineHeight: 17,
  },
  heroImage: {
    width: 96,
    height: 92,
  },
  searchShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: SETTINGS_COLORS.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    paddingHorizontal: 13,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: SETTINGS_COLORS.ink,
    paddingVertical: 8,
  },
  groupWrap: {
    gap: 6,
  },
  groupCard: {
    paddingVertical: 4,
    paddingHorizontal: 12,
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 4,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: SETTINGS_COLORS.line,
  },
  rowPressed: {
    backgroundColor: SETTINGS_COLORS.cardAlt,
    borderRadius: 12,
  },
  rowIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SETTINGS_COLORS.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  rowSummary: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  emptyHint: {
    fontSize: 13,
    color: SETTINGS_COLORS.muted,
  },
});

