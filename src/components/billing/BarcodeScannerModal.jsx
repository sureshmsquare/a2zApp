import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { itemApi } from '../../api/itemApi';
import { classifyBillingError } from '../../utils/billingHelpers';
import {
  ERROR_FEEDBACK_DURATION_MS,
  SCAN_COOLDOWN_MS,
  SUCCESS_FRAME_DURATION_MS,
  SUCCESS_OVERLAY_DURATION_MS,
  createScannerAudioPlayer,
  extractAddedLineQuantity,
  playScanSuccessSound,
  releaseScannerAudioPlayer,
  triggerScanSuccessHaptic,
} from '../../utils/scannerFeedback';
import { COLORS } from '../../utils/theme';

const SUPPORTED_BARCODE_TYPES = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'qr',
  'itf14',
  'codabar',
  'datamatrix',
  'pdf417',
  'aztec',
];

export default function BarcodeScannerModal({
  visible,
  onClose,
  onAddScannedItem,
  disabled = false,
}) {
  const { recordActivity } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const [appState, setAppState] = useState(() => AppState?.currentState || 'active');

  const [torchOn, setTorchOn] = useState(false);
  const [continuousMode, setContinuousMode] = useState(true);
  const [manualCode, setManualCode] = useState('');
  const [inFlightCount, setInFlightCount] = useState(0);
  const [isManualPending, setIsManualPending] = useState(false);
  const [frameStatus, setFrameStatus] = useState('idle'); // 'idle' | 'success' | 'error'
  const [overlayFeedback, setOverlayFeedback] = useState(null); // { type: 'success' | 'error', message }
  const [scanStatus, setScanStatus] = useState(null); // { type: 'success' | 'error', message }
  const [scannedCount, setScannedCount] = useState(0);

  const inFlightCodesRef = useRef(new Set());
  const lastAcceptedAtRef = useRef(new Map());
  const frameTimerRef = useRef(null);
  const overlayTimerRef = useRef(null);
  const playerRef = useRef(null);
  const isMountedRef = useRef(true);
  const visibleRef = useRef(visible);

  const clearFeedbackTimers = useCallback(() => {
    if (frameTimerRef.current) {
      clearTimeout(frameTimerRef.current);
      frameTimerRef.current = null;
    }
    if (overlayTimerRef.current) {
      clearTimeout(overlayTimerRef.current);
      overlayTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearFeedbackTimers();
    };
  }, [clearFeedbackTimers]);

  useEffect(() => {
    visibleRef.current = visible;
    if (!visible) {
      clearFeedbackTimers();
      inFlightCodesRef.current.clear();
      lastAcceptedAtRef.current.clear();
    }
  }, [visible, clearFeedbackTimers]);

  // Preload offline POS beep player while modal is visible and release cleanly on close/unmount
  useEffect(() => {
    if (!visible) return undefined;
    const player = createScannerAudioPlayer();
    playerRef.current = player;

    return () => {
      if (playerRef.current === player) {
        playerRef.current = null;
      }
      releaseScannerAudioPlayer(player);
    };
  }, [visible]);

  useEffect(() => {
    if (!AppState || typeof AppState.addEventListener !== 'function') {
      return undefined;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState || 'active');
    });
    return () => {
      sub?.remove?.();
    };
  }, []);

  const showSuccessFeedback = useCallback(
    (productName, totalQty) => {
      clearFeedbackTimers();
      playScanSuccessSound(playerRef.current);
      triggerScanSuccessHaptic();

      const msg = `✓ ${productName} added (+1) | Qty: ${totalQty}`;
      if (!isMountedRef.current) return;

      setFrameStatus('success');
      setOverlayFeedback({ type: 'success', message: msg });
      setScanStatus({ type: 'success', message: msg });

      frameTimerRef.current = setTimeout(() => {
        frameTimerRef.current = null;
        if (isMountedRef.current) {
          setFrameStatus('idle');
        }
      }, SUCCESS_FRAME_DURATION_MS);

      overlayTimerRef.current = setTimeout(() => {
        overlayTimerRef.current = null;
        if (isMountedRef.current) {
          setOverlayFeedback(null);
        }
      }, SUCCESS_OVERLAY_DURATION_MS);
    },
    [clearFeedbackTimers]
  );

  const showErrorFeedback = useCallback(
    (message) => {
      clearFeedbackTimers();
      if (!isMountedRef.current) return;

      setFrameStatus('error');
      setOverlayFeedback({ type: 'error', message });
      setScanStatus({ type: 'error', message });

      frameTimerRef.current = setTimeout(() => {
        frameTimerRef.current = null;
        if (isMountedRef.current) {
          setFrameStatus('idle');
        }
      }, ERROR_FEEDBACK_DURATION_MS);

      overlayTimerRef.current = setTimeout(() => {
        overlayTimerRef.current = null;
        if (isMountedRef.current) {
          setOverlayFeedback(null);
        }
      }, ERROR_FEEDBACK_DURATION_MS);
    },
    [clearFeedbackTimers]
  );

  const handleClose = useCallback(() => {
    clearFeedbackTimers();
    inFlightCodesRef.current.clear();
    lastAcceptedAtRef.current.clear();
    setTorchOn(false);
    setInFlightCount(0);
    setIsManualPending(false);
    setFrameStatus('idle');
    setOverlayFeedback(null);
    setScanStatus(null);
    setManualCode('');
    setScannedCount(0);
    onClose?.();
  }, [clearFeedbackTimers, onClose]);

  const processBarcodeValue = useCallback(
    async (rawCode, { fromCamera = false } = {}) => {
      const cleanCode = String(rawCode || '').trim();
      if (!cleanCode || disabled || !visibleRef.current) {
        return;
      }

      // Per-barcode in-flight guard blocks concurrent async duplicates without blocking other codes
      if (inFlightCodesRef.current.has(cleanCode)) {
        return;
      }

      // 1000ms per-barcode cooldown ignores duplicate camera scans without restarting cooldown
      const now = Date.now();
      const lastAcceptedAt = lastAcceptedAtRef.current.get(cleanCode);
      if (fromCamera && lastAcceptedAt !== undefined && now - lastAcceptedAt < SCAN_COOLDOWN_MS) {
        return;
      }

      inFlightCodesRef.current.add(cleanCode);
      if (isMountedRef.current) {
        setInFlightCount(inFlightCodesRef.current.size);
        if (!fromCamera) {
          setIsManualPending(true);
        }
      }
      recordActivity?.();

      try {
        const scanRes = await itemApi.scanItem(cleanCode);
        const item = scanRes?.data || scanRes?.item;
        const itemId = item?._id || item?.id || item?.itemId;

        if (!itemId) {
          if (isMountedRef.current && visibleRef.current) {
            showErrorFeedback(`No active item found for code "${cleanCode}".`);
          }
          return;
        }

        if (item.isActive === false) {
          if (isMountedRef.current && visibleRef.current) {
            showErrorFeedback(
              `Item "${item.name || cleanCode}" is inactive and cannot be billed.`
            );
          }
          return;
        }

        const addRes = await onAddScannedItem?.({
          itemId,
          quantity: 1,
          unitType: 'UNIT',
        });

        if (!isMountedRef.current || !visibleRef.current) return;

        if (addRes?.success === false) {
          showErrorFeedback(addRes?.message || 'Unable to add scanned item to draft.');
          return;
        }

        // Mark cooldown only after item addition is accepted so failed scans stay immediately retryable
        lastAcceptedAtRef.current.set(cleanCode, Date.now());
        const productName = item.name || cleanCode;
        const updatedQty = extractAddedLineQuantity(addRes, itemId, 'UNIT');

        setScannedCount((prev) => prev + 1);
        showSuccessFeedback(productName, updatedQty);

        if (!fromCamera) {
          setManualCode('');
        }

        if (!continuousMode) {
          handleClose();
        }
      } catch (err) {
        const classified = classifyBillingError(
          err,
          `No active item found for code "${cleanCode}".`
        );
        if (isMountedRef.current && visibleRef.current) {
          showErrorFeedback(classified.message);
        }
      } finally {
        inFlightCodesRef.current.delete(cleanCode);
        if (isMountedRef.current) {
          setInFlightCount(inFlightCodesRef.current.size);
          if (!fromCamera) {
            setIsManualPending(false);
          }
        }
      }
    },
    [
      continuousMode,
      disabled,
      handleClose,
      onAddScannedItem,
      recordActivity,
      showErrorFeedback,
      showSuccessFeedback,
    ]
  );

  const handleCameraBarcodeScanned = useCallback(
    (result) => {
      const code = result?.data;
      if (!code) return undefined;
      return processBarcodeValue(code, { fromCamera: true });
    },
    [processBarcodeValue]
  );

  const isAppActive = appState === 'active';
  const hasPermission = Boolean(permission?.granted);
  const canRenderCamera = Boolean(visible && isAppActive && hasPermission);

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Ionicons name="barcode-outline" size={20} color={COLORS.primary} />
              </View>
              <View>
                <Text style={styles.title}>Scan Barcode / QR</Text>
                <Text style={styles.subtitle}>
                  {scannedCount > 0
                    ? `${scannedCount} scanned this session`
                    : 'Scan product barcode or enter code manually'}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleClose}
              hitSlop={8}
              accessibilityLabel="Close barcode scanner"
            >
              <Ionicons name="close" size={22} color={COLORS.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* Continuous Mode + Torch Bar */}
            <View style={styles.controlsBar}>
              <View style={styles.switchGroup}>
                <Text style={styles.switchLabel}>Continuous scan</Text>
                <Switch
                  value={continuousMode}
                  onValueChange={setContinuousMode}
                  trackColor={{ false: '#cbd5e1', true: '#fdba74' }}
                  thumbColor={continuousMode ? COLORS.primary : '#f8fafc'}
                />
              </View>

              {hasPermission ? (
                <Pressable
                  onPress={() => setTorchOn((prev) => !prev)}
                  style={[styles.torchBtn, torchOn && styles.torchBtnActive]}
                >
                  <Ionicons
                    name={torchOn ? 'flashlight' : 'flashlight-outline'}
                    size={16}
                    color={torchOn ? COLORS.primaryDark : COLORS.text}
                  />
                  <Text style={styles.torchText}>{torchOn ? 'Flash On' : 'Flash'}</Text>
                </Pressable>
              ) : null}
            </View>

            {/* Camera Preview Viewport */}
            <View style={styles.cameraBox}>
              {!hasPermission ? (
                <View style={styles.permissionBox}>
                  <Ionicons name="camera-outline" size={32} color={COLORS.primary} />
                  <Text style={styles.permissionTitle}>
                    Camera permission is needed to scan barcodes
                  </Text>
                  <Text style={styles.permissionSubtitle}>
                    {permission?.canAskAgain === false
                      ? 'Camera access was denied in system settings. Enable it in Settings or enter barcode manually below.'
                      : 'Grant camera access to scan EAN-13, Code128, UPC, or QR codes.'}
                  </Text>
                  {permission?.canAskAgain !== false ? (
                    <Pressable
                      onPress={() => requestPermission?.()}
                      style={({ pressed }) => [styles.grantBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.grantBtnText}>Enable Camera</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : !isAppActive ? (
                <View style={styles.permissionBox}>
                  <Ionicons name="pause-circle-outline" size={30} color={COLORS.muted} />
                  <Text style={styles.permissionSubtitle}>
                    Camera paused while app is in background.
                  </Text>
                </View>
              ) : canRenderCamera ? (
                <CameraView
                  style={styles.cameraView}
                  facing="back"
                  enableTorch={torchOn}
                  barcodeScannerSettings={{ barcodeTypes: SUPPORTED_BARCODE_TYPES }}
                  onBarcodeScanned={disabled ? undefined : handleCameraBarcodeScanned}
                >
                  <View style={styles.reticleOverlay} pointerEvents="none">
                    {overlayFeedback ? (
                      <View
                        testID="scanner-feedback-overlay"
                        style={[
                          styles.previewToast,
                          overlayFeedback.type === 'success'
                            ? styles.previewToastSuccess
                            : styles.previewToastError,
                        ]}
                        accessibilityLiveRegion="polite"
                      >
                        <Text style={styles.previewToastText} numberOfLines={2}>
                          {overlayFeedback.message}
                        </Text>
                      </View>
                    ) : null}

                    <View
                      testID="scanner-frame"
                      style={[
                        styles.reticleFrame,
                        frameStatus === 'success' && styles.reticleFrameSuccess,
                        frameStatus === 'error' && styles.reticleFrameError,
                      ]}
                    />
                    <Text style={styles.reticleHint}>
                      {inFlightCount > 0
                        ? 'Checking barcode...'
                        : 'Align barcode inside frame'}
                    </Text>
                  </View>
                </CameraView>
              ) : null}
            </View>

            {/* Scan Feedback Banner */}
            {scanStatus ? (
              <View
                style={[
                  styles.statusBanner,
                  scanStatus.type === 'success' ? styles.statusSuccess : styles.statusError,
                ]}
              >
                <Ionicons
                  name={
                    scanStatus.type === 'success'
                      ? 'checkmark-circle-outline'
                      : 'alert-circle-outline'
                  }
                  size={17}
                  color={scanStatus.type === 'success' ? COLORS.success : COLORS.error}
                />
                <Text
                  style={[
                    styles.statusText,
                    { color: scanStatus.type === 'success' ? COLORS.success : COLORS.error },
                  ]}
                >
                  {scanStatus.message}
                </Text>
              </View>
            ) : null}

            {/* Manual Barcode Entry Fallback */}
            <View style={styles.manualCard}>
              <Text style={styles.manualLabel}>Manual barcode / product code</Text>
              <View style={styles.manualRow}>
                <TextInput
                  editable={!disabled && !isManualPending}
                  value={manualCode}
                  onChangeText={setManualCode}
                  placeholder="Enter barcode or product code..."
                  placeholderTextColor={COLORS.subtle}
                  style={styles.manualInput}
                  autoCorrect={false}
                  autoCapitalize="characters"
                  returnKeyType="go"
                  onSubmitEditing={() => processBarcodeValue(manualCode, { fromCamera: false })}
                />
                <Pressable
                  disabled={disabled || !manualCode.trim() || isManualPending}
                  onPress={() => processBarcodeValue(manualCode, { fromCamera: false })}
                  style={({ pressed }) => [
                    styles.manualBtn,
                    pressed && styles.pressed,
                    (disabled || !manualCode.trim() || isManualPending) && styles.disabled,
                  ]}
                >
                  {isManualPending ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.manualBtnText}>Add</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              onPress={handleClose}
              style={({ pressed }) => [styles.doneBtn, pressed && styles.pressed]}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '92%',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
    gap: 12,
  },
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
  },
  torchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.background,
  },
  torchBtnActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  torchText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  cameraBox: {
    height: 220,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  cameraView: {
    flex: 1,
  },
  reticleOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.22)',
    paddingHorizontal: 12,
    gap: 10,
  },
  previewToast: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    maxWidth: '94%',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    zIndex: 2,
  },
  previewToastSuccess: {
    backgroundColor: 'rgba(21, 128, 61, 0.94)',
    borderColor: '#4ade80',
  },
  previewToastError: {
    backgroundColor: 'rgba(185, 28, 28, 0.94)',
    borderColor: '#f87171',
  },
  previewToastText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
  },
  reticleFrame: {
    width: '74%',
    height: 110,
    borderWidth: 2.5,
    borderColor: COLORS.primary,
    borderRadius: 14,
    backgroundColor: 'transparent',
  },
  reticleFrameSuccess: {
    borderColor: '#22c55e',
    borderWidth: 3,
    backgroundColor: 'rgba(34, 197, 94, 0.12)',
  },
  reticleFrameError: {
    borderColor: '#ef4444',
    borderWidth: 3,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  reticleHint: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  permissionBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  permissionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  permissionSubtitle: {
    fontSize: 12.5,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
  grantBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 4,
  },
  grantBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: COLORS.successBg,
    borderColor: COLORS.successBorder,
  },
  statusError: {
    backgroundColor: COLORS.errorBg,
    borderColor: COLORS.errorBorder,
  },
  statusText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  manualCard: {
    backgroundColor: COLORS.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  manualLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.text,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    height: 42,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 11,
    fontSize: 13.5,
    color: COLORS.ink,
  },
  manualBtn: {
    minWidth: 74,
    height: 42,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  manualBtnText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    alignItems: 'flex-end',
  },
  doneBtn: {
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  doneBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.48,
  },
});
