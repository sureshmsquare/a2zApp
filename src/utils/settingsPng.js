import { File } from 'expo-file-system';

export const MAX_SIGNATURE_BYTES = 300 * 1024;
const SIGNATURE_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);
const ALLOWED_EXTENSION_REGEX = /\.(png|jpe?g)$/i;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let s1 = 1;
  let s2 = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    s1 = (s1 + bytes[i]) % 65521;
    s2 = (s2 + s1) % 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function writeU32BE(buf, offset, value) {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function makeChunk(type, data) {
  const len = data.length;
  const out = new Uint8Array(12 + len);
  writeU32BE(out, 0, len);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + len));
  writeU32BE(out, 8 + len, crc);
  return out;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  let out = '';
  for (let i = 0; i < arr.length; i += 3) {
    const b0 = arr[i];
    const hasB1 = i + 1 < arr.length;
    const hasB2 = i + 2 < arr.length;
    const b1 = hasB1 ? arr[i + 1] : 0;
    const b2 = hasB2 ? arr[i + 2] : 0;

    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += hasB1 ? BASE64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? BASE64_CHARS[b2 & 0x3f] : '=';
  }
  return out;
}

/**
 * Pure-JS RGBA-buffer to PNG encoder using RFC 1950 stored zlib blocks.
 * Requires zero native modules and generates standard transparent-background PNGs
 * accepted by RetailA2Z_BE validators, React Native Image, and expo-print PDFs.
 */
export function encodeRgbaToPngDataUrl(rgba, width, height) {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const stride = 1 + w * 4;
  const raw = new Uint8Array(stride * h);

  for (let y = 0; y < h; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // Filter type 0 (None)
    const srcStart = y * w * 4;
    raw.set(rgba.subarray(srcStart, srcStart + w * 4), rowStart + 1);
  }

  // Zlib stream using uncompressed stored DEFLATE blocks (<= 65535 bytes per block)
  const MAX_BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const zlibLen = 2 + raw.length + numBlocks * 5 + 4;
  const zlib = new Uint8Array(zlibLen);
  zlib[0] = 0x78;
  zlib[1] = 0x01;

  let zOff = 2;
  let rOff = 0;
  for (let b = 0; b < numBlocks; b += 1) {
    const remaining = raw.length - rOff;
    const blockLen = Math.min(MAX_BLOCK, remaining);
    const isFinal = b === numBlocks - 1 ? 1 : 0;
    const nlen = blockLen ^ 0xffff;

    zlib[zOff++] = isFinal;
    zlib[zOff++] = blockLen & 0xff;
    zlib[zOff++] = (blockLen >>> 8) & 0xff;
    zlib[zOff++] = nlen & 0xff;
    zlib[zOff++] = (nlen >>> 8) & 0xff;

    zlib.set(raw.subarray(rOff, rOff + blockLen), zOff);
    zOff += blockLen;
    rOff += blockLen;
  }

  writeU32BE(zlib, zOff, adler32(raw));

  const ihdrData = new Uint8Array(13);
  writeU32BE(ihdrData, 0, w);
  writeU32BE(ihdrData, 4, h);
  ihdrData[8] = 8; // Bit depth
  ihdrData[9] = 6; // Color type: RGBA
  ihdrData[10] = 0; // Compression
  ihdrData[11] = 0; // Filter
  ihdrData[12] = 0; // Interlace

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makeChunk('IHDR', ihdrData);
  const idatChunk = makeChunk('IDAT', zlib);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let pOff = 0;
  png.set(signature, pOff); pOff += signature.length;
  png.set(ihdrChunk, pOff); pOff += ihdrChunk.length;
  png.set(idatChunk, pOff); pOff += idatChunk.length;
  png.set(iendChunk, pOff);

  return `data:image/png;base64,${bytesToBase64(png)}`;
}

/**
 * Rasterizes vector signature strokes from canvas coordinates into a crisp PNG data URL.
 */
export function rasterizeSignatureStrokesToPngDataUrl(
  strokes,
  canvasWidth,
  canvasHeight,
  { outputWidth = 360, outputHeight = 140, inkRgb = [15, 23, 42], radius = 2.1 } = {}
) {
  const srcW = Math.max(1, Number(canvasWidth) || outputWidth);
  const srcH = Math.max(1, Number(canvasHeight) || outputHeight);
  const scaleX = outputWidth / srcW;
  const scaleY = outputHeight / srcH;

  const rgba = new Uint8Array(outputWidth * outputHeight * 4); // Transparent background
  const rSquaredMax = (radius + 0.75) * (radius + 0.75);

  const stampSegment = (x0, y0, x1, y1) => {
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 1));
    const maxX = Math.min(outputWidth - 1, Math.ceil(Math.max(x0, x1) + radius + 1));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 1));
    const maxY = Math.min(outputHeight - 1, Math.ceil(Math.max(y0, y1) + radius + 1));

    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLenSq = dx * dx + dy * dy;

    for (let py = minY; py <= maxY; py += 1) {
      for (let px = minX; px <= maxX; px += 1) {
        let t = 0;
        if (segLenSq > 0.0001) {
          t = ((px - x0) * dx + (py - y0) * dy) / segLenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }
        const nearX = x0 + t * dx;
        const nearY = y0 + t * dy;
        const distSq = (px - nearX) * (px - nearX) + (py - nearY) * (py - nearY);

        if (distSq <= rSquaredMax) {
          const dist = Math.sqrt(distSq);
          const coverage = dist <= radius ? 1 : Math.max(0, 1 - (dist - radius) / 0.75);
          const nextAlpha = Math.round(coverage * 255);
          const idx = (py * outputWidth + px) * 4;
          if (nextAlpha > rgba[idx + 3]) {
            rgba[idx] = inkRgb[0];
            rgba[idx + 1] = inkRgb[1];
            rgba[idx + 2] = inkRgb[2];
            rgba[idx + 3] = nextAlpha;
          }
        }
      }
    }
  };

  for (const stroke of strokes || []) {
    const pts = Array.isArray(stroke?.points) ? stroke.points : [];
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      stampSegment(pts[0].x * scaleX, pts[0].y * scaleY, pts[0].x * scaleX, pts[0].y * scaleY);
      continue;
    }
    for (let i = 1; i < pts.length; i += 1) {
      stampSegment(
        pts[i - 1].x * scaleX,
        pts[i - 1].y * scaleY,
        pts[i].x * scaleX,
        pts[i].y * scaleY
      );
    }
  }

  return encodeRgbaToPngDataUrl(rgba, outputWidth, outputHeight);
}

