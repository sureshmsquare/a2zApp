import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

function getInitials(name) {
  const stripped = String(name || '').replace(/\([^)]*\)/g, ' ').trim();
  const words = stripped.match(/[A-Za-z]+/g) || String(name || '').match(/[A-Za-z]+/g) || [];
  if (words.length === 0) return 'U';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export default function ProfileScreen({ onBack }) {
  const {
    user,
    role,
    stores,
    permissions,
    selectedStore,
    biometricEnabled,
    biometricAvailable,
    biometricLabel,
    clearSelectedStore,
    toggleBiometricLock,
    logout,
    recordActivity,
  } = useAuth();

  const [loggingOut, setLoggingOut] = useState(false);
  const [bioError, setBioError] = useState('');

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleToggleBiometrics = async (nextValue) => {
    setBioError('');
    recordActivity();
    const res = await toggleBiometricLock(nextValue);
    if (!res?.success && res?.error) {
      setBioError(res.error);
    }
  };

  const displayPermissions =
    role === 'admin'
      ? ['All Modules (Admin)']
      : permissions.length > 0
        ? permissions
        : ['Standard Workspace Access'];

  return (
    <View style={styles.container}>
      {/* Section Header Row */}
      <View style={styles.topRow}>
        <Pressable
          onPress={() => {
            recordActivity();
            onBack?.();
          }}
          hitSlop={8}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={18} color={COLORS.text} />
          <Text style={styles.backText}>Dashboard</Text>
        </Pressable>
        <Text style={styles.pageTitle}>Profile</Text>
      </View>

      {/* User Identity Card */}
      <View style={styles.card}>
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.name)}</Text>
          </View>
          <View style={styles.identityMeta}>
            <Text style={styles.userName}>{user?.name || 'Authorized User'}</Text>
            <Text style={styles.userContact}>
              {user?.email || user?.mobile || 'Staff Account'}
            </Text>
            {user?.email && user?.mobile ? (
              <Text style={styles.userSubContact}>{user.mobile}</Text>
            ) : null}
          </View>
          <View style={styles.rolePill}>
            <Text style={styles.rolePillText}>{String(role || 'staff').toUpperCase()}</Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.permSection}>
          <Text style={styles.cardSectionLabel}>MODULE PERMISSIONS</Text>
          <View style={styles.chipWrap}>
            {displayPermissions.map((perm) => (
              <View key={perm} style={styles.chip}>
                <Text style={styles.chipText}>{perm}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Active Store Card */}
      <View style={styles.card}>
        <Text style={styles.cardSectionLabel}>ACTIVE STORE</Text>
        <View style={styles.storeRow}>
          <View style={styles.storeIconWrap}>
            <Ionicons name="storefront-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={styles.storeInfo}>
            <Text style={styles.storeName}>{selectedStore?.name || 'RetailA2Z Store'}</Text>
            <Text style={styles.storeMeta}>
              {stores.length > 1
                ? `${stores.length} store branches available`
                : 'Primary assigned branch'}
            </Text>
          </View>
          {stores.length > 1 ? (
            <Pressable
              onPress={clearSelectedStore}
              style={({ pressed }) => [
                styles.switchButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.switchButtonText}>Switch Store</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Device Security Card */}
      <View style={styles.card}>
        <Text style={styles.cardSectionLabel}>DEVICE SECURITY</Text>
        <View style={styles.securityRow}>
          <View style={styles.securityIconWrap}>
            <Ionicons name="finger-print-outline" size={20} color={COLORS.teal} />
          </View>
          <View style={styles.securityMeta}>
            <Text style={styles.securityTitle}>Unlock with {biometricLabel}</Text>
            <Text style={styles.securitySubtitle}>
              {biometricAvailable
                ? 'Require biometric confirmation when opening or resuming the app. Sessions lock automatically after 60 minutes of inactivity.'
                : 'Biometric hardware is unavailable or not enrolled. 60-minute inactivity timeout stays active.'}
            </Text>
          </View>
          <Switch
            value={biometricEnabled}
            onValueChange={handleToggleBiometrics}
            disabled={!biometricAvailable}
            trackColor={{ false: COLORS.borderStrong, true: '#fdba74' }}
            thumbColor={biometricEnabled ? COLORS.primary : '#f8fafc'}
          />
        </View>
        {bioError ? <Text style={styles.errorText}>{bioError}</Text> : null}
      </View>

      {/* Logout Button */}
      <Pressable
        onPress={handleLogout}
        disabled={loggingOut}
        style={({ pressed }) => [
          styles.logoutButton,
          (pressed || loggingOut) && styles.pressed,
        ]}
      >
        {loggingOut ? (
          <ActivityIndicator color="#ffffff" size="small" />
        ) : (
          <>
            <Ionicons name="log-out-outline" size={18} color="#ffffff" />
            <Text style={styles.logoutText}>Logout</Text>
          </>
        )}
      </Pressable>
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
    justifyContent: 'space-between',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingRight: 8,
  },
  backText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  pageTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  identityMeta: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
  },
  userContact: {
    fontSize: 13,
    color: COLORS.muted,
  },
  userSubContact: {
    fontSize: 12,
    color: COLORS.subtle,
  },
  rolePill: {
    backgroundColor: COLORS.tealSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rolePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.teal,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  permSection: {
    gap: 8,
  },
  cardSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: COLORS.subtle,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text,
    textTransform: 'capitalize',
  },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  storeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeInfo: {
    flex: 1,
    gap: 2,
  },
  storeName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.ink,
  },
  storeMeta: {
    fontSize: 12.5,
    color: COLORS.muted,
  },
  switchButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
  },
  switchButtonText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  securityIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityMeta: {
    flex: 1,
    gap: 3,
  },
  securityTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  securitySubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    lineHeight: 17,
  },
  errorText: {
    fontSize: 12.5,
    color: COLORS.error,
  },
  logoutButton: {
    height: 48,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  logoutText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
  },
});

