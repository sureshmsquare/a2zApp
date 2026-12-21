import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CURRENCY_OPTIONS,
  MODULE_PERMISSION_OPTIONS,
  RECEIPT_LAYOUT_OPTIONS,
  ROLE_LABEL_MAP,
  ROLE_OPTIONS,
  defaultPermissionsForRole,
} from '../../utils/settingsModel';
import {
  Banner,
  Card,
  CardSectionLabel,
  CheckboxRow,
  DropdownField,
  Field,
  PrimaryButton,
  RolePill,
  SecondaryButton,
  SETTINGS_COLORS,
  StatusBadge,
  SwitchRow,
} from './SettingsUi';

export function CompanySection({ value, onChange, errors = {}, disabled = false }) {
  const patch = (next) => onChange?.({ ...value, ...next });

  return (
    <View style={styles.sectionStack}>
      <CardSectionLabel>Business identity</CardSectionLabel>
      <Card>
        <Field
          label="Shop Name"
          required
          value={value.shopName}
          onChangeText={(shopName) => patch({ shopName })}
          placeholder="RetailA2Z Main Store"
          error={errors.shopName}
          disabled={disabled}
        />
        <Field
          label="Legal Name"
          value={value.legalName}
          onChangeText={(legalName) => patch({ legalName })}
          placeholder="Registered business / entity name (optional)"
          error={errors.legalName}
          disabled={disabled}
        />
        <DropdownField
          label="Currency"
          value={value.currency}
          options={CURRENCY_OPTIONS}
          onSelect={(currency) => patch({ currency })}
          disabled={disabled}
          error={errors.currency}
        />
      </Card>

      <CardSectionLabel>Store address</CardSectionLabel>
      <Card>
        <Field
          label="Address Line 1"
          required
          value={value.address1}
          onChangeText={(address1) => patch({ address1 })}
          placeholder="Shop number, street & locality"
          error={errors.address1}
          disabled={disabled}
        />
        <Field
          label="Address Line 2"
          value={value.address2}
          onChangeText={(address2) => patch({ address2 })}
          placeholder="Landmark, area (optional)"
          error={errors.address2}
          disabled={disabled}
        />
        <Field
          label="PIN Code"
          value={value.pin}
          onChangeText={(pin) => patch({ pin: pin.replace(/\D/g, '').slice(0, 6) })}
          placeholder="6-digit PIN code"
          keyboardType="number-pad"
          maxLength={6}
          error={errors.pin}
          disabled={disabled}
          rightAdornment={
            <Ionicons
              name="search-outline"
              size={16}
              color={SETTINGS_COLORS.subtle}
              accessibilityLabel="PIN code auto-fill coming soon"
            />
          }
        />
        <View style={styles.twoColRow}>
          <View style={styles.twoColItem}>
            <Field
              label="City"
              value={value.city}
              onChangeText={(city) => patch({ city })}
              placeholder="City"
              error={errors.city}
              disabled={disabled}
            />
          </View>
          <View style={styles.twoColItem}>
            <Field
              label="State"
              value={value.state}
              onChangeText={(state) => patch({ state })}
              placeholder="State"
              error={errors.state}
              disabled={disabled}
            />
          </View>
        </View>
      </Card>

      <CardSectionLabel>Contact details</CardSectionLabel>
      <Card>
        <View style={styles.twoColRow}>
          <View style={styles.twoColItem}>
            <Field
              label="Phone"
              value={value.phone}
              onChangeText={(phone) => patch({ phone })}
              placeholder="9820112233"
              keyboardType="phone-pad"
              error={errors.phone}
              disabled={disabled}
            />
          </View>
          <View style={styles.twoColItem}>
            <Field
              label="Email"
              value={value.email}
              onChangeText={(email) => patch({ email })}
              placeholder="store@company.com"
              keyboardType="email-address"
              autoCapitalize="none"
              error={errors.email}
              disabled={disabled}
            />
          </View>
        </View>
      </Card>
    </View>
  );
}

