import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

function validateIdentifier(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return 'Email or 10-digit mobile number is required';
  }
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  const isMobile = /^\d{10}$/.test(trimmed);
  if (!isEmail && !isMobile) {
    return 'Enter a valid email address or 10-digit mobile number';
  }
  return '';
}

function validatePassword(value) {
  if (!value) {
    return 'Password is required';
  }
  return '';
}

export default function LoginScreen() {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const passwordInputRef = useRef(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ identifier: '', password: '' });
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleIdentifierChange = (text) => {
    setIdentifier(text);
    if (apiError) setApiError('');
    if (sessionNotice) clearSessionNotice();
    if (fieldErrors.identifier) {
      setFieldErrors((prev) => ({ ...prev, identifier: validateIdentifier(text) }));
    }
  };

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (apiError) setApiError('');
    if (sessionNotice) clearSessionNotice();
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: validatePassword(text) }));
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    setApiError('');

    const idErr = validateIdentifier(identifier);
    const passErr = validatePassword(password);
    setFieldErrors({ identifier: idErr, password: passErr });

    if (idErr || passErr) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login(identifier.trim(), password);
    } catch (err) {
      setApiError(err?.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Brand Hero */}
          <View style={styles.brandSection}>
            <View style={styles.brandPill}>
              <View style={styles.brandDot} />
              <Text style={styles.brandPillText}>RETAILA2Z WORKSPACE</Text>
            </View>
            <Text style={styles.heroTitle}>
              Retail<Text style={styles.heroAccent}>A2Z</Text>
            </Text>
            <Text style={styles.heroSubtitle}>
              Billing, Inventory & Collections on the go.
            </Text>
          </View>

          {/* White Login Card */}
          <View style={styles.card}>
            <View style={styles.cardHeaderIcon}>
              <Ionicons name="log-in-outline" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.cardTitle}>Login</Text>
            <Text style={styles.cardSubtitle}>
              Sign in with your email or 10-digit mobile number.
            </Text>

            {sessionNotice ? (
              <View style={styles.noticeBox}>
                <Ionicons name="time-outline" size={18} color={COLORS.primaryDark} />
                <Text style={styles.noticeText}>{sessionNotice}</Text>
              </View>
            ) : null}

            {apiError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Ionicons name="alert-circle-outline" size={18} color={COLORS.error} />
                <Text style={styles.errorBannerText}>{apiError}</Text>
              </View>
            ) : null}

            {/* Identifier Field */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email or mobile number</Text>
              <View
                style={[
                  styles.inputWrapper,
                  fieldErrors.identifier ? styles.inputWrapperError : null,
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={COLORS.subtle}
                  style={styles.leadingIcon}
                />
                <TextInput
                  style={styles.input}
                  value={identifier}
                  onChangeText={handleIdentifierChange}
                  placeholder="Enter email or 10-digit mobile"
                  placeholderTextColor={COLORS.subtle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  editable={!isSubmitting}
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />
              </View>
              {fieldErrors.identifier ? (
                <Text style={styles.fieldErrorText}>{fieldErrors.identifier}</Text>
              ) : null}
            </View>

            {/* Password Field */}
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View
                style={[
                  styles.inputWrapper,
                  fieldErrors.password ? styles.inputWrapperError : null,
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={COLORS.subtle}
                  style={styles.leadingIcon}
                />
                <TextInput
                  ref={passwordInputRef}
                  style={styles.input}
                  value={password}
                  onChangeText={handlePasswordChange}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.subtle}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="password"
                  returnKeyType="done"
                  editable={!isSubmitting}
                  onSubmitEditing={handleSubmit}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeButton}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.muted}
                  />
                </Pressable>
              </View>
              {fieldErrors.password ? (
                <Text style={styles.fieldErrorText}>{fieldErrors.password}</Text>
              ) : null}
            </View>

            {/* Primary Submit Button */}
            <Pressable
              onPress={handleSubmit}
              disabled={isSubmitting}
              style={({ pressed }) => [
                styles.submitButton,
                (pressed || isSubmitting) && styles.submitButtonPressed,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <>
                  <Text style={styles.submitButtonText}>Sign in</Text>
                  <Ionicons name="arrow-forward" size={18} color="#ffffff" />
                </>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.mintBg,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  brandSection: {
    marginBottom: 22,
    paddingHorizontal: 4,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.tealSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    gap: 6,
    marginBottom: 10,
  },
  brandDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.teal,
  },
  brandPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: COLORS.teal,
  },
  heroTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.5,
  },
  heroAccent: {
    color: COLORS.primary,
  },
  heroSubtitle: {
    marginTop: 4,
    fontSize: 14,
    color: COLORS.muted,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeaderIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 13.5,
    color: COLORS.muted,
    marginBottom: 18,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.primarySoft,
    borderColor: '#fed7aa',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.primaryDark,
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.error,
    lineHeight: 18,
  },
  fieldGroup: {
    marginBottom: 15,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 7,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: COLORS.error,
    backgroundColor: '#fffafa',
  },
  leadingIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    color: COLORS.ink,
    height: '100%',
  },
  eyeButton: {
    paddingLeft: 8,
    justifyContent: 'center',
    height: '100%',
  },
  fieldErrorText: {
    marginTop: 5,
    fontSize: 12,
    color: COLORS.error,
  },
  submitButton: {
    marginTop: 6,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitButtonPressed: {
    opacity: 0.85,
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '600',
  },
});

