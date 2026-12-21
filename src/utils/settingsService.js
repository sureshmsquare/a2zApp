import * as ImagePicker from 'expo-image-picker';
import { settingsApi } from '../api/settingsApi';
import {
  buildBillingPreferencesPayload,
  buildCompanyPayload,
  buildCreateStaffPayload,
  buildNotificationsPreferencesPayload,
  buildReceiptStylePayload,
  buildSignaturePayload,
  buildStorePreferencePatchFromDto,
  buildTaxPreferencesPayload,
  buildUpdateStaffPayload,
  defaultPermissionsForRole,
  mapApiStoreToSettingsSnapshot,
  normalizeStaffMember,
} from './settingsModel';
import { prepareUploadedSignatureAsset, validateSignatureDataUrl } from './settingsPng';

export function classifySettingsError(err, fallback = 'Request failed. Please try again.') {
  const status = err?.response?.status ?? err?.status ?? null;
  const data = err?.response?.data ?? err?.data ?? null;
  const message =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof err?.message === 'string' && err.message.trim()) ||
    fallback;

  return {
    status,
    isUnauthorized: status === 401,
    isForbidden: status === 403,
    isConflict: status === 409,
    isCanceled: Boolean(err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED'),
    message,
    fieldErrors: extractFieldErrors(data),
  };
}

function extractFieldErrors(data) {
  const raw = data?.errors;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const map = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim()) {
      map[key] = val.trim();
    }
  }
  return map;
}

