import * as Print from 'expo-print';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function sanitizePdfFilename(invoiceNumber) {
  const clean = String(invoiceNumber || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const stem = clean ? `Invoice-${clean}` : `Invoice-${Date.now()}`;
  return stem.toLowerCase().endsWith('.pdf') ? stem : `${stem}.pdf`;
}

export function decodeBase64ToBytes(rawBase64) {
  const cleaned = String(rawBase64 || '')
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  if (!cleaned) return new Uint8Array(0);

  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  const outputLen = Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
  const bytes = new Uint8Array(outputLen);

  let outIdx = 0;
  for (let i = 0; i < cleaned.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(cleaned[i]);
    const c2 = BASE64_CHARS.indexOf(cleaned[i + 1]);
    const ch3 = cleaned[i + 2];
    const ch4 = cleaned[i + 3];
    const c3 = ch3 === '=' ? 0 : BASE64_CHARS.indexOf(ch3);
    const c4 = ch4 === '=' ? 0 : BASE64_CHARS.indexOf(ch4);

    if (c1 < 0 || c2 < 0 || (ch3 !== '=' && c3 < 0) || (ch4 !== '=' && c4 < 0)) {
      throw new Error('Invalid Base64 PDF payload received from print generator.');
    }

    const combined = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < outputLen) bytes[outIdx++] = (combined >> 16) & 0xff;
    if (ch3 !== '=' && outIdx < outputLen) bytes[outIdx++] = (combined >> 8) & 0xff;
    if (ch4 !== '=' && outIdx < outputLen) bytes[outIdx++] = combined & 0xff;
  }

  return bytes;
}

function getFileSizeSafely(file) {
  if (!file) return 0;
  try {
    if (!file.exists) return 0;
    const info = typeof file.info === 'function' ? file.info() : null;
    const size = Number(info?.size ?? file.size ?? 0);
    return Number.isFinite(size) && size > 0 ? size : 0;
  } catch {
    return 0;
  }
}

function removeUnneededTempPrintFile(rawUri, destinationUri) {
  if (!rawUri || !destinationUri || String(rawUri) === String(destinationUri)) {
    return;
  }
  try {
    const tempFile = new File(rawUri);
    if (tempFile.exists) {
      tempFile.delete();
    }
  } catch {
    // Ignore errors removing expo-print internal temp UUID PDF
  }
}

/**
 * Generates an accessible local file:// PDF inside Paths.cache so Android's
 * ExpoSharing FileProvider can always read and grant URI permissions reliably
 * (both in Expo Go and standalone APK/AAB builds), falling back cleanly to
 * base64 PDF decoding if the initial printToFileAsync URI is inaccessible.
 */
export async function prepareShareableInvoicePdf({
  html,
  width = 226,
  invoiceNumber = '',
}) {
  if (!html || !String(html).trim()) {
    throw new Error('Printable invoice HTML is empty.');
  }

  const filename = sanitizePdfFilename(invoiceNumber);
  const destFile = new File(Paths.cache, filename);
  let stagedBytes = null;
  let tempPrintUri = null;

  try {
    const firstResult = await Print.printToFileAsync({ html, width });
    tempPrintUri = firstResult?.uri || null;
    if (tempPrintUri) {
      const sourceFile = new File(tempPrintUri);
      const sourceSize = getFileSizeSafely(sourceFile);
      if (sourceSize > 0) {
        const rawBytes = await sourceFile.bytes();
        if (rawBytes && rawBytes.length > 0) {
          stagedBytes =
            rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
        }
      }
    }
  } catch {
    // Fall back cleanly to base64 extraction below if Print URI is unreadable
  }

  if (!stagedBytes || stagedBytes.length === 0) {
    const base64Result = await Print.printToFileAsync({
      html,
      width,
      base64: true,
    });
    if (base64Result?.uri && !tempPrintUri) {
      tempPrintUri = base64Result.uri;
    }

    if (base64Result?.base64) {
      stagedBytes = decodeBase64ToBytes(base64Result.base64);
    } else if (base64Result?.uri) {
      const retrySource = new File(base64Result.uri);
      if (getFileSizeSafely(retrySource) > 0) {
        const rawBytes = await retrySource.bytes();
        stagedBytes =
          rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
      }
    }
  }

  if (!stagedBytes || stagedBytes.length === 0) {
    throw new Error('Failed to generate readable PDF bytes for this invoice.');
  }

  destFile.create({ intermediates: true, overwrite: true });
  await destFile.write(stagedBytes);

  const verifiedSize = getFileSizeSafely(destFile);
  if (!destFile.exists || verifiedSize <= 0) {
    throw new Error('Generated PDF file could not be verified in app cache.');
  }

  if (!String(destFile.uri || '').startsWith('file://')) {
    throw new Error('Invalid local file URI for PDF sharing.');
  }

  removeUnneededTempPrintFile(tempPrintUri, destFile.uri);

  return {
    uri: destFile.uri,
    filename,
    sizeBytes: verifiedSize,
  };
}

export async function shareInvoicePdfFile({
  html,
  width = 226,
  invoiceNumber = '',
}) {
  const prepared = await prepareShareableInvoicePdf({
    html,
    width,
    invoiceNumber,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    return {
      shared: false,
      unavailable: true,
      uri: prepared.uri,
      filename: prepared.filename,
      sizeBytes: prepared.sizeBytes,
    };
  }

  await Sharing.shareAsync(prepared.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: `Share Invoice ${invoiceNumber || ''}`.trim(),
  });

  return {
    shared: true,
    unavailable: false,
    uri: prepared.uri,
    filename: prepared.filename,
    sizeBytes: prepared.sizeBytes,
  };
}

