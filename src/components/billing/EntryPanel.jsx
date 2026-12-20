import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import {
  classifyBillingError,
  formatFileSize,
  isImageUploadAsset,
  MAX_BILLING_UPLOAD_BYTES,
  MAX_PARSE_TEXT_CHARS,
  validateBillingUploadAsset,
} from '../../utils/billingHelpers';
import {
  cleanupTemporaryImageFile,
  measureFileSizeBytes,
  prepareBillingImageAsset,
} from '../../utils/imageUploadOptimizer';
import { COLORS } from '../../utils/theme';
import ItemFinder from './ItemFinder';
import SmartMatchModal from './SmartMatchModal';

export default function EntryPanel({
  onParseLines,
  onExtractFromFile,
  onAddItem,
  onOpenBarcodeScanner,
  matchSummary,
  userRole = 'salesman',
  disabled = false,
}) {
  const { selectedStore, recordActivity } = useAuth();
  const [activeTab, setActiveTab] = useState('type'); // 'type' | 'find' | 'upload'
  const [inputText, setInputText] = useState('');
  const [isMatching, setIsMatching] = useState(false);
  const [parseError, setParseError] = useState('');
  const [unresolvedItems, setUnresolvedItems] = useState([]);
  const [smartModalOpen, setSmartModalOpen] = useState(false);

  // Upload / Camera AI OCR state
  const [selectedAsset, setSelectedAsset] = useState(null); // { file, isImage, sizeBytes, originalSizeBytes, wasOptimized, sourceType }
  const [uploadError, setUploadError] = useState('');
  const [lastFailedSource, setLastFailedSource] = useState(null); // 'camera' | 'gallery' | 'document' | null
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const extractingInFlightRef = useRef(false);
  const optimizationSeqRef = useRef(0);
  const activeTempUriRef = useRef(null);

  useEffect(() => {
    const seqRef = optimizationSeqRef;
    const tempRef = activeTempUriRef;
    return () => {
      seqRef.current += 1;
      cleanupTemporaryImageFile(tempRef.current);
      tempRef.current = null;
    };
  }, []);

  const lowStockLimit = selectedStore?.lowStockAlert ?? 5;
  const charCount = inputText.length;

  const openSmartMatchIfNeeded = (res) => {
    const results = Array.isArray(res?.results) ? res.results : [];
    const unresolved = results.filter(
      (r) => r.status === 'multiple' || r.status === 'none'
    );
    if (unresolved.length > 0) {
      setUnresolvedItems(unresolved);
      setSmartModalOpen(true);
    }
  };

  const handleMatch = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || isMatching || disabled || typeof onParseLines !== 'function') {
      return;
    }
    if (inputText.length > MAX_PARSE_TEXT_CHARS) {
      setParseError(`Text cannot exceed ${MAX_PARSE_TEXT_CHARS} characters.`);
      return;
    }

    recordActivity?.();
    setParseError('');
    setIsMatching(true);
    try {
      const res = await onParseLines(inputText);
      if (res?.success === false) {
        if (res?.message) setParseError(res.message);
        return;
      }
      setInputText('');
      openSmartMatchIfNeeded(res);
    } finally {
      setIsMatching(false);
    }
  };

  const clearSelectedAsset = () => {
    cleanupTemporaryImageFile(activeTempUriRef.current);
    activeTempUriRef.current = null;
    setSelectedAsset(null);
  };

  const applyPickedAsset = async (asset, sourceType = 'document') => {
    const jobId = ++optimizationSeqRef.current;
    clearSelectedAsset();
    setUploadError('');
    setLastFailedSource(null);

    if (!asset || !asset.uri) {
      setUploadError('Please choose a valid file or photo.');
      setLastFailedSource(sourceType);
      return;
    }

    const isImageSource =
      sourceType === 'camera' || sourceType === 'gallery' || isImageUploadAsset(asset);

    // Preserve strict 5 MB validation unchanged for PDF, DOCX, and non-image documents
    if (!isImageSource) {
      const checked = validateBillingUploadAsset(asset);
      if (!checked.valid) {
        setUploadError(checked.error);
        setLastFailedSource(sourceType);
        return;
      }
      setSelectedAsset({
        file: checked.file,
        isImage: false,
        sizeBytes: checked.sizeBytes,
        originalSizeBytes: checked.sizeBytes,
        wasOptimized: false,
        sourceType,
      });
      return;
    }

    // Fast path for native JPG/JPEG/PNG images verified within 5 MB -> upload unchanged
    const rawSize = Number(asset.fileSize ?? asset.size ?? 0);
    const knownSize =
      Number.isFinite(rawSize) && rawSize > 0 ? rawSize : measureFileSizeBytes(asset.uri);
    if (knownSize > 0 && knownSize <= MAX_BILLING_UPLOAD_BYTES) {
      const fastCheck = validateBillingUploadAsset(asset);
      if (fastCheck.valid && fastCheck.isImage) {
        setSelectedAsset({
          file: fastCheck.file,
          isImage: true,
          sizeBytes: fastCheck.sizeBytes || knownSize,
          originalSizeBytes: fastCheck.sizeBytes || knownSize,
          wasOptimized: false,
          sourceType,
        });
        return;
      }
    }

    // Image exceeds 5 MB (or convertible format / unmeasured size) -> optimize cleanly
    setIsOptimizing(true);
    try {
      const result = await prepareBillingImageAsset(asset, {
        isCanceled: () => optimizationSeqRef.current !== jobId,
      });

      if (optimizationSeqRef.current !== jobId || result?.canceled) {
        cleanupTemporaryImageFile(result?.tempUriToCleanup, asset.uri);
        return;
      }

      if (!result?.ok) {
        setUploadError(
          result?.error ||
            'Unable to optimize image below 4.5 MB. Please retake or select another photo.'
        );
        setLastFailedSource(sourceType);
        return;
      }

      activeTempUriRef.current = result.tempUriToCleanup || null;
      setSelectedAsset({
        file: result.file,
        isImage: true,
        sizeBytes: result.finalSizeBytes,
        originalSizeBytes: result.originalSizeBytes,
        wasOptimized: Boolean(result.wasOptimized),
        sourceType,
      });
    } catch (err) {
      if (optimizationSeqRef.current !== jobId) return;
      setUploadError(
        err?.message ||
          'Unable to process this image. Please retake or select another photo.'
      );
      setLastFailedSource(sourceType);
    } finally {
      if (optimizationSeqRef.current === jobId) {
        setIsOptimizing(false);
      }
    }
  };

  const handleTakePhoto = async () => {
    if (disabled || isExtracting || isOptimizing) return;
    recordActivity?.();
    setUploadError('');
    setLastFailedSource(null);

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm?.granted) {
        setUploadError(
          'Camera permission denied. Enable camera access or pick a file from gallery/documents.'
        );
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (!res?.canceled && res?.assets?.[0]) {
        await applyPickedAsset(res.assets[0], 'camera');
      }
    } catch (err) {
      setUploadError(err?.message || 'Unable to open camera for bill photo.');
      setLastFailedSource('camera');
    }
  };

  const handlePickGallery = async () => {
    if (disabled || isExtracting || isOptimizing) return;
    recordActivity?.();
    setUploadError('');
    setLastFailedSource(null);

    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm?.granted) {
        setUploadError(
          'Photo library permission denied. Allow gallery access or pick a document.'
        );
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (!res?.canceled && res?.assets?.[0]) {
        await applyPickedAsset(res.assets[0], 'gallery');
      }
    } catch (err) {
      setUploadError(err?.message || 'Unable to choose image from gallery.');
      setLastFailedSource('gallery');
    }
  };

  const handlePickDocument = async () => {
    if (disabled || isExtracting || isOptimizing) return;
    recordActivity?.();
    setUploadError('');
    setLastFailedSource(null);

    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'image/jpeg',
          'image/png',
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!res?.canceled && res?.assets?.[0]) {
        await applyPickedAsset(res.assets[0], 'document');
      }
    } catch (err) {
      setUploadError(err?.message || 'Unable to pick document.');
      setLastFailedSource('document');
    }
  };

  const handleExtractFile = async () => {
    if (
      disabled ||
      isOptimizing ||
      !selectedAsset?.file ||
      extractingInFlightRef.current ||
      typeof onExtractFromFile !== 'function'
    ) {
      return;
    }

    extractingInFlightRef.current = true;
    recordActivity?.();
    setUploadError('');
    setIsExtracting(true);

    try {
      const res = await onExtractFromFile(selectedAsset.file);
      if (res?.success === false) {
        setUploadError(
          res?.message ||
            classifyBillingError(res?.error, 'Failed to extract items from file.').message
        );
        return;
      }
      clearSelectedAsset();
      openSmartMatchIfNeeded(res);
    } catch (err) {
      const classified = classifyBillingError(err, 'Failed to extract items from file.');
      setUploadError(classified.message);
    } finally {
      extractingInFlightRef.current = false;
      setIsExtracting(false);
    }
  };

  const handleConfirmSmartMatches = async (selectedItems) => {
    for (const item of selectedItems) {
      if (typeof onAddItem === 'function') {
        await onAddItem(item);
      }
    }
    setSmartModalOpen(false);
    setUnresolvedItems([]);
  };

  return (
    <View style={styles.card}>
      {/* Mode Switch Tabs + Scan Trigger */}
      <View style={styles.tabBar}>
        <Pressable
          onPress={() => {
            recordActivity?.();
            setActiveTab('type');
          }}
          style={[styles.tabBtn, activeTab === 'type' && styles.tabBtnActive]}
        >
          <Ionicons
            name="create-outline"
            size={14}
            color={activeTab === 'type' ? COLORS.teal : COLORS.muted}
          />
          <Text
            style={[styles.tabText, activeTab === 'type' && styles.tabTextActive]}
            numberOfLines={1}
          >
            Type
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            recordActivity?.();
            setActiveTab('find');
          }}
          accessibilityLabel="Find item tab"
          style={[styles.tabBtn, activeTab === 'find' && styles.tabBtnActive]}
        >
          <Ionicons
            name="search-outline"
            size={14}
            color={activeTab === 'find' ? COLORS.teal : COLORS.muted}
          />
          <Text
            style={[styles.tabText, activeTab === 'find' && styles.tabTextActive]}
            numberOfLines={1}
          >
            Find
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            recordActivity?.();
            setActiveTab('upload');
          }}
          style={[styles.tabBtn, activeTab === 'upload' && styles.tabBtnActive]}
        >
          <Ionicons
            name="camera-outline"
            size={14}
            color={activeTab === 'upload' ? COLORS.teal : COLORS.muted}
          />
          <Text
            style={[styles.tabText, activeTab === 'upload' && styles.tabTextActive]}
            numberOfLines={1}
          >
            Upload
          </Text>
        </Pressable>

        {typeof onOpenBarcodeScanner === 'function' ? (
          <Pressable
            disabled={disabled}
            onPress={() => {
              recordActivity?.();
              onOpenBarcodeScanner();
            }}
            accessibilityLabel="Scan barcode"
            style={({ pressed }) => [
              styles.scanBtn,
              pressed && styles.pressed,
              disabled && styles.disabled,
            ]}
          >
            <Ionicons name="barcode-outline" size={14} color={COLORS.primaryDark} />
            <Text style={styles.scanBtnText}>Scan</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.body}>
        {activeTab === 'type' ? (
          <View style={styles.typeSection}>
            <TextInput
              editable={!disabled && !isMatching}
              value={inputText}
              onChangeText={(txt) => {
                setInputText(txt);
                if (parseError) setParseError('');
              }}
              multiline
              maxLength={MAX_PARSE_TEXT_CHARS}
              textAlignVertical="top"
              placeholder={'Paste or type items, e.g.:\n96000001 x 2\nCPVC elbow 1/2 inch 5 pcs'}
              placeholderTextColor={COLORS.subtle}
              style={styles.textArea}
            />

            {parseError ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
                <Text style={styles.errorText}>{parseError}</Text>
              </View>
            ) : null}

            <View style={styles.typeFooter}>
              <Text style={styles.charCounter}>
                {charCount}/{MAX_PARSE_TEXT_CHARS}
              </Text>

              <Pressable
                disabled={disabled || !inputText.trim() || isMatching}
                onPress={handleMatch}
                style={({ pressed }) => [
                  styles.matchBtn,
                  pressed && styles.pressed,
                  (disabled || !inputText.trim() || isMatching) && styles.disabled,
                ]}
              >
                {isMatching ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <Ionicons name="sparkles-outline" size={15} color="#ffffff" />
                    <Text style={styles.matchBtnText}>Match items</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        ) : activeTab === 'find' ? (
          <ItemFinder
            onAddItem={onAddItem}
            userRole={userRole}
            disabled={disabled}
            lowStockLimit={lowStockLimit}
          />
        ) : (
          <View style={styles.uploadSection}>
            {uploadError ? (
              <View style={styles.errorCard}>
                <View style={styles.errorRow}>
                  <Ionicons name="alert-circle-outline" size={15} color={COLORS.error} />
                  <Text style={styles.errorText}>{uploadError}</Text>
                </View>

                {lastFailedSource ? (
                  <View style={styles.retryRow}>
                    <Pressable
                      disabled={disabled || isOptimizing || isExtracting}
                      onPress={handleTakePhoto}
                      style={({ pressed }) => [
                        styles.retryChipBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons name="camera-outline" size={14} color={COLORS.primaryDark} />
                      <Text style={styles.retryChipText}>Retake photo</Text>
                    </Pressable>

                    <Pressable
                      disabled={disabled || isOptimizing || isExtracting}
                      onPress={handlePickGallery}
                      style={({ pressed }) => [
                        styles.retryChipBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons name="images-outline" size={14} color={COLORS.primaryDark} />
                      <Text style={styles.retryChipText}>Reselect image</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}

            {isOptimizing ? (
              <View style={styles.extractingBox}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.extractingTitle}>Optimizing image...</Text>
                <Text style={styles.extractingSubtitle}>
                  Preserving resolution and OCR readability within 4.5 MB.
                </Text>
              </View>
            ) : isExtracting ? (
              <View style={styles.extractingBox}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.extractingTitle}>Extracting items with AI...</Text>
                <Text style={styles.extractingSubtitle}>
                  Uploading bill file and matching lines against store inventory.
                </Text>
              </View>
            ) : selectedAsset ? (
              <View style={styles.previewBox}>
                {selectedAsset.isImage ? (
                  <Image
                    source={{ uri: selectedAsset.file.uri }}
                    resizeMode="contain"
                    style={styles.previewImage}
                  />
                ) : (
                  <View style={styles.docBadge}>
                    <Ionicons name="document-text-outline" size={26} color={COLORS.primary} />
                  </View>
                )}

                <View style={styles.previewMetaRow}>
                  <View style={styles.previewMetaText}>
                    <Text style={styles.previewName} numberOfLines={1}>
                      {selectedAsset.file.name}
                    </Text>
                    {selectedAsset.wasOptimized ? (
                      <View style={styles.sizeBadgeRow}>
                        <View style={styles.optimizedBadge}>
                          <Text style={styles.optimizedBadgeText}>Optimized</Text>
                        </View>
                        <Text style={styles.previewSize}>
                          Original: {formatFileSize(selectedAsset.originalSizeBytes)} → Optimized:{' '}
                          {formatFileSize(selectedAsset.sizeBytes)}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.previewSize}>
                        {selectedAsset.sizeBytes > 0
                          ? formatFileSize(selectedAsset.sizeBytes)
                          : 'Ready to upload'}
                      </Text>
                    )}
                  </View>

                  <Pressable
                    onPress={() => {
                      clearSelectedAsset();
                      setUploadError('');
                      setLastFailedSource(null);
                    }}
                    accessibilityLabel="Remove selected file"
                    style={({ pressed }) => [styles.removeFileBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="close" size={16} color={COLORS.error} />
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.pickerDropZone}>
                <Text style={styles.uploadPromptTitle}>
                  Capture Photo or Upload Bill File
                </Text>
                <Text style={styles.uploadPromptSubtitle}>
                  Photos auto-optimize cleanly • PDF/DOCX up to 5 MB
                </Text>

                <View style={styles.sourceButtonsRow}>
                  <Pressable
                    disabled={disabled || isOptimizing || isExtracting}
                    onPress={handleTakePhoto}
                    style={({ pressed }) => [
                      styles.sourceBtn,
                      pressed && styles.pressed,
                      (disabled || isOptimizing || isExtracting) && styles.disabled,
                    ]}
                  >
                    <Ionicons name="camera-outline" size={17} color={COLORS.primaryDark} />
                    <Text style={styles.sourceBtnText}>Camera</Text>
                  </Pressable>

                  <Pressable
                    disabled={disabled || isOptimizing || isExtracting}
                    onPress={handlePickGallery}
                    style={({ pressed }) => [
                      styles.sourceBtn,
                      pressed && styles.pressed,
                      (disabled || isOptimizing || isExtracting) && styles.disabled,
                    ]}
                  >
                    <Ionicons name="images-outline" size={17} color={COLORS.primaryDark} />
                    <Text style={styles.sourceBtnText}>Gallery</Text>
                  </Pressable>

                  <Pressable
                    disabled={disabled || isOptimizing || isExtracting}
                    onPress={handlePickDocument}
                    style={({ pressed }) => [
                      styles.sourceBtn,
                      pressed && styles.pressed,
                      (disabled || isOptimizing || isExtracting) && styles.disabled,
                    ]}
                  >
                    <Ionicons name="document-outline" size={17} color={COLORS.primaryDark} />
                    <Text style={styles.sourceBtnText}>PDF / Doc</Text>
                  </Pressable>
                </View>
              </View>
            )}

            <View style={styles.typeFooter}>
              <Text style={styles.uploadHintText} numberOfLines={2}>
                Server AI extracts item lines and checks inventory.
              </Text>

              <Pressable
                disabled={disabled || !selectedAsset || isExtracting || isOptimizing}
                onPress={handleExtractFile}
                accessibilityLabel="Extract items from file"
                style={({ pressed }) => [
                  styles.matchBtn,
                  pressed && styles.pressed,
                  (disabled || !selectedAsset || isExtracting || isOptimizing) &&
                    styles.disabled,
                ]}
              >
                {isExtracting ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <Ionicons name="sparkles-outline" size={15} color="#ffffff" />
                    <Text style={styles.matchBtnText}>Extract Items</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        )}

        {matchSummary && (activeTab === 'type' || activeTab === 'upload') ? (
          <View style={styles.summaryStrip}>
            <Ionicons name="checkmark-circle-outline" size={16} color={COLORS.teal} />
            <Text style={styles.summaryText}>
              <Text style={styles.summaryMatched}>
                {matchSummary.matchedCount || 0} matched
              </Text>
              {matchSummary.unclearCount > 0
                ? ` • ${matchSummary.unclearCount} needs attention`
                : ''}
              {matchSummary.mergedCount > 0
                ? ` • ${matchSummary.mergedCount} merged`
                : ''}
            </Text>
          </View>
        ) : null}
      </View>

      {smartModalOpen ? (
        <SmartMatchModal
          visible={smartModalOpen}
          unresolvedItems={unresolvedItems}
          userRole={userRole}
          onConfirm={handleConfirmSmartMatches}
          onClose={() => {
            setSmartModalOpen(false);
            setUnresolvedItems([]);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    padding: 5,
    gap: 5,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 11,
  },
  tabBtnActive: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  tabTextActive: {
    color: COLORS.teal,
    fontWeight: '700',
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#f5c299',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  scanBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  body: {
    padding: 13,
    gap: 10,
  },
  typeSection: {
    gap: 10,
  },
  textArea: {
    minHeight: 92,
    maxHeight: 160,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: COLORS.ink,
    lineHeight: 19,
  },
  uploadSection: {
    gap: 10,
  },
  pickerDropZone: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    gap: 8,
  },
  uploadPromptTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  uploadPromptSubtitle: {
    fontSize: 11.5,
    color: COLORS.muted,
    textAlign: 'center',
  },
  sourceButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f5c299',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  sourceBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  previewBox: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
    gap: 10,
    alignItems: 'center',
  },
  previewImage: {
    width: '100%',
    height: 150,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
  },
  docBadge: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
  },
  previewMetaText: {
    flex: 1,
    minWidth: 0,
  },
  previewName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  previewSize: {
    fontSize: 11.5,
    color: COLORS.muted,
  },
  removeFileBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extractingBox: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  extractingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  extractingSubtitle: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
  },
  uploadHintText: {
    flex: 1,
    fontSize: 11.5,
    color: COLORS.subtle,
    fontWeight: '500',
  },
  errorCard: {
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 9,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  retryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  retryChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#f5c299',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  retryChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  sizeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  optimizedBadge: {
    backgroundColor: COLORS.tealSoft,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  optimizedBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.teal,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    padding: 9,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.error,
    fontWeight: '600',
  },
  typeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  charCounter: {
    fontSize: 11.5,
    color: COLORS.subtle,
    fontWeight: '600',
  },
  matchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 132,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
  },
  matchBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.tealSoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  summaryText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.text,
    fontWeight: '600',
  },
  summaryMatched: {
    color: COLORS.teal,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.45,
  },
});