export function TaxSection({ value, onChange, errors = {}, disabled = false }) {
  const patch = (next) => onChange?.({ ...value, ...next });

  return (
    <View style={styles.sectionStack}>
      <CardSectionLabel>GST configuration</CardSectionLabel>
      <Card>
        <Field
          label="Default Tax Rate (%)"
          value={value.gstRate === '' ? '' : String(value.gstRate)}
          onChangeText={(text) => {
            const cleaned = text.replace(/[^0-9.]/g, '');
            patch({ gstRate: cleaned });
          }}
          placeholder="18"
          keyboardType="decimal-pad"
          error={errors.gstRate}
          disabled={disabled}
          hint="Applied as the store default GST rate (0–100%)."
        />
        <SwitchRow
          label="Tax Inclusive"
          description="If ON, selling prices include GST. If OFF, GST is added at billing."
          value={value.taxInclusive}
          onValueChange={(taxInclusive) => patch({ taxInclusive })}
          disabled={disabled}
          isLast
        />
      </Card>
    </View>
  );
}

export function BillingSection({ value, onChange, errors = {}, disabled = false }) {
  const patch = (next) => onChange?.({ ...value, ...next });
  const toggleMode = (modeKey, enabled) => {
    patch({
      modes: {
        ...value.modes,
        [modeKey]: Boolean(enabled),
      },
    });
  };

  return (
    <View style={styles.sectionStack}>
      <CardSectionLabel>Stock controls</CardSectionLabel>
      <Card>
        <Field
          label="Low Stock Alert"
          value={value.lowStockAlert === '' ? '' : String(value.lowStockAlert)}
          onChangeText={(text) => {
            const digits = text.replace(/\D/g, '');
            patch({ lowStockAlert: digits });
          }}
          placeholder="5"
          keyboardType="number-pad"
          error={errors.lowStockAlert}
          disabled={disabled}
          hint="Items at or below this quantity show low-stock warnings."
        />
        <SwitchRow
          label="Allow selling below zero stock"
          description="Permit billing items even when tracked stock drops below zero."
          value={value.allowNegativeStock}
          onValueChange={(allowNegativeStock) => patch({ allowNegativeStock })}
          disabled={disabled}
          isLast
        />
      </Card>

      <CardSectionLabel>Allowed payment modes</CardSectionLabel>
      <Card style={styles.tightCard}>
        <CheckboxRow
          label="Cash"
          description="Accept cash settlement at billing"
          checked={value.modes.cash}
          onToggle={(v) => toggleMode('cash', v)}
          disabled={disabled}
        />
        <CheckboxRow
          label="UPI"
          description="Accept UPI / QR code payments"
          checked={value.modes.upi}
          onToggle={(v) => toggleMode('upi', v)}
          disabled={disabled}
        />
        <CheckboxRow
          label="Card"
          description="Accept debit or credit card payments"
          checked={value.modes.card}
          onToggle={(v) => toggleMode('card', v)}
          disabled={disabled}
        />
        <CheckboxRow
          label="Credit"
          description="Allow credit / udhaar billing to linked customers"
          checked={value.modes.credit}
          onToggle={(v) => toggleMode('credit', v)}
          disabled={disabled}
          isLast
        />
      </Card>
    </View>
  );
}

