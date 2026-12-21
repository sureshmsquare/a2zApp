import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { getVisibleWorkspaceModulesForUser } from '../utils/navigationTabs';
import { COLORS } from '../utils/theme';

const SHOP_ILLUSTRATION = require('../../assets/dashboard-shop-illustration.png');

const WORKSPACE_3D_ICONS = {
  sales: require('../../assets/icon-sales.jpg'),
  inventory: require('../../assets/icon-inventory.jpg'),
  collections: require('../../assets/icon-collections.jpg'),
  reports: require('../../assets/icon-reports.jpg'),
  billing: require('../../assets/icon-billing.jpg'),
  approvals: require('../../assets/icon-approvals.jpg'),
  purchases: require('../../assets/icon-purchases.jpg'),
};

function formatRoleLabel(role) {
  const clean = String(role || 'staff').trim();
  if (!clean) return 'Staff';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

function getDisplayFirstName(name) {
  const stripped = String(name || 'User').replace(/\([^)]*\)/g, ' ').trim();
  const match = stripped.match(/[A-Za-z0-9]+/);
  return match ? match[0] : 'User';
}

export default function DashboardScreen({
  workspaceModules,
  onNavigateTab,
  pendingApprovalsCount = 0,
}) {
  const { user, role, selectedStore, recordActivity } = useAuth();

  const firstName = getDisplayFirstName(user?.name);
  const lowStockLimit = selectedStore?.lowStockAlert ?? 5;
  const defaultTaxRate = selectedStore?.taxSettings?.defaultTaxRate ?? 18;
  const isTaxInclusive = selectedStore?.taxSettings?.isTaxInclusive ?? true;
  const allowNegativeStock = Boolean(selectedStore?.allowNegativeStock);

  const visibleWorkspaceModules = Array.isArray(workspaceModules)
    ? workspaceModules
    : getVisibleWorkspaceModulesForUser(user);

  const badgeCount =
    role === 'admin' && Number(pendingApprovalsCount) > 0
      ? Number(pendingApprovalsCount)
      : 0;

  const canCreateBill =
    role === 'admin' ||
    visibleWorkspaceModules.some((mod) => mod.key === 'billing');

  return (
    <View style={styles.container}>
      {/* Inline Greeting Header Row */}
      <View style={styles.greetingRow}>
        <Text style={styles.greetingTitle} numberOfLines={1}>
          Hello, {firstName}
        </Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleBadgeText}>{formatRoleLabel(role)}</Text>
        </View>
      </View>

      {/* Fixed-Height Orange Gradient Sales Hero Banner */}
      <View style={styles.heroCard}>
        {/* Native layered orange gradient shapes */}
        <View pointerEvents="none" style={styles.heroGradientBase}>
          <View style={styles.heroGlowTopLeft} />
          <View style={styles.heroGlowBottomRight} />
          <View style={styles.heroCurveAccent} />
        </View>

        {/* Left 55%: Sales Summary & New Bill CTA */}
        <View style={styles.heroLeftColumn}>
          <Text style={styles.heroEyebrow} numberOfLines={1}>
            Today&apos;s sales
          </Text>
          <Text
            style={styles.heroAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            ₹0.00
          </Text>

          <View style={styles.heroBillsRow}>
            <Ionicons name="receipt-outline" size={14} color="#fff3e6" />
            <Text style={styles.heroBillsText} numberOfLines={1}>
              0 bills today
            </Text>
          </View>

          {canCreateBill ? (
            <Pressable
              onPress={() => {
                recordActivity();
                if (onNavigateTab) {
                  onNavigateTab('billing', { openNewDraft: true });
                }
              }}
              style={({ pressed }) => [
                styles.newBillButton,
                pressed && styles.newBillButtonPressed,
              ]}
            >
              <Ionicons name="add" size={17} color={COLORS.primary} />
              <Text style={styles.newBillButtonText}>New bill</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Right 45%: Bounded Contained 3D Storefront Illustration */}
        <View style={styles.heroRightArtwork}>
          <Image
            source={SHOP_ILLUSTRATION}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={styles.heroShopImage}
          />
        </View>
      </View>

      {/* Stock Alert & Default GST KPI Pair */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <Ionicons name="warning-outline" size={18} color={COLORS.primary} />
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Stock alert
            </Text>
          </View>
          <Text
            style={styles.kpiValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
          >
            ≤ {lowStockLimit} units
          </Text>
          <Text style={styles.kpiCaption} numberOfLines={1}>
            {allowNegativeStock ? 'Negative stock on' : 'Negative stock off'}
          </Text>
        </View>

        <View style={styles.kpiCard}>
          <View style={styles.kpiHeaderRow}>
            <Ionicons name="pricetag-outline" size={18} color={COLORS.primary} />
            <Text style={styles.kpiLabel} numberOfLines={1}>
              Default GST
            </Text>
          </View>
          <Text style={styles.kpiValue} numberOfLines={1}>
            {defaultTaxRate}%
          </Text>
          <Text style={styles.kpiCaption} numberOfLines={1}>
            {isTaxInclusive ? 'Tax inclusive' : 'Tax added at billing'}
          </Text>
        </View>
      </View>

      {/* Workspace Navigation List */}
      {visibleWorkspaceModules.length > 0 ? (
        <View style={styles.workspaceSection}>
          <Text style={styles.sectionTitle}>Workspace</Text>

          <View style={styles.workspaceCard}>
            {visibleWorkspaceModules.map((mod, idx) => {
              const iconAsset = WORKSPACE_3D_ICONS[mod.key];
              return (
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
                    {iconAsset ? (
                      <Image
                        source={iconAsset}
                        resizeMode="contain"
                        accessibilityIgnoresInvertColors
                        style={styles.module3dIcon}
                      />
                    ) : (
                      <View style={styles.moduleIconFallback}>
                        <Ionicons name={mod.icon} size={20} color={COLORS.primary} />
                      </View>
                    )}

                    <View style={styles.moduleMeta}>
                      <Text style={styles.moduleTitle}>{mod.title}</Text>
                      <Text style={styles.moduleSubtitle} numberOfLines={1}>
                        {mod.subtitle}
                      </Text>
                    </View>

                    {mod.key === 'approvals' && badgeCount > 0 ? (
                      <View style={styles.pendingPill}>
                        <Text style={styles.pendingPillText}>
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </Text>
                      </View>
                    ) : null}

                    <Ionicons name="chevron-forward" size={18} color="#64748b" />
                  </Pressable>
                </React.Fragment>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 2,
    marginTop: 2,
  },
  greetingTitle: {
    fontSize: 25,
    fontWeight: '800',
    color: '#0b1220',
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  roleBadge: {
    backgroundColor: '#fdf2e6',
    borderWidth: 1,
    borderColor: '#e8c49f',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  heroCard: {
    width: '100%',
    height: 180,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#f57114',
    flexDirection: 'row',
    alignItems: 'stretch',
    position: 'relative',
    shadowColor: '#f56e10',
    shadowOpacity: 0.24,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  heroGradientBase: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  heroGlowTopLeft: {
    position: 'absolute',
    top: -60,
    left: -40,
    width: 240,
    height: 220,
    borderRadius: 120,
    backgroundColor: '#ff9633',
    opacity: 0.65,
  },
  heroGlowBottomRight: {
    position: 'absolute',
    bottom: -70,
    right: -30,
    width: 220,
    height: 190,
    borderRadius: 110,
    backgroundColor: '#e45c05',
    opacity: 0.45,
  },
  heroCurveAccent: {
    position: 'absolute',
    top: -24,
    right: -18,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: '#ffab52',
    opacity: 0.22,
  },
  heroLeftColumn: {
    width: '55%',
    paddingLeft: 18,
    paddingRight: 4,
    paddingVertical: 16,
    justifyContent: 'center',
    zIndex: 2,
  },
  heroEyebrow: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff8ef',
  },
  heroAmount: {
    fontSize: 29,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.7,
    marginTop: 2,
  },
  heroBillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  heroBillsText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff3e6',
    flexShrink: 1,
  },
  newBillButton: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    borderRadius: 999,
    paddingHorizontal: 15,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    shadowColor: '#0f172a',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  newBillButtonPressed: {
    opacity: 0.88,
  },
  newBillButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0b1220',
  },
  heroRightArtwork: {
    width: '45%',
    height: '100%',
    paddingRight: 6,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  heroShopImage: {
    width: '100%',
    height: '100%',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 12,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#f1e5d8',
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  kpiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  kpiLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1e293b',
    flexShrink: 1,
  },
  kpiValue: {
    fontSize: 21,
    fontWeight: '800',
    color: '#0b1220',
    marginTop: 8,
    letterSpacing: -0.4,
  },
  kpiCaption: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 3,
  },
  workspaceSection: {
    gap: 10,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0b1220',
    paddingHorizontal: 2,
    letterSpacing: -0.3,
  },
  workspaceCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#f1e5d8',
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  moduleRowPressed: {
    opacity: 0.72,
  },
  module3dIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  moduleIconFallback: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleMeta: {
    flex: 1,
    gap: 2,
  },
  moduleTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0b1220',
  },
  moduleSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
  },
  divider: {
    height: 1,
    backgroundColor: '#f3ebe2',
  },
  pendingPill: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingPillText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
});
