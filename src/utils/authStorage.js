import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

// SecureStore keys must contain only alphanumeric characters, '.', '-', and '_'
export const TOKEN_KEY = 'retaila2z.auth.token';

// Non-sensitive AsyncStorage preference keys (NEVER store auth tokens here)
export const ACTIVE_STORE_ID_KEY = 'retaila2z.pref.active_store_id';
export const BIOMETRIC_LOCK_ENABLED_KEY = 'retaila2z.pref.biometric_lock_enabled';
export const LAST_ACTIVITY_AT_KEY = 'retaila2z.pref.last_activity_at';

let inMemoryAccessToken = null;
let inMemoryStoreId = null;

async function isSecureStoreSupported() {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

export function getInMemoryAccessToken() {
  return inMemoryAccessToken;
}

export function getInMemoryStoreId() {
  return inMemoryStoreId;
}

export async function setAccessToken(token) {
  inMemoryAccessToken = token || null;
  if (!(await isSecureStoreSupported())) {
    return;
  }

  try {
    if (inMemoryAccessToken) {
      await SecureStore.setItemAsync(TOKEN_KEY, inMemoryAccessToken, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // Keep memory state updated even if platform keystore rejects write
  }
}

export async function getAccessToken() {
  if (inMemoryAccessToken) {
    return inMemoryAccessToken;
  }

  if (!(await isSecureStoreSupported())) {
    return inMemoryAccessToken;
  }

  try {
    const storedToken = await SecureStore.getItemAsync(TOKEN_KEY);
    inMemoryAccessToken = storedToken || null;
    return inMemoryAccessToken;
  } catch {
    return inMemoryAccessToken;
  }
}

export async function setActiveStoreId(storeId) {
  inMemoryStoreId = storeId || null;
  try {
    if (inMemoryStoreId) {
      await AsyncStorage.setItem(ACTIVE_STORE_ID_KEY, String(inMemoryStoreId));
    } else {
      await AsyncStorage.removeItem(ACTIVE_STORE_ID_KEY);
    }
  } catch {
    // AsyncStorage write failure falls back to in-memory store ID
  }
}

export async function getActiveStoreId() {
  if (inMemoryStoreId) {
    return inMemoryStoreId;
  }

  try {
    const storedStoreId = await AsyncStorage.getItem(ACTIVE_STORE_ID_KEY);
    inMemoryStoreId = storedStoreId || null;
    return inMemoryStoreId;
  } catch {
    return inMemoryStoreId;
  }
}

export async function setLastActivityAt(timestampMs) {
  try {
    if (typeof timestampMs === 'number' && Number.isFinite(timestampMs)) {
      await AsyncStorage.setItem(LAST_ACTIVITY_AT_KEY, String(timestampMs));
    } else {
      await AsyncStorage.removeItem(LAST_ACTIVITY_AT_KEY);
    }
  } catch {
    // Ignore preference storage errors
  }
}

export async function getLastActivityAt() {
  try {
    const raw = await AsyncStorage.getItem(LAST_ACTIVITY_AT_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function setBiometricLockEnabled(enabled) {
  try {
    await AsyncStorage.setItem(BIOMETRIC_LOCK_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore preference storage errors
  }
}

export async function isBiometricLockEnabled() {
  try {
    const raw = await AsyncStorage.getItem(BIOMETRIC_LOCK_ENABLED_KEY);
    return raw === 'true';
  } catch {
    return false;
  }
}

export async function clearAuthSession({ clearBiometricPref = true } = {}) {
  inMemoryAccessToken = null;
  inMemoryStoreId = null;

  if (await isSecureStoreSupported()) {
    try {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    } catch {
      // Best-effort cleanup
    }
  }

  const keysToRemove = [ACTIVE_STORE_ID_KEY, LAST_ACTIVITY_AT_KEY];
  if (clearBiometricPref) {
    keysToRemove.push(BIOMETRIC_LOCK_ENABLED_KEY);
  }

  try {
    await AsyncStorage.multiRemove(keysToRemove);
  } catch {
    // Best-effort cleanup
  }
}

