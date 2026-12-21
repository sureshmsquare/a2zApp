import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  reportsApi,
  CSV_MIME_TYPE,
  getTaxExportFallbackFilename,
} from '../api/reportsApi';

export function sanitizeCsvFilename(rawName, fallbackName = 'retaila2z-tax-export.csv') {
  const candidate = String(rawName || '').trim();
  if (!candidate) return fallbackName;
  const cleaned = candidate
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '-');
  if (!cleaned) return fallbackName;
  return cleaned.toLowerCase().endsWith('.csv') ? cleaned : `${cleaned}.csv`;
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

/**
 * Downloads a GSTR-1 / Tax Summary CSV from backend, validates bytes, writes to app cache
 * under a sanitized .csv filename, and shares/saves via ExpoSharing without extra storage permissions.
 */
export async function exportAndShareTaxCsv({ type, month, section = null, signal } = {}) {
  const cleanType = String(type || '').trim().toUpperCase();
  const cleanMonth = String(month || '').trim();
  const cleanSection = section ? String(section).trim().toUpperCase() : null;

  const response = await reportsApi.downloadTaxExport(
    cleanSection
      ? { type: cleanType, month: cleanMonth, section: cleanSection }
      : { type: cleanType, month: cleanMonth },
    signal ? { signal } : {}
  );

  const bytes =
    response?.bytes instanceof Uint8Array
      ? response.bytes
      : new Uint8Array(response?.bytes || []);

  if (!bytes || bytes.length === 0) {
    throw new Error('Tax export returned an empty CSV file.');
  }

  const fallback = getTaxExportFallbackFilename(cleanType, cleanMonth, cleanSection);
  const filename = sanitizeCsvFilename(response?.filename, fallback);

  const destFile = new File(Paths.cache, filename);
  destFile.create({ intermediates: true, overwrite: true });
  await destFile.write(bytes);

  const verifiedSize = getFileSizeSafely(destFile);
  if (!destFile.exists || verifiedSize <= 0) {
    throw new Error('Saved CSV file could not be verified in app cache.');
  }
  if (!String(destFile.uri || '').startsWith('file://')) {
    throw new Error('Invalid local file URI for CSV sharing.');
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    return {
      shared: false,
      unavailable: true,
      uri: destFile.uri,
      filename,
      sizeBytes: verifiedSize,
    };
  }

  await Sharing.shareAsync(destFile.uri, {
    mimeType: CSV_MIME_TYPE,
    UTI: 'public.comma-separated-values-text',
    dialogTitle: filename,
  });

  return {
    shared: true,
    unavailable: false,
    uri: destFile.uri,
    filename,
    sizeBytes: verifiedSize,
  };
}

