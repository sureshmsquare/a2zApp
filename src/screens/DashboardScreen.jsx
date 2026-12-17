import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { getVisibleWorkspaceModulesForUser } from '../utils/navigationTabs';
import { COLORS } from '../utils/theme';

export default function DashboardScreen({ workspaceModules, onNavigateTab }) {
  const { user, role, selectedStore, recordActivity } = useAuth();

  const firstName = String(user?.name || 'User').trim().split(/\s+/)[0];
  const lowStockLimit = selectedStore?.lowStockAlert ?? 5;
  const defaultTaxRate = selectedStore?.taxSettings?.defaultTaxRate ?? 18;
  const isTaxInclusive = selectedStore?.taxSettings?.isTaxInclusive ?? true;
  const allowNegativeStock = Boolean(selectedStore?.allowNegativeStock);

  const visibleWorkspaceModules = Array.isArray(workspaceModules)
    ? workspaceModules
    : getVisibleWorkspaceModulesForUser(user);

  const kpiCards = [
    {
      label: "Today's Sales",
      value: '₹0.00',
      caption: 'Daily revenue summary',
      icon: 'trending-up-outline',
      bg: COLORS.primarySoft,
      color: COLORS.primary,
    },
    {
      label: 'Bills Today',
      value: '0',
      caption: 'Invoices generated today',
      icon: 'receipt-outline',
      bg: COLORS.tealSoft,
      color: COLORS.teal,
    },
    {
      label: 'Stock Alert Rule',
      value: `≤ ${lowStockLimit}`,
      caption: allowNegativeStock ? 'Negative stock ON' : 'Negative stock OFF',
      icon: 'alert-circle-outline',
      bg: COLORS.primarySoft,
      color: COLORS.primary,
    },
    {
      label: 'Default GST',
      value: `${defaultTaxRate}%`,
      caption: isTaxInclusive ? 'Tax inclusive pricing' : 'Tax added at billing',
      icon: 'pricetag-outline',
      bg: COLORS.tealSoft,
      color: COLORS.teal,
    },
  ];

  return (
    <View style={styles.container}>
      {/* Greeting Banner */}
      <View style={styles.greetingCard}>
        <View style={styles.greetingTextWrap}>
          <Text style={styles.greetingEyebrow}>STORE OVERVIEW</Text>
          <Text style={styles.greetingTitle}>Hello, {firstName}</Text>
          <Text style={styles.greetingSubtitle} numberOfLines={1}>
            {selectedStore?.name || 'Active store'}
          </Text>
        </View>
        <View style={styles.rolePill}>
          <Text style={styles.rolePillText}>{String(role || 'staff').toUpperCase()}</Text>
        </View>
      </View>

      {/* Summary KPI Grid */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Key Metrics</Text>
      </View>

      <View style={styles.kpiGrid}>
        {kpiCards.map((item) => (
          <View key={item.label} style={styles.kpiCard}>
            <View style={[styles.kpiIconWrap, { backgroundColor: item.bg }]}>
              <Ionicons name={item.icon} size={18} color={item.color} />
            </View>
            <Text style={styles.kpiValue}>{item.value}</Text>
            <Text style={styles.kpiLabel}>{item.label}</Text>
            <Text style={styles.kpiCaption} numberOfLines={1}>
              {item.caption}
            </Text>
          </View>
        ))}
      </View>

      {visibleWorkspaceModules.length > 0 ? (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Workspace</Text>
          </View>

          <View style={styles.card}>
            {visibleWorkspaceModules.map((mod, idx) => (
              <React.Fragment key={mod.key}>
                {idx > 0 ? <View style={styles.divider} /> : null}
                <Pressable
                  onPress={() => {
                    recordActivity();
                    if (onNavigateTab) {
                      onNavigateTab(mod.tabKey);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.moduleRow,
                    pressed && styles.moduleRowPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.moduleIcon,
                      {
                        backgroundColor:
                          mod.tone === 'orange' ? COLORS.primarySoft : COLORS.tealSoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name={mod.icon}
                      size={19}
                      color={mod.tone === 'orange' ? COLORS.primary : COLORS.teal}
                    />
                  </View>

                  <View style={styles.moduleMeta}>
                    <Text style={styles.moduleTitle}>{mod.title}</Text>
                    <Text style={styles.moduleSubtitle}>{mod.subtitle}</Text>
                  </View>

                  <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
                </Pressable>
              </React.Fragment>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  greetingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  greetingTextWrap: {
    flex: 1,
    gap: 2,
  },
  greetingEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.teal,
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.ink,
  },
  greetingSubtitle: {
    fontSize: 13,
    color: COLORS.muted,
  },
  rolePill: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  sectionHeader: {
    paddingHorizontal: 2,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  kpiIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  kpiValue: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.ink,
  },
  kpiLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  kpiCaption: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  moduleRowPressed: {
    opacity: 0.72,
  },
  moduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleMeta: {
    flex: 1,
    gap: 2,
  },
  moduleTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  moduleSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    lineHeight: 16,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
});