export function ReceiptSection({
  value,
  onChange,
  errors = {},
  disabled = false,
  signatureBusy = false,
  signatureNotice = null,
  onDismissSignatureNotice,
  onOpenSignatureModal,
  onRequestRemoveSignature,
}) {
  const patch = (next) => onChange?.({ ...value, ...next });

  return (
    <View style={styles.sectionStack}>
      <CardSectionLabel>Bill style</CardSectionLabel>
      <Card>
        <DropdownField
          label="PDF bill layout"
          value={value.layout}
          options={RECEIPT_LAYOUT_OPTIONS}
          onSelect={(layout) => patch({ layout })}
          disabled={disabled}
          error={errors.layout}
        />
        <Field
          label="Signatory name"
          value={value.signatory}
          onChangeText={(signatory) => patch({ signatory })}
          placeholder="For RetailA2Z Main Store"
          error={errors.signatory}
          disabled={disabled}
          hint="Printed above the authorised signature block on receipts."
        />
        <Field
          label="Terms & conditions"
          value={value.terms}
          onChangeText={(terms) => patch({ terms })}
          placeholder="Goods once sold will not be returned."
          multiline
          maxLength={2000}
          error={errors.terms}
          disabled={disabled}
        />
      </Card>

      <CardSectionLabel>Authorised signature</CardSectionLabel>
      <Card>
        <Text style={styles.helperIntro}>
          Changes to your signature save immediately and keep any unsaved Bill style edits intact.
        </Text>

        {signatureNotice?.text ? (
          <Banner
            tone={signatureNotice.tone}
            text={signatureNotice.text}
            onDismiss={onDismissSignatureNotice}
          />
        ) : null}

        {value.signatureDataUrl ? (
          <View style={styles.signaturePreviewBox}>
            <Image
              source={{ uri: value.signatureDataUrl }}
              style={styles.signaturePreviewImg}
              resizeMode="contain"
              accessibilityLabel="Authorised signature preview"
            />
          </View>
        ) : (
          <View style={styles.signatureEmptyBox}>
            <Ionicons name="create-outline" size={24} color={SETTINGS_COLORS.subtle} />
            <Text style={styles.signatureEmptyText}>No authorised signature saved yet</Text>
          </View>
        )}

        <View style={styles.twoColRow}>
          <PrimaryButton
            title={value.signatureDataUrl ? 'Change signature' : 'Add signature'}
            icon="create-outline"
            onPress={onOpenSignatureModal}
            disabled={disabled || signatureBusy}
            loading={signatureBusy}
            style={{ flex: 1.2 }}
          />
          {value.signatureDataUrl ? (
            <SecondaryButton
              title="Remove"
              icon="trash-outline"
              danger
              onPress={onRequestRemoveSignature}
              disabled={disabled || signatureBusy}
              style={{ flex: 0.9 }}
            />
          ) : null}
        </View>
      </Card>
    </View>
  );
}

export function NotificationsSection({ value, onChange, disabled = false }) {
  const patch = (next) => onChange?.({ ...value, ...next });

  return (
    <View style={styles.sectionStack}>
      <CardSectionLabel>Customer credit alerts</CardSectionLabel>
      <Card style={styles.tightCard}>
        <SwitchRow
          label="Credit Limit Alerts"
          description="Warn when a customer bill approaches or exceeds their approved credit limit."
          value={value.creditLimitAlerts}
          onValueChange={(creditLimitAlerts) => patch({ creditLimitAlerts })}
          disabled={disabled}
        />
        <SwitchRow
          label="Overdue Alerts"
          description="Highlight overdue credit invoices during billing and collections."
          value={value.overdueAlerts}
          onValueChange={(overdueAlerts) => patch({ overdueAlerts })}
          disabled={disabled}
          isLast
        />
      </Card>
    </View>
  );
}

