import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  buildOptimizedJpegName,
  formatFileSize,
  MAX_BILLING_UPLOAD_BYTES,
  TARGET_OPTIMIZED_IMAGE_BYTES,
  validateBillingUploadAsset,
} from './billingHelpers';

/**
 * Bounded compression ladder prioritized for handwritten & printed OCR clarity:
 * - Starts at JPEG 0.90 and max long edge 3000px
 * - Preserves aspect ratio and EXIF orientation (never crops or upscales)
 * - Steps down quality gently before lowering resolution only when > 4.5 MB
 */
export const IMAGE_OPTIMIZATION_STEPS = [
  { maxLongEdge: 3000, compress: 0.9 },
  { maxLongEdge: 3000, compress: 0.82 },
  { maxLongEdge: 2600, compress: 0.8 },
  { maxLongEdge: 2200, compress: 0.76 },
  { maxLongEdge: 1800, compress: 0.72 },
  { maxLongEdge: 1600, compress: 0.65 },
  { maxLongEdge: 1400, compress: 0.6 },
];

export function measureFileSizeBytes(uri) {
  if (!uri) return 0;
  try {
    const file = new File(uri);
    if (!file.exists) return 0;
    const info = typeof file.info === 'function' ? file.info() : null;
    const rawSize = Number(info?.size ?? file.size ?? 0);
    return Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0;
  } catch {
    return 0;
  }
}

export function cleanupTemporaryImageFile(uri, protectedOriginalUri = null) {
  if (!uri) return;
  if (protectedOriginalUri && String(uri) === String(protectedOriginalUri)) {
    return;
  }
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore errors when cleaning up temporary cache files
  }
}

function getKnownDimensions(asset) {
  const width = Number(asset?.width || 0);
  const height = Number(asset?.height || 0);
  if (width > 0 && height > 0) {
    return { width, height, longEdge: Math.max(width, height) };
  }
  return { width: 0, height: 0, longEdge: 0 };
}

function isSupportedNativeImageForDirectUpload(asset) {
  const name = String(asset?.fileName || asset?.name || '').trim();
  const mime = String(asset?.mimeType || asset?.type || '').trim().toLowerCase();
  const uriPath = String(asset?.uri || '').split('?')[0];
  if (
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/png'
  ) {
    if (!name || ALLOWED_IMAGE_EXTENSIONS.test(name)) return true;
  }
  if (!name && ALLOWED_IMAGE_EXTENSIONS.test(uriPath)) return true;
  return ALLOWED_IMAGE_EXTENSIONS.test(name);
}

/**
 * Prepares an image asset for upload against the 5 MB backend limit:
 * - Images <= 5 MB in JPG/JPEG/PNG pass through completely unchanged.
 * - Images > 5 MB (or convertible formats like HEIC/WEBP) run bounded
 *   compression from the original source URI toward <= 4.5 MB without
 *   modifying the original photo or leaving orphaned temp files behind.
 */
export async function prepareBillingImageAsset(asset, { isCanceled } = {}) {
  if (!asset || !asset.uri) {
    return {
      ok: false,
      error: 'Please choose a valid photo or image file.',
    };
  }

  const originalUri = String(asset.uri);
  const assetSize = Number(asset.fileSize ?? asset.size ?? 0);
  const measuredInputSize =
    Number.isFinite(assetSize) && assetSize > 0
      ? assetSize
      : measureFileSizeBytes(originalUri);

  // Small/valid JPG/JPEG/PNG images within 5 MB upload completely unchanged
  if (
    measuredInputSize > 0 &&
    measuredInputSize <= MAX_BILLING_UPLOAD_BYTES &&
    isSupportedNativeImageForDirectUpload(asset)
  ) {
    const validated = validateBillingUploadAsset(asset);
    if (!validated.valid) {
      return { ok: false, error: validated.error };
    }
    return {
      ok: true,
      file: validated.file,
      isImage: true,
      wasOptimized: false,
      originalSizeBytes: measuredInputSize,
      finalSizeBytes: validated.sizeBytes || measuredInputSize,
      tempUriToCleanup: null,
      attemptsUsed: 0,
    };
  }

  const dims = getKnownDimensions(asset);
  let lastAttemptSize = 0;

  for (let i = 0; i < IMAGE_OPTIMIZATION_STEPS.length; i += 1) {
    if (isCanceled?.()) {
      return { ok: false, canceled: true };
    }

    const step = IMAGE_OPTIMIZATION_STEPS[i];
    // Never upscale images smaller than step.maxLongEdge
    const loadOptions =
      dims.longEdge > 0 && dims.longEdge <= step.maxLongEdge
        ? undefined
        : {
            maxWidth: step.maxLongEdge,
            maxHeight: step.maxLongEdge,
          };

    let context = null;
    let renderedImage = null;
    let savedResult = null;

    try {
      context = ImageManipulator.manipulate(originalUri, loadOptions);
      renderedImage = await context.renderAsync();
      savedResult = await renderedImage.saveAsync({
        format: SaveFormat.JPEG,
        compress: step.compress,
      });
    } catch (err) {
      cleanupTemporaryImageFile(savedResult?.uri, originalUri);
      if (isCanceled?.()) {
        return { ok: false, canceled: true };
      }
      return {
        ok: false,
        error:
          err?.message ||
          'Unable to process this image. Please retake the photo or choose another image.',
      };
    } finally {
      try {
        renderedImage?.release?.();
      } catch {
        // Ignore shared-ref release errors
      }
      try {
        context?.release?.();
      } catch {
        // Ignore shared-ref release errors
      }
    }

    if (isCanceled?.()) {
      cleanupTemporaryImageFile(savedResult?.uri, originalUri);
      return { ok: false, canceled: true };
    }

    if (!savedResult?.uri) {
      return {
        ok: false,
        error:
          'Unable to save optimized image. Please retake the photo or select another image.',
      };
    }

    const outputSize = measureFileSizeBytes(savedResult.uri);
    if (!outputSize || outputSize <= 0) {
      cleanupTemporaryImageFile(savedResult.uri, originalUri);
      return {
        ok: false,
        error:
          'Could not verify the optimized image file size. Please retake or reselect.',
      };
    }

    lastAttemptSize = outputSize;

    if (outputSize <= TARGET_OPTIMIZED_IMAGE_BYTES) {
      return {
        ok: true,
        file: {
          uri: savedResult.uri,
          name: buildOptimizedJpegName(asset.fileName || asset.name),
          type: 'image/jpeg',
        },
        isImage: true,
        wasOptimized: true,
        originalSizeBytes: measuredInputSize || outputSize,
        finalSizeBytes: outputSize,
        width: savedResult.width,
        height: savedResult.height,
        tempUriToCleanup: savedResult.uri,
        attemptsUsed: i + 1,
      };
    }

    // Attempt exceeded 4.5 MB target: purge intermediate temp file before next step
    cleanupTemporaryImageFile(savedResult.uri, originalUri);
  }

  return {
    ok: false,
    error: `Image is still ${formatFileSize(lastAttemptSize)} after optimization (limit 4.5 MB). Please retake a closer photo or choose another image.`,
  };
}