export function computeBase64ByteLength(base64Body) {
  const clean = String(base64Body || '').replace(/\s+/g, '');
  if (!clean) return 0;
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function validateSignatureDataUrl(dataUrl) {
  if (dataUrl === null || dataUrl === undefined || dataUrl === '') {
    return { valid: true, value: null, sizeBytes: 0 };
  }
  const str = String(dataUrl).trim();
  const match = SIGNATURE_DATA_URL_REGEX.exec(str);
  if (!match) {
    return {
      valid: false,
      error: 'Please upload a PNG or JPEG image (max 300KB).',
    };
  }
  const mimeSubtype = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const cleanBase64 = match[2].replace(/\s+/g, '');
  const sizeBytes = computeBase64ByteLength(cleanBase64);
  if (sizeBytes <= 0) {
    return {
      valid: false,
      error: 'The selected signature image is empty.',
    };
  }
  if (sizeBytes > MAX_SIGNATURE_BYTES) {
    return {
      valid: false,
      error: 'Image size exceeds the 300KB limit. Please choose a smaller PNG or JPEG.',
    };
  }
  return {
    valid: true,
    value: `data:image/${mimeSubtype};base64,${cleanBase64}`,
    sizeBytes,
  };
}

function detectMimeSubtypeFromAsset(asset) {
  const mime = String(asset?.mimeType || asset?.type || '').trim().toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpeg';

  const fileName = String(asset?.fileName || asset?.name || '').trim();
  const uriPath = String(asset?.uri || '').split('?')[0];
  const candidate = fileName || uriPath;
  if (/\.png$/i.test(candidate)) return 'png';
  if (/\.jpe?g$/i.test(candidate)) return 'jpeg';
  return null;
}

function isSupportedSignatureFile(asset) {
  const mime = String(asset?.mimeType || asset?.type || '').trim().toLowerCase();
  const fileName = String(asset?.fileName || asset?.name || '').trim();
  const uriPath = String(asset?.uri || '').split('?')[0];
  if (mime) {
    return ALLOWED_MIME_TYPES.has(mime);
  }
  return ALLOWED_EXTENSION_REGEX.test(fileName || uriPath);
}

/**
 * Validates and converts an image asset selected on device to a backend-ready
 * PNG or JPEG base64 Data URL <= 300 KB.
 */
export async function prepareUploadedSignatureAsset(asset) {
  if (!asset || (!asset.uri && !asset.base64)) {
    return { ok: false, error: 'Please select a PNG or JPEG image.' };
  }

  if (!isSupportedSignatureFile(asset)) {
    return {
      ok: false,
      error: 'Please upload a PNG or JPEG image (max 300KB).',
    };
  }

  const reportedSize = Number(asset.fileSize ?? asset.size ?? 0);
  if (reportedSize > MAX_SIGNATURE_BYTES) {
    return {
      ok: false,
      error: 'Image size exceeds the 300KB limit. Please choose a smaller PNG or JPEG.',
    };
  }

  const subtype = detectMimeSubtypeFromAsset(asset);
  if (!subtype) {
    return {
      ok: false,
      error: 'Please upload a PNG or JPEG image (max 300KB).',
    };
  }

  let base64Body = asset.base64 ? String(asset.base64).trim() : '';
  if (!base64Body && asset.uri) {
    try {
      const file = new File(asset.uri);
      if (!file.exists) {
        return { ok: false, error: 'Unable to read the selected image file.' };
      }
      const info = typeof file.info === 'function' ? file.info() : null;
      const diskSize = Number(info?.size ?? file.size ?? 0);
      if (diskSize > MAX_SIGNATURE_BYTES) {
        return {
          ok: false,
          error: 'Image size exceeds the 300KB limit. Please choose a smaller PNG or JPEG.',
        };
      }
      if (typeof file.base64 === 'function') {
        base64Body = await file.base64();
      } else if (typeof file.bytes === 'function') {
        const bytes = await file.bytes();
        base64Body = bytesToBase64(bytes);
      }
    } catch (err) {
      return {
        ok: false,
        error: err?.message || 'Unable to read the selected signature image.',
      };
    }
  }

  if (!base64Body) {
    return { ok: false, error: 'Unable to read the selected signature image.' };
  }

  const candidateDataUrl = base64Body.startsWith('data:')
    ? base64Body
    : `data:image/${subtype};base64,${base64Body}`;

  const checked = validateSignatureDataUrl(candidateDataUrl);
  if (!checked.valid) {
    return { ok: false, error: checked.error };
  }

  return {
    ok: true,
    dataUrl: checked.value,
    sizeBytes: checked.sizeBytes,
  };
}