export function StaffSection({
  staff = [],
  statusBusyId = null,
  statusNotice = null,
  onDismissStatusNotice,
  onAddStaff,
  onEditStaff,
  onToggleStatus,
}) {
  return (
    <View style={styles.sectionStack}>
      <View style={styles.staffTopBar}>
        <Text style={styles.staffCountText}>
          {staff.length} {staff.length === 1 ? 'member' : 'members'} in this store
        </Text>
        <PrimaryButton
          title="Add staff"
          icon="person-add-outline"
          onPress={onAddStaff}
          style={styles.addStaffBtn}
        />
      </View>

      {statusNotice?.text ? (
        <Banner
          tone={statusNotice.tone}
          text={statusNotice.text}
          onDismiss={onDismissStatusNotice}
        />
      ) : null}

      {staff.length === 0 ? (
        <Card style={styles.emptyStaffCard}>
          <Ionicons name="people-outline" size={28} color={SETTINGS_COLORS.subtle} />
          <Text style={styles.emptyStaffTitle}>No staff accounts yet</Text>
          <Text style={styles.emptyStaffHint}>
            Add salesmen, collections staff, or additional admins to this store.
          </Text>
        </Card>
      ) : (
        staff.map((member) => {
          const isToggling = statusBusyId === member.id;
          const roleLabel = ROLE_LABEL_MAP[member.role] || member.role;
          const permLabels = (member.permissions || []).map(
            (id) => MODULE_PERMISSION_OPTIONS.find((p) => p.id === id)?.label || id
          );

          return (
            <Card key={member.id || member.email} style={styles.staffCard}>
              <View style={styles.staffCardHeader}>
                <View style={styles.staffAvatar}>
                  <Text style={styles.staffAvatarText}>
                    {(member.name || 'S').slice(0, 2).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.staffMeta}>
                  <View style={styles.staffNameRow}>
                    <Text style={styles.staffName} numberOfLines={1}>
                      {member.name}
                    </Text>
                    {member.isSelf ? (
                      <View style={styles.youBadge}>
                        <Text style={styles.youBadgeText}>you</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.staffEmail} numberOfLines={1}>
                    {member.email}
                  </Text>
                </View>
                <StatusBadge active={member.active} />
              </View>

              <View style={styles.staffTagsRow}>
                <RolePill label={roleLabel} roleId={member.role} />
                <Text style={styles.staffPermsText} numberOfLines={1}>
                  {permLabels.length > 0 ? permLabels.join(' · ') : 'No module permissions'}
                </Text>
              </View>

              <View style={styles.staffActionsRow}>
                <SecondaryButton
                  title="Edit"
                  icon="create-outline"
                  onPress={() => onEditStaff?.(member)}
                  disabled={Boolean(statusBusyId)}
                  style={styles.staffActionBtn}
                />
                {member.isSelf ? (
                  <View style={styles.selfLockPill}>
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={14}
                      color={SETTINGS_COLORS.muted}
                    />
                    <Text style={styles.selfLockText}>Current user</Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => onToggleStatus?.(member)}
                    disabled={Boolean(statusBusyId)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      member.active ? `Deactivate ${member.name}` : `Activate ${member.name}`
                    }
                    style={[
                      styles.toggleStatusBtn,
                      member.active
                        ? styles.toggleStatusDeactivate
                        : styles.toggleStatusActivate,
                      Boolean(statusBusyId) && { opacity: 0.6 },
                    ]}
                  >
                    {isToggling ? (
                      <ActivityIndicator
                        size="small"
                        color={
                          member.active ? SETTINGS_COLORS.danger : SETTINGS_COLORS.success
                        }
                      />
                    ) : (
                      <Text
                        style={[
                          styles.toggleStatusText,
                          {
                            color: member.active
                              ? SETTINGS_COLORS.danger
                              : SETTINGS_COLORS.success,
                          },
                        ]}
                      >
                        {member.active ? 'Deactivate' : 'Activate'}
                      </Text>
                    )}
                  </Pressable>
                )}
              </View>
            </Card>
          );
        })
      )}
    </View>
  );
}

