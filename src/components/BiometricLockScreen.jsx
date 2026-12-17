import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

export default function BiometricLockScreen() {
  const { user, biometricLabel, unlockWithBiometrics, logout } = useAuth();
  const [errorMsg, setErrorMsg] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const handleUnlock = useCallback(async () => {
    setErrorMsg('');
    setUnlocking(true);
    try {
      const res = await unlockWithBiometrics();
      if (!res?.success && res?.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setUnlocking(false);
    }
  }, [unlockWithBiometrics]);

  useEffect(() => {
    let active = true;
    unlockWithBiometrics().then((res) => {
      if (active && !res?.success && res?.error) {
        setErrorMsg(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, [unlockWithBiometrics]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Ionicons name="finger-print-outline" size={30} color={COLORS.primary} />
          </View>

          <Text style={styles.title}>Workspace Locked</Text>
          <Text style={styles.subtitle}>
            Verify {biometricLabel} to continue as {user?.name || 'your account'}.
          </Text>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={COLORS.error} />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={handleUnlock}
            disabled={unlocking}
            style={({ pressed }) => [
              styles.primaryButton,
              (pressed || unlocking) && styles.primaryButtonPressed,
            ]}
          >
            {unlocking ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <>
                <Ionicons name="lock-open-outline" size={18} color="#ffffff" />
                <Text style={styles.primaryButtonText}>Unlock with {biometricLabel}</Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={() => logout()}
            disabled={unlocking}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Sign out & use password</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.mintBg,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  errorBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.error,
  },
  primaryButton: {
    width: '100%',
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
  secondaryButton: {
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.muted,
  },
});
