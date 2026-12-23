import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const SCAN_BEEP_ASSET = require('../../assets/sounds/scan-beep.wav');

export const SCAN_COOLDOWN_MS = 1000;
export const SUCCESS_FRAME_DURATION_MS = 500;
export const SUCCESS_OVERLAY_DURATION_MS = 1500;
export const ERROR_FEEDBACK_DURATION_MS = 1500;

/**
 * Formats line quantities cleanly (integers without trailing zeroes, up to 3 decimals).
 */
export function formatScanQuantity(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '1';
  return String(Number(num.toFixed(3)));
}

/**
 * Extracts authoritative server-updated total quantity for the scanned line from addLine response.
 */
export function extractAddedLineQuantity(addRes, itemId, unitType = 'UNIT') {
  const nextDraft = addRes?.data || addRes?.draft || null;
  const lines = Array.isArray(nextDraft?.lines) ? nextDraft.lines : [];
  const mergedId = addRes?.mergedInto ? String(addRes.mergedInto) : null;

  if (mergedId) {
    const mergedLine = lines.find((line) => String(line?.lineId || line?._id || '') === mergedId);
    if (mergedLine && Number.isFinite(Number(mergedLine.quantity))) {
      return formatScanQuantity(mergedLine.quantity);
    }
  }

  const targetItemId = itemId ? String(itemId) : '';
  const targetUnitType = String(unitType || 'UNIT').toUpperCase();
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (
      line &&
      line.status === 'matched' &&
      String(line.itemId || '') === targetItemId &&
      String(line.unitType || 'UNIT').toUpperCase() === targetUnitType &&
      Number.isFinite(Number(line.quantity))
    ) {
      return formatScanQuantity(line.quantity);
    }
  }

  if (Number.isFinite(Number(addRes?.quantity))) {
    return formatScanQuantity(addRes.quantity);
  }

  return '1';
}

/**
 * Preloads the offline POS beep player cleanly; failures never block scanner operation.
 */
export function createScannerAudioPlayer() {
  try {
    if (typeof setAudioModeAsync === 'function') {
      Promise.resolve(
        setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'mixWithOthers',
          shouldPlayInBackground: false,
        })
      ).catch(() => {});
    }
    if (typeof createAudioPlayer === 'function') {
      return createAudioPlayer(SCAN_BEEP_ASSET);
    }
  } catch {
    // Offline audio setup failure must never block billing
  }
  return null;
}

export function releaseScannerAudioPlayer(player) {
  if (!player) return;
  try {
    if (typeof player.remove === 'function') {
      player.remove();
    } else if (typeof player.unloadAsync === 'function') {
      Promise.resolve(player.unloadAsync()).catch(() => {});
    }
  } catch {
    // Ignore cleanup errors on unmount
  }
}

export function playScanSuccessSound(player) {
  if (!player) return;
  try {
    if (typeof player.seekTo === 'function' && Number(player.currentTime) > 0) {
      Promise.resolve(player.seekTo(0))
        .then(() => {
          try {
            player.play?.();
          } catch {
            // Sound failure must never block billing
          }
        })
        .catch(() => {
          try {
            player.play?.();
          } catch {
            // Sound failure must never block billing
          }
        });
      return;
    }
    player.play?.();
  } catch {
    // Sound failure must never block billing
  }
}

export function triggerScanSuccessHaptic() {
  try {
    if (typeof Haptics?.impactAsync === 'function') {
      const style = Haptics?.ImpactFeedbackStyle?.Light ?? 'light';
      Promise.resolve(Haptics.impactAsync(style)).catch(() => {});
    }
  } catch {
    // Vibration failure must never block billing
  }
}
