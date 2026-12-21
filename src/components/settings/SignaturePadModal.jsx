import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import {
  rasterizeSignatureStrokesToPngDataUrl,
  validateSignatureDataUrl,
} from '../../utils/settingsPng';
import { Banner, PrimaryButton, SecondaryButton, SETTINGS_COLORS } from './SettingsUi';

function strokesToSvgPath(points) {
  if (!points || points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
}

export default function SignaturePadModal({
  visible,
  currentSignature = null,
  onPickImage,
  onSaveSignature,
  onClose,
}) {
  const [strokes, setStrokes] = useState([]);
  const [uploadedDataUrl, setUploadedDataUrl] = useState(null);
  const [canvasLayout, setCanvasLayout] = useState({ width: 320, height: 150 });
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');

  const strokesRef = useRef([]);
  const activeStrokeIndexRef = useRef(-1);

  const resetLocalState = () => {
    strokesRef.current = [];
    activeStrokeIndexRef.current = -1;
    setStrokes([]);
    setUploadedDataUrl(null);
    setError('');
  };

  const handleResponderGrant = (evt) => {
    const { locationX, locationY } = evt.nativeEvent;
    setError('');
    setUploadedDataUrl(null);
    const next = [...strokesRef.current, { points: [{ x: locationX, y: locationY }] }];
    activeStrokeIndexRef.current = next.length - 1;
    strokesRef.current = next;
    setStrokes(next);
  };

  const handleResponderMove = (evt) => {
    const idx = activeStrokeIndexRef.current;
    if (idx < 0 || !strokesRef.current[idx]) return;
    const { locationX, locationY } = evt.nativeEvent;
    const existing = strokesRef.current[idx];
    const updatedStroke = {
      points: [...existing.points, { x: locationX, y: locationY }],
    };
    const next = strokesRef.current.slice();
    next[idx] = updatedStroke;
    strokesRef.current = next;
    setStrokes(next);
  };

  const handleResponderRelease = () => {
    activeStrokeIndexRef.current = -1;
  };

  const handleClear = () => {
    setError('');
    setUploadedDataUrl(null);
    strokesRef.current = [];
    activeStrokeIndexRef.current = -1;
    setStrokes([]);
  };

  const handleUploadPress = async () => {
    if (saving || picking || !onPickImage) return;
    setError('');
    setPicking(true);
    try {
      const result = await onPickImage();
      if (result?.canceled) return;
      if (!result?.ok || !result?.dataUrl) {
        setError(result?.error || 'Please upload a PNG or JPEG image (max 300KB).');
        return;
      }
      strokesRef.current = [];
      setStrokes([]);
      setUploadedDataUrl(result.dataUrl);
    } catch (err) {
      setError(err?.message || 'Unable to load the selected image.');
    } finally {
      setPicking(false);
    }
  };

  const handleSave = async () => {
    if (saving || picking) return;
    setError('');

    let finalDataUrl = uploadedDataUrl;
    if (!finalDataUrl) {
      if (strokesRef.current.length === 0) {
        setError('Please draw a signature or upload a PNG/JPEG image before saving.');
        return;
      }
      finalDataUrl = rasterizeSignatureStrokesToPngDataUrl(
        strokesRef.current,
        canvasLayout.width,
        canvasLayout.height
      );
    }

    const checked = validateSignatureDataUrl(finalDataUrl);
    if (!checked.valid || !checked.value) {
      setError(checked.error || 'Please provide a valid PNG or JPEG signature under 300KB.');
      return;
    }

    setSaving(true);
    try {
      const res = await onSaveSignature?.(checked.value);
      if (res?.ok !== false) {
        resetLocalState();
        onClose?.();
      } else {
        setError(res?.error || 'Unable to save signature.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to save signature.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (saving) return;
    resetLocalState();
    onClose?.();
  };

  const hasDrawn = strokes.length > 0;
  const displayUploaded = uploadedDataUrl;

  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="slide"
      onRequestClose={handleCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Authorised Signature</Text>
              <Text style={styles.subtitle}>
                Draw on the pad or upload a PNG / JPEG image (max 300 KB).
              </Text>
            </View>
            <Pressable
              onPress={handleCancel}
              disabled={saving}
              hitSlop={8}
              accessibilityLabel="Close signature dialog"
            >
              <Ionicons name="close" size={22} color={SETTINGS_COLORS.muted} />
            </Pressable>
          </View>

          {error ? <Banner tone="error" text={error} /> : null}

          {displayUploaded ? (
            <View style={styles.uploadPreviewBox}>
              <Image
                source={{ uri: displayUploaded }}
                style={styles.uploadPreviewImg}
                resizeMode="contain"
              />
              <Text style={styles.previewCaption}>Uploaded image ready to save</Text>
            </View>
          ) : (
            <View
              style={styles.canvasWrap}
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                if (width > 0 && height > 0) {
                  setCanvasLayout({ width, height });
                }
              }}
              onStartShouldSetResponder={() => !saving && !picking}
              onMoveShouldSetResponder={() => !saving && !picking}
              onResponderTerminationRequest={() => false}
              onResponderGrant={handleResponderGrant}
              onResponderMove={handleResponderMove}
              onResponderRelease={handleResponderRelease}
              onResponderTerminate={handleResponderRelease}
            >
              <Svg width="100%" height="100%">
                {strokes.map((stroke, idx) => (
                  <Path
                    key={`stroke-${idx}`}
                    d={strokesToSvgPath(stroke.points)}
                    stroke={SETTINGS_COLORS.ink}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                ))}
              </Svg>
              {!hasDrawn ? (
                <View style={styles.canvasPlaceholder} pointerEvents="none">
                  <Ionicons name="pencil-outline" size={20} color={SETTINGS_COLORS.subtle} />
                  <Text style={styles.canvasPlaceholderText}>
                    {currentSignature
                      ? 'Draw a new signature here'
                      : 'Sign cleanly with your finger'}
                  </Text>
                </View>
              ) : null}
            </View>
          )}

          <View style={styles.toolRow}>
            <SecondaryButton
              title="Clear"
              icon="trash-outline"
              onPress={handleClear}
              disabled={saving || picking || (!hasDrawn && !displayUploaded)}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              title={picking ? 'Loading…' : 'Upload image'}
              icon="image-outline"
              onPress={handleUploadPress}
              disabled={saving || picking}
              style={{ flex: 1.25 }}
            />
          </View>

          {picking ? (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color={SETTINGS_COLORS.orangeDeep} />
              <Text style={styles.busyText}>Preparing image…</Text>
            </View>
          ) : null}

          <View style={styles.footerRow}>
            <SecondaryButton
              title="Cancel"
              onPress={handleCancel}
              disabled={saving}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title={saving ? 'Saving…' : 'Save signature'}
              onPress={handleSave}
              disabled={saving || picking}
              loading={saving}
              style={{ flex: 1.4 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 21, 16, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  subtitle: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
    marginTop: 2,
    lineHeight: 17,
  },
  canvasWrap: {
    height: 170,
    backgroundColor: '#FFFDFB',
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: SETTINGS_COLORS.lineStrong,
    overflow: 'hidden',
    position: 'relative',
  },
  canvasPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  canvasPlaceholderText: {
    fontSize: 13,
    color: SETTINGS_COLORS.subtle,
    fontWeight: '500',
  },
  uploadPreviewBox: {
    height: 170,
    backgroundColor: '#FFFDFB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    gap: 6,
  },
  uploadPreviewImg: {
    width: '100%',
    height: 118,
  },
  previewCaption: {
    fontSize: 12,
    color: SETTINGS_COLORS.success,
    fontWeight: '600',
  },
  toolRow: {
    flexDirection: 'row',
    gap: 10,
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  busyText: {
    fontSize: 12,
    color: SETTINGS_COLORS.muted,
    fontWeight: '500',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
});
