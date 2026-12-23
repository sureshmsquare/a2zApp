import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../hooks/useAuth';
import { COLORS } from '../utils/theme';

const STOREFRONT_HERO = require('../../assets/login-storefront-bg.jpg');
const RETAIL_A2Z_LOGO = require('../../assets/branding/retaila2z-logo-clean.png');
const POWERED_BY_LOGO = require('../../assets/branding/a2z-logo-poweredby-clean.png');
const LOGO_ASPECT_RATIO = 1363 / 408;
const HERO_ASPECT_RATIO = 864 / 1152;
const HERO_ROOF_TOP_RATIO = 0.305;
const HERO_STEP_BOTTOM_RATIO = 0.735;
const SHEET_OVERLAP = 26;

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
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ identifier: '', password: '' });
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const heroRenderWidth = Math.min(windowWidth, 480);
  const naturalHeroHeight = Math.round(heroRenderWidth / HERO_ASPECT_RATIO);
  const logoWidth = Math.min(248, Math.max(190, Math.round(heroRenderWidth * 0.64)));
  const logoHeight = Math.round(logoWidth / LOGO_ASPECT_RATIO);
  const headerTopPadding = Math.max(insets.top, 12) + 10;
  const headerReserveHeight = headerTopPadding + logoHeight + 12;
  const storefrontSpan = Math.round(
    naturalHeroHeight * (HERO_STEP_BOTTOM_RATIO - HERO_ROOF_TOP_RATIO)
  );
  const heroHeight = Math.max(
    headerReserveHeight + storefrontSpan + SHEET_OVERLAP + 14,
    Math.round(naturalHeroHeight * 0.76)
  );
  const heroImageTop =
    heroHeight - SHEET_OVERLAP - 4 - Math.round(naturalHeroHeight * HERO_STEP_BOTTOM_RATIO);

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
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* Top Illustrated Storefront Hero */}
          <View style={[styles.heroSection, { height: heroHeight }]}>
            <View style={styles.heroGroundTint} />
            <Image
              source={STOREFRONT_HERO}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
              style={[
                styles.heroImage,
                {
                  width: heroRenderWidth,
                  height: naturalHeroHeight,
                  top: heroImageTop,
                },
              ]}
            />

            <View style={[styles.brandOverlay, { paddingTop: headerTopPadding }]}>
              <Image
                source={RETAIL_A2Z_LOGO}
                resizeMode="contain"
                accessibilityLabel="RetailA2Z - Billing & CRM. Simplified."
                accessibilityIgnoresInvertColors
                style={{ width: logoWidth, height: logoHeight }}
              />
            </View>
          </View>

          {/* Rounded Full-Width White Login Bottom Sheet */}
          <View
            style={[
              styles.sheetCard,
              { paddingBottom: Math.max(insets.bottom, 16) + 16 },
            ]}
          >
            <View style={styles.sheetInner}>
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
                    size={19}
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
                    size={19}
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
                    <Ionicons name="arrow-forward" size={19} color="#ffffff" />
                  </>
                )}
              </Pressable>
            </View>

            {/* Login Footer */}
            <View style={styles.footerWrap}>
              <View style={styles.poweredByRow}>
                <Image
                  source={POWERED_BY_LOGO}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={styles.poweredByLogo}
                />
                <Text style={styles.poweredByText}>
                  Powered by{' '}
                  <Text style={styles.poweredByBrand}>MSquare Software</Text>
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.surface,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: '#fef0e5',
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: COLORS.surface,
  },
  heroSection: {
    width: '100%',
    backgroundColor: '#fef0e5',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  heroGroundTint: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '42%',
    backgroundColor: '#ffdbae',
  },
  heroImage: {
    position: 'absolute',
    alignSelf: 'center',
  },
  brandOverlay: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 2,
  },
  sheetCard: {
    flex: 1,
    justifyContent: 'space-between',
    marginTop: -SHEET_OVERLAP,
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 28,
    paddingHorizontal: 24,
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  sheetInner: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  footerWrap: {
    width: '100%',
    alignItems: 'center',
    marginTop: 28,
  },
  poweredByRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  poweredByLogo: {
    width: 30,
    height: 30,
  },
  poweredByText: {
    fontSize: 13.5,
    fontWeight: '400',
    color: '#475569',
  },
  poweredByBrand: {
    fontWeight: '700',
    color: '#1e293b',
  },
  cardTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0b1220',
    letterSpacing: -0.6,
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 14,
    color: COLORS.muted,
    marginBottom: 22,
    lineHeight: 20,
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
    marginBottom: 16,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0b1220',
    marginBottom: 8,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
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
    marginTop: 8,
    height: 54,
    borderRadius: 15,
    backgroundColor: '#f96d12',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#f96d12',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  submitButtonPressed: {
    opacity: 0.88,
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 16.5,
    fontWeight: '700',
  },
});
