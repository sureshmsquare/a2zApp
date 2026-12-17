import { useCallback, useEffect, useState } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';

async function readDeviceBiometricCapabilities() {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = hasHardware ? await LocalAuthentication.isEnrolledAsync() : false;
    const supportedTypes = hasHardware
      ? await LocalAuthentication.supportedAuthenticationTypesAsync()
      : [];

    let label = 'Biometrics';
    if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      label = 'Face ID / Face Unlock';
    } else if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      label = 'Fingerprint / Touch ID';
    }

    return {
      checked: true,
      hasHardware,
      isEnrolled,
      supportedTypes,
      label,
    };
  } catch {
    return {
      checked: true,
      hasHardware: false,
      isEnrolled: false,
      supportedTypes: [],
      label: 'Biometrics',
    };
  }
}

export function useBiometrics() {
  const [capabilities, setCapabilities] = useState({
    checked: false,
    hasHardware: false,
    isEnrolled: false,
    supportedTypes: [],
    label: 'Biometrics',
  });

  const refreshCapabilities = useCallback(async () => {
    const next = await readDeviceBiometricCapabilities();
    setCapabilities(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    readDeviceBiometricCapabilities().then((next) => {
      if (active) {
        setCapabilities(next);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const authenticate = useCallback(async (promptMessage = 'Unlock RetailA2Z') => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancel',
        fallbackLabel: 'Use Device Passcode',
        disableDeviceFallback: false,
      });

      if (result?.success) {
        return { success: true };
      }

      return {
        success: false,
        error:
          result?.error === 'user_cancel' || result?.error === 'system_cancel'
            ? 'Authentication cancelled.'
            : 'Biometric verification failed. Please try again or sign in with password.',
      };
    } catch {
      return {
        success: false,
        error: 'Biometric authentication is unavailable on this device.',
      };
    }
  }, []);

  return {
    ...capabilities,
    isAvailable: capabilities.hasHardware && capabilities.isEnrolled,
    refreshCapabilities,
    authenticate,
  };
}