export function PersonSection({
  draft,
  isEdit = false,
  isSelf = false,
  errors = {},
  submitError = '',
  saving = false,
  onChange,
  onSubmit,
  onCancel,
}) {
  const [showPassword, setShowPassword] = useState(false);

  const patch = (next) => onChange?.({ ...draft, ...next });

  const handleRoleChange = (nextRole) => {
    patch({
      role: nextRole,
      permissions: defaultPermissionsForRole(nextRole),
    });
  };

  const handleTogglePermission = (permId) => {
    const current = Array.isArray(draft.permissions) ? draft.permissions : [];
    const exists = current.includes(permId);
    const next = exists
      ? current.filter((p) => p !== permId)
      : [...current, permId];
    patch({ permissions: next });
  };

  const roleSelectOptions = ROLE_OPTIONS.map((r) => ({
    value: r.id,
    label: r.label,
  }));

  return (
    <View style={styles.sectionStack}>
      {submitError ? <Banner tone="error" text={submitError} /> : null}

      <CardSectionLabel>{isEdit ? 'Staff details' : 'New staff account'}</CardSectionLabel>
      <Card>
        <Field
          label="Name"
          required
          value={draft.name}
          onChangeText={(name) => patch({ name })}
          placeholder="Full name"
          error={errors.name}
          disabled={saving}
        />

        <Field
          label="Email"
          required={!isEdit}
          value={draft.email}
          onChangeText={(email) => patch({ email })}
          placeholder="staff@retaila2z.com"
          keyboardType="email-address"
          autoCapitalize="none"
          error={errors.email}
          disabled={saving || isEdit}
          hint={isEdit ? 'Email cannot be changed after account creation.' : ''}
        />

        {!isEdit ? (
          <Field
            label="Password"
            required
            value={draft.password}
            onChangeText={(password) => patch({ password })}
            placeholder="Minimum 8 characters"
            autoCapitalize="none"
            secureTextEntry={!showPassword}
            error={errors.password}
            disabled={saving}
            rightAdornment={
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                hitSlop={8}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={SETTINGS_COLORS.muted}
                />
              </Pressable>
            }
          />
        ) : null}

        <DropdownField
          label="Role"
          value={draft.role}
          options={roleSelectOptions}
          onSelect={handleRoleChange}
          disabled={saving || isSelf}
          error={errors.role}
          hint={isSelf ? 'You cannot change your own role.' : ''}
        />
      </Card>

      <CardSectionLabel>Module access</CardSectionLabel>
      <Card style={styles.tightCard}>
        {MODULE_PERMISSION_OPTIONS.map((perm, idx) => (
          <CheckboxRow
            key={perm.id}
            label={perm.label}
            checked={Boolean(draft.permissions?.includes(perm.id))}
            onToggle={() => handleTogglePermission(perm.id)}
            disabled={saving}
            isLast={idx === MODULE_PERMISSION_OPTIONS.length - 1}
          />
        ))}
      </Card>

      <View style={styles.twoColRow}>
        <SecondaryButton
          title="Cancel"
          onPress={onCancel}
          disabled={saving}
          style={{ flex: 0.9 }}
        />
        <PrimaryButton
          title={isEdit ? 'Update Staff' : 'Create account'}
          onPress={onSubmit}
          disabled={saving}
          loading={saving}
          style={{ flex: 1.4 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionStack: {
    gap: 10,
  },
  tightCard: {
    paddingVertical: 6,
    gap: 0,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  twoColItem: {
    flex: 1,
  },
  helperIntro: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
    lineHeight: 17,
  },
  signaturePreviewBox: {
    height: 112,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    backgroundColor: '#FFFFFF',
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signaturePreviewImg: {
    width: '100%',
    height: 88,
  },
  signatureEmptyBox: {
    height: 92,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: SETTINGS_COLORS.lineStrong,
    backgroundColor: '#FFFDFB',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  signatureEmptyText: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.subtle,
    fontWeight: '500',
  },
  staffTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  staffCountText: {
    fontSize: 13,
    fontWeight: '600',
    color: SETTINGS_COLORS.muted,
  },
  addStaffBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  emptyStaffCard: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 6,
  },
  emptyStaffTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  emptyStaffHint: {
    fontSize: 13,
    color: SETTINGS_COLORS.muted,
    textAlign: 'center',
  },
  staffCard: {
    gap: 10,
  },
  staffCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  staffAvatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: SETTINGS_COLORS.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  staffAvatarText: {
    fontSize: 13,
    fontWeight: '800',
    color: SETTINGS_COLORS.peachDeep,
  },
  staffMeta: {
    flex: 1,
    gap: 2,
  },
  staffNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  staffName: {
    fontSize: 15,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
    flexShrink: 1,
  },
  youBadge: {
    backgroundColor: SETTINGS_COLORS.cardAlt,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: '#F3D2AE',
  },
  youBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: SETTINGS_COLORS.peachDeep,
  },
  staffEmail: {
    fontSize: 12.5,
    color: SETTINGS_COLORS.muted,
  },
  staffTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  staffPermsText: {
    flex: 1,
    fontSize: 12,
    color: SETTINGS_COLORS.muted,
  },
  staffActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: SETTINGS_COLORS.line,
  },
  staffActionBtn: {
    flex: 1,
    paddingVertical: 8,
  },
  selfLockPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F7F2EC',
  },
  selfLockText: {
    fontSize: 12,
    fontWeight: '600',
    color: SETTINGS_COLORS.muted,
  },
  toggleStatusBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  toggleStatusDeactivate: {
    borderColor: '#F5C2C2',
    backgroundColor: '#FFF9F9',
  },
  toggleStatusActivate: {
    borderColor: '#BBE2C8',
    backgroundColor: SETTINGS_COLORS.successBg,
  },
  toggleStatusText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