export function createSettingsService({
  api = settingsApi,
  imagePicker = ImagePicker,
} = {}) {
  return {
    async load({ currentUser = null, expectedStoreId = null, signal } = {}) {
      const [companyRes, staffRes] = await Promise.all([
        api.getCompanySettings({ signal }),
        api.getStaff({ signal }),
      ]);

      if (!companyRes?.success || !companyRes?.data) {
        throw new Error(companyRes?.message || 'Failed to fetch store settings.');
      }

      const returnedStoreId = companyRes.data.id ? String(companyRes.data.id) : null;
      if (expectedStoreId && returnedStoreId && String(expectedStoreId) !== returnedStoreId) {
        const mismatchErr = new Error('Active store changed while loading settings.');
        mismatchErr.isStaleStore = true;
        throw mismatchErr;
      }

      const staffDtos = Array.isArray(staffRes?.data) ? staffRes.data : [];
      return mapApiStoreToSettingsSnapshot(companyRes.data, staffDtos, currentUser);
    },

    async saveCompany(companyDraft, { currentUser = null } = {}) {
      const payload = buildCompanyPayload(companyDraft);
      const res = await api.updateCompanySettings(payload);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update company settings.');
      }
      return {
        storeDto: res.data,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        snapshotPatch: mapApiStoreToSettingsSnapshot(res.data, [], currentUser),
        message: 'Company details saved successfully.',
      };
    },

    async saveTax(taxDraft, { currentUser = null } = {}) {
      const payload = buildTaxPreferencesPayload(taxDraft);
      const res = await api.updatePreferences(payload);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update tax settings.');
      }
      return {
        storeDto: res.data,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        snapshotPatch: mapApiStoreToSettingsSnapshot(res.data, [], currentUser),
        message: 'Tax settings saved successfully.',
      };
    },

    async saveBilling(billingDraft, { currentUser = null } = {}) {
      const payload = buildBillingPreferencesPayload(billingDraft);
      const res = await api.updatePreferences(payload);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update billing settings.');
      }
      return {
        storeDto: res.data,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        snapshotPatch: mapApiStoreToSettingsSnapshot(res.data, [], currentUser),
        message: 'Billing settings saved successfully.',
      };
    },

    async saveNotifications(notificationsDraft, { currentUser = null } = {}) {
      const payload = buildNotificationsPreferencesPayload(notificationsDraft);
      const res = await api.updatePreferences(payload);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update notification settings.');
      }
      return {
        storeDto: res.data,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        snapshotPatch: mapApiStoreToSettingsSnapshot(res.data, [], currentUser),
        message: 'Notification settings saved successfully.',
      };
    },

    async saveReceiptStyle(receiptDraft, { currentUser = null } = {}) {
      const payload = buildReceiptStylePayload(receiptDraft);
      const res = await api.updateReceiptSettings(payload);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update receipt settings.');
      }
      return {
        storeDto: res.data,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        snapshotPatch: mapApiStoreToSettingsSnapshot(res.data, [], currentUser),
        message: 'Receipt settings saved successfully.',
      };
    },

    async saveSignature(signatureDataUrl) {
      const checked = validateSignatureDataUrl(signatureDataUrl ?? null);
      if (!checked.valid) {
        throw new Error(checked.error);
      }

      const payload = buildSignaturePayload(checked.value);
      const res = await api.updateReceiptSettings(payload);
      if (!res?.success || !res?.data) {
        throw new Error(
          res?.message ||
            (checked.value
              ? 'Failed to save authorised signature.'
              : 'Failed to remove authorised signature.')
        );
      }

      return {
        signatureDataUrl: res.data.authorisedSignature ?? checked.value ?? null,
        storePatch: buildStorePreferencePatchFromDto(res.data),
        message: checked.value
          ? 'Authorised signature saved successfully.'
          : 'Authorised signature removed.',
      };
    },

    async saveStaffMember(memberDraft, { existingMember = null, currentUser = null } = {}) {
      let res;
      if (existingMember?.id) {
        const payload = buildUpdateStaffPayload(memberDraft);
        res = await api.updateStaff(existingMember.id, payload);
      } else {
        const payload = buildCreateStaffPayload(memberDraft);
        res = await api.createStaff(payload);
      }

      if (!res?.success || !res?.data) {
        throw new Error(
          res?.message ||
            (existingMember?.id
              ? 'Failed to update staff member.'
              : 'Failed to create staff member.')
        );
      }

      const savedMember = normalizeStaffMember(res.data, currentUser);

      // Refresh staff list after confirmed persistence, without ever failing or re-submitting mutation on refresh failure
      let refreshedStaff = null;
      let refreshWarning = '';
      try {
        const staffRes = await api.getStaff();
        if (staffRes?.success && Array.isArray(staffRes.data)) {
          refreshedStaff = staffRes.data.map((m) => normalizeStaffMember(m, currentUser));
        }
      } catch (refreshErr) {
        refreshWarning = classifySettingsError(
          refreshErr,
          'Account saved, but the staff list could not refresh right now.'
        ).message;
      }

      return {
        savedMember,
        staffList: refreshedStaff,
        refreshWarning,
        message: existingMember?.id
          ? 'Staff account updated successfully.'
          : 'Staff account created successfully.',
      };
    },

    async toggleStaffStatus(member, { currentUser = null } = {}) {
      if (!member?.id) {
        throw new Error('Staff account ID is required.');
      }
      if (member.isSelf || (currentUser?.id && String(member.id) === String(currentUser.id))) {
        throw new Error('You cannot deactivate your own account.');
      }
      const nextActive = !member.active;
      const res = await api.toggleStaffStatus(member.id, nextActive);
      if (!res?.success || !res?.data) {
        throw new Error(res?.message || 'Failed to update staff status.');
      }

      return {
        savedMember: normalizeStaffMember(res.data, currentUser),
        message: nextActive ? 'Staff account activated.' : 'Staff account deactivated.',
      };
    },

    async pickSignatureImage() {
      if (typeof imagePicker?.requestMediaLibraryPermissionsAsync === 'function') {
        const perm = await imagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm?.granted) {
          return {
            ok: false,
            error: 'Photo library permission is required to upload a signature image.',
          };
        }
      }

      const picked = await imagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
        base64: true,
      });

      if (!picked || picked.canceled || !Array.isArray(picked.assets) || picked.assets.length === 0) {
        return { ok: false, canceled: true };
      }

      return prepareUploadedSignatureAsset(picked.assets[0]);
    },

    createBlankStaffDraft(role = 'salesman') {
      return {
        name: '',
        email: '',
        password: '',
        role,
        permissions: defaultPermissionsForRole(role),
        active: true,
      };
    },
  };
}

