import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { collectionsApi } from '../api/collectionsApi';
import { EXCEL_MIME_TYPE } from '../api/salesApi';

export function sanitizeExcelFilename(rawName, fallbackName = 'retaila2z-collections.xlsx') {
  const candidate = String(rawName || '').trim();
  if (!candidate) return fallbackName;
  const cleaned = candidate.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '-');
  if (!cleaned) return fallbackName;
  return cleaned.toLowerCase().endsWith('.xlsx') ? cleaned : `${cleaned}.xlsx`;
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
 * Downloads Credit & Collections Excel workbook (.xlsx) for Admin users, writes
 * bytes to app cache, verifies size, and shares via ExpoSharing.
 */
export async function exportAndShareCollectionsExcel({
  search = '',
  overdueOnly = false,
  signal,
} = {}) {
  const response = await collectionsApi.exportCustomersExcel(
    { search, overdueOnly },
    signal ? { signal } : {}
  );

  const bytes =
    response?.bytes instanceof Uint8Array
      ? response.bytes
      : new Uint8Array(response?.bytes || []);

  if (!bytes || bytes.length === 0) {
    throw new Error('Collections export returned an empty Excel file.');
  }

  const filename = sanitizeExcelFilename(response?.filename, 'retaila2z-collections.xlsx');
  const destFile = new File(Paths.cache, filename);
  destFile.create({ intermediates: true, overwrite: true });
  await destFile.write(bytes);

  const verifiedSize = getFileSizeSafely(destFile);
  if (!destFile.exists || verifiedSize <= 0) {
    throw new Error('Saved Excel file could not be verified in app cache.');
  }
  if (!String(destFile.uri || '').startsWith('file://')) {
    throw new Error('Invalid local file URI for Excel sharing.');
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
    mimeType: EXCEL_MIME_TYPE,
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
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

export default exportAndShareCollectionsExcel;

