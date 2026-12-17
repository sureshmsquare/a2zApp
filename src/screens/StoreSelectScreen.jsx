import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

function formatAddress(address) {
  if (!address) return 'Active Retail Branch';
  if (typeof address === 'string') return address || 'Active Retail Branch';
  const parts = [address.line1, address.city, address.state].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Active Retail Branch';
}

export default function StoreSelectScreen() {
  const { user, stores, selectStore, logout, recordActivity } = useAuth();
  const [selectedId, setSelectedId] = useState(stores?.[0]?.id || null);
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async (storeOverride = null) => {
    const target = storeOverride || stores.find((s) => s.id === selectedId) || stores[0];
    if (!target || submitting) return;

    setSubmitting(true);
    try {
      await selectStore(target);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        onScrollBeginDrag={recordActivity}
      >
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.badge}>
              <Ionicons name="storefront-outline" size={22} color={COLORS.primary} />
            </View>
            <Pressable
              onPress={() => logout()}
              hitSlop={8}
              style={styles.signOutLink}
            >
              <Ionicons name="log-out-outline" size={16} color={COLORS.muted} />
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>

          <Text style={styles.title}>Select store</Text>
          <Text style={styles.subtitle}>
            Choose the active branch for this session.
          </Text>

          {/* Signed-in user summary */}
          <View style={styles.userBanner}>
            <View style={styles.userInfo}>
              <Text style={styles.userName}>{user?.name || 'Authorized User'}</Text>
              <Text style={styles.userRole}>Role: {user?.role || 'staff'}</Text>
            </View>
          </View>

          {stores.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="alert-circle-outline" size={22} color={COLORS.error} />
              <Text style={styles.emptyTitle}>No active store assigned</Text>
              <Text style={styles.emptySubtitle}>
                Please contact your RetailA2Z administrator to link a store to your account.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.storeList}>
                {stores.map((store) => {
                  const isSelected = store.id === selectedId;
                  return (
                    <Pressable
                      key={store.id}
                      onPress={() => {
                        setSelectedId(store.id);
                        recordActivity();
                      }}
                      style={[
                        styles.storeItem,
                        isSelected && styles.storeItemSelected,
                      ]}
                    >
                      <View
                        style={[
                          styles.storeIconWrap,
                          isSelected && styles.storeIconWrapSelected,
                        ]}
                      >
                        <Ionicons
                          name="business-outline"
                          size={20}
                          color={isSelected ? COLORS.primary : COLORS.muted}
                        />
                      </View>

                      <View style={styles.storeMeta}>
                        <Text style={styles.storeName} numberOfLines={1}>
                          {store.name}
                        </Text>
                        <Text style={styles.storeAddress} numberOfLines={2}>
                          {formatAddress(store.address)}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.radioOuter,
                          isSelected && styles.radioOuterSelected,
                        ]}
                      >
                        {isSelected ? <View style={styles.radioInner} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => handleConfirm()}
                disabled={!selectedId || submitting}
                style={({ pressed }) => [
                  styles.primaryButton,
                  (!selectedId || submitting || pressed) && styles.primaryButtonPressed,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <>
                    <Text style={styles.primaryButtonText}>Continue to Workspace</Text>
                    <Ionicons name="arrow-forward" size={18} color="#ffffff" />
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  signOutText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.muted,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13.5,
    color: COLORS.muted,
    marginBottom: 16,
  },
  userBanner: {
    backgroundColor: COLORS.background,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  userInfo: {
    gap: 2,
  },
  userName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ink,
  },
  userRole: {
    fontSize: 12,
    color: COLORS.muted,
    textTransform: 'capitalize',
  },
  storeList: {
    gap: 10,
    marginBottom: 18,
  },
  storeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: 12,
  },
  storeItemSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  storeIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeIconWrapSelected: {
    backgroundColor: COLORS.primarySoft,
  },
  storeMeta: {
    flex: 1,
    gap: 2,
  },
  storeName: {
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  storeAddress: {
    fontSize: 12,
    color: COLORS.muted,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: COLORS.primary,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
  },
  emptyBox: {
    alignItems: 'center',
    padding: 20,
    borderRadius: 14,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.error,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  primaryButton: {
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonPressed: {
    opacity: 0.85,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
});
