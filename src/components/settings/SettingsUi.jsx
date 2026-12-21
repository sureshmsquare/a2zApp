import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const SETTINGS_COLORS = {
  bg: '#FFF8EF',
  card: '#FFFFFF',
  cardAlt: '#FFF4E6',
  ink: '#1C1510',
  muted: '#78685A',
  subtle: '#9C8D7E',
  line: '#EEE4D7',
  lineStrong: '#E2D6C5',
  orange: '#ed7922',
  orangeDeep: '#D85B0A',
  orangeTint: '#FDE7D4',
  peach: '#FFDFBF',
  peachDeep: '#9A3F09',
  success: '#1D7A4C',
  successBg: '#EAF6EE',
  danger: '#B91C1C',
  dangerBg: '#FEECEC',
};

export function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function CardSectionLabel({ children }) {
  return <Text style={styles.cardSectionLabel}>{children}</Text>;
}

export function Banner({ tone = 'info', text, onDismiss }) {
  if (!text) return null;
  const isError = tone === 'error';
  const isSuccess = tone === 'success';
  const bg = isError
    ? SETTINGS_COLORS.dangerBg
    : isSuccess
      ? SETTINGS_COLORS.successBg
      : SETTINGS_COLORS.orangeTint;
  const fg = isError
    ? SETTINGS_COLORS.danger
    : isSuccess
      ? SETTINGS_COLORS.success
      : SETTINGS_COLORS.peachDeep;
  const icon = isError
    ? 'alert-circle-outline'
    : isSuccess
      ? 'checkmark-circle-outline'
      : 'information-circle-outline';

  return (
    <View
      style={[styles.banner, { backgroundColor: bg, borderColor: `${fg}30` }]}
      accessibilityRole="alert"
    >
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[styles.bannerText, { color: fg }]}>{text}</Text>
      {onDismiss ? (
        <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel="Dismiss message">
          <Ionicons name="close" size={16} color={fg} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  icon = null,
  style,
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.primaryBtn,
        (disabled || loading) && styles.btnDisabled,
        pressed && !disabled && !loading && styles.btnPressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color="#FFFFFF" />
      ) : icon ? (
        <Ionicons name={icon} size={16} color="#FFFFFF" />
      ) : null}
      <Text style={styles.primaryBtnText}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  disabled = false,
  danger = false,
  icon = null,
  style,
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.secondaryBtn,
        danger && styles.secondaryBtnDanger,
        disabled && styles.btnDisabled,
        pressed && !disabled && styles.btnPressed,
        style,
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={15}
          color={danger ? SETTINGS_COLORS.danger : SETTINGS_COLORS.ink}
        />
      ) : null}
      <Text
        style={[
          styles.secondaryBtnText,
          danger && { color: SETTINGS_COLORS.danger },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder = '',
  required = false,
  hint = '',
  error = '',
  editable = true,
  disabled = false,
  multiline = false,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  secureTextEntry = false,
  maxLength,
  rightAdornment = null,
  accessibilityLabel,
}) {
  const isEditable = editable && !disabled;
  return (
    <View style={styles.fieldWrap}>
      {label ? (
        <Text style={styles.fieldLabel}>
          {label}
          {required ? <Text style={styles.requiredMark}> *</Text> : null}
        </Text>
      ) : null}
      <View
        style={[
          styles.inputShell,
          multiline && styles.inputShellMultiline,
          !isEditable && styles.inputShellDisabled,
          Boolean(error) && styles.inputShellError,
        ]}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={SETTINGS_COLORS.subtle}
          editable={isEditable}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          secureTextEntry={secureTextEntry}
          maxLength={maxLength}
          accessibilityLabel={accessibilityLabel || label}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            !isEditable && styles.inputDisabledText,
          ]}
        />
        {rightAdornment ? <View style={styles.inputAdornment}>{rightAdornment}</View> : null}
      </View>
      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function DropdownField({
  label,
  value,
  options = [],
  onSelect,
  disabled = false,
  hint = '',
  error = '',
}) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(
    () => options.find((opt) => String(opt.value) === String(value)) || options[0],
    [options, value]
  );

  return (
    <View style={styles.fieldWrap}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <Pressable
        onPress={() => {
          if (!disabled) setOpen(true);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          styles.selectTrigger,
          disabled && styles.inputShellDisabled,
          Boolean(error) && styles.inputShellError,
        ]}
      >
        <Text
          style={[
            styles.selectTriggerText,
            disabled && styles.inputDisabledText,
          ]}
          numberOfLines={1}
        >
          {selected?.label || String(value || '')}
        </Text>
        <Ionicons
          name="chevron-down"
          size={17}
          color={disabled ? SETTINGS_COLORS.subtle : SETTINGS_COLORS.muted}
        />
      </Pressable>
      {error ? (
        <Text style={styles.fieldError}>{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{label || 'Choose option'}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={SETTINGS_COLORS.muted} />
              </Pressable>
            </View>
            <View style={styles.modalOptionList}>
              {options.map((opt) => {
                const active = String(opt.value) === String(value);
                return (
                  <Pressable
                    key={String(opt.value)}
                    onPress={() => {
                      setOpen(false);
                      onSelect?.(opt.value);
                    }}
                    style={[
                      styles.modalOptionRow,
                      active && styles.modalOptionRowActive,
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.modalOptionLabel,
                          active && styles.modalOptionLabelActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                      {opt.hint ? (
                        <Text style={styles.modalOptionHint}>{opt.hint}</Text>
                      ) : null}
                    </View>
                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={SETTINGS_COLORS.orangeDeep}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function SwitchRow({
  label,
  description = '',
  value,
  onValueChange,
  disabled = false,
  isLast = false,
}) {
  return (
    <Pressable
      onPress={() => {
        if (!disabled) onValueChange?.(!value);
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: Boolean(value), disabled }}
      accessibilityLabel={label}
      style={[
        styles.switchRow,
        !isLast && styles.rowDivider,
        disabled && { opacity: 0.6 },
      ]}
    >
      <View style={styles.switchMeta}>
        <Text style={styles.switchLabel}>{label}</Text>
        {description ? <Text style={styles.switchDesc}>{description}</Text> : null}
      </View>
      <Switch
        value={Boolean(value)}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: '#DFD4C5', true: '#F7A96D' }}
        thumbColor={value ? SETTINGS_COLORS.orangeDeep : '#FFFFFF'}
      />
    </Pressable>
  );
}

export function CheckboxRow({
  label,
  description = '',
  checked,
  onToggle,
  disabled = false,
  isLast = false,
}) {
  return (
    <Pressable
      onPress={() => {
        if (!disabled) onToggle?.(!checked);
      }}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: Boolean(checked), disabled }}
      accessibilityLabel={label}
      style={[
        styles.switchRow,
        !isLast && styles.rowDivider,
        disabled && { opacity: 0.55 },
      ]}
    >
      <View
        style={[
          styles.checkboxBox,
          checked && styles.checkboxBoxChecked,
        ]}
      >
        {checked ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
      </View>
      <View style={styles.switchMeta}>
        <Text style={styles.switchLabel}>{label}</Text>
        {description ? <Text style={styles.switchDesc}>{description}</Text> : null}
      </View>
    </Pressable>
  );
}

export function StatusBadge({ active }) {
  return (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: active
            ? SETTINGS_COLORS.successBg
            : SETTINGS_COLORS.dangerBg,
        },
      ]}
    >
      <View
        style={[
          styles.statusDot,
          {
            backgroundColor: active
              ? SETTINGS_COLORS.success
              : SETTINGS_COLORS.danger,
          },
        ]}
      />
      <Text
        style={[
          styles.statusText,
          { color: active ? SETTINGS_COLORS.success : SETTINGS_COLORS.danger },
        ]}
      >
        {active ? 'Active' : 'Inactive'}
      </Text>
    </View>
  );
}

export function RolePill({ label, roleId }) {
  const isAdmin = roleId === 'admin';
  return (
    <View
      style={[
        styles.rolePill,
        {
          backgroundColor: isAdmin ? SETTINGS_COLORS.orangeTint : '#F3EDE4',
        },
      ]}
    >
      <Text
        style={[
          styles.rolePillText,
          { color: isAdmin ? SETTINGS_COLORS.peachDeep : SETTINGS_COLORS.muted },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function SaveStickyBar({
  dirty,
  saving,
  label = 'Save changes',
  onSave,
  onDiscard,
}) {
  return (
    <View style={styles.stickyBar}>
      <View style={styles.stickyInner}>
        {dirty ? (
          <Pressable
            onPress={onDiscard}
            disabled={saving}
            hitSlop={6}
            style={styles.discardTextBtn}
          >
            <Text style={styles.discardText}>Discard</Text>
          </Pressable>
        ) : (
          <View style={styles.savedStatusChip}>
            <Ionicons
              name="checkmark-circle-outline"
              size={15}
              color={SETTINGS_COLORS.success}
            />
            <Text style={styles.savedStatusText}>All changes saved</Text>
          </View>
        )}

        <PrimaryButton
          title={saving ? 'Saving…' : label}
          onPress={onSave}
          disabled={!dirty || saving}
          loading={saving}
          style={styles.stickySaveBtn}
        />
      </View>
    </View>
  );
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      visible={Boolean(visible)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!busy) onCancel?.();
      }}
    >
      <Pressable
        style={styles.modalBackdrop}
        onPress={() => {
          if (!busy) onCancel?.();
        }}
      >
        <Pressable style={styles.confirmCard} onPress={() => {}}>
          <Text style={styles.confirmTitle}>{title}</Text>
          <Text style={styles.confirmMessage}>{message}</Text>
          <View style={styles.confirmActions}>
            <SecondaryButton
              title={cancelLabel}
              onPress={onCancel}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <Pressable
              onPress={onConfirm}
              disabled={busy}
              style={[
                styles.confirmActionBtn,
                destructive && styles.confirmActionDanger,
                busy && styles.btnDisabled,
              ]}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmActionText}>{confirmLabel}</Text>
              )}
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: SETTINGS_COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.line,
    padding: 16,
    gap: 12,
  },
  cardSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: SETTINGS_COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: 4,
    marginLeft: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: SETTINGS_COLORS.orange,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SETTINGS_COLORS.card,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryBtnDanger: {
    borderColor: '#F5C2C2',
    backgroundColor: '#FFF9F9',
  },
  secondaryBtnText: {
    color: SETTINGS_COLORS.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnPressed: {
    opacity: 0.86,
  },
  fieldWrap: {
    gap: 5,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: SETTINGS_COLORS.ink,
  },
  requiredMark: {
    color: SETTINGS_COLORS.orangeDeep,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFDFB',
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  inputShellMultiline: {
    alignItems: 'flex-start',
    paddingVertical: 10,
    minHeight: 92,
  },
  inputShellDisabled: {
    backgroundColor: '#F7F2EC',
  },
  inputShellError: {
    borderColor: SETTINGS_COLORS.danger,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: SETTINGS_COLORS.ink,
    paddingVertical: 8,
  },
  inputMultiline: {
    minHeight: 74,
    paddingVertical: 2,
  },
  inputDisabledText: {
    color: SETTINGS_COLORS.muted,
  },
  inputAdornment: {
    marginLeft: 8,
  },
  fieldError: {
    fontSize: 12,
    color: SETTINGS_COLORS.danger,
    fontWeight: '500',
  },
  fieldHint: {
    fontSize: 12,
    color: SETTINGS_COLORS.muted,
    lineHeight: 16,
  },
  selectTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFDFB',
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.lineStrong,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 8,
  },
  selectTriggerText: {
    flex: 1,
    fontSize: 14,
    color: SETTINGS_COLORS.ink,
    fontWeight: '500',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: SETTINGS_COLORS.line,
  },
  switchMeta: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: SETTINGS_COLORS.ink,
  },
  switchDesc: {
    fontSize: 12,
    color: SETTINGS_COLORS.muted,
    lineHeight: 17,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: SETTINGS_COLORS.lineStrong,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: SETTINGS_COLORS.orangeDeep,
    borderColor: SETTINGS_COLORS.orangeDeep,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rolePill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  stickyBar: {
    backgroundColor: SETTINGS_COLORS.card,
    borderTopWidth: 1,
    borderTopColor: SETTINGS_COLORS.line,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  stickyInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  discardTextBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  discardText: {
    fontSize: 13,
    fontWeight: '600',
    color: SETTINGS_COLORS.muted,
  },
  savedStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savedStatusText: {
    fontSize: 12,
    fontWeight: '600',
    color: SETTINGS_COLORS.success,
  },
  stickySaveBtn: {
    minWidth: 160,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(28, 21, 16, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    gap: 12,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  modalOptionList: {
    gap: 8,
  },
  modalOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.line,
    backgroundColor: '#FFFDFB',
  },
  modalOptionRowActive: {
    borderColor: SETTINGS_COLORS.orangeDeep,
    backgroundColor: SETTINGS_COLORS.orangeTint,
  },
  modalOptionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: SETTINGS_COLORS.ink,
  },
  modalOptionLabelActive: {
    color: SETTINGS_COLORS.peachDeep,
  },
  modalOptionHint: {
    fontSize: 12,
    color: SETTINGS_COLORS.muted,
    marginTop: 2,
  },
  confirmCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 12,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: SETTINGS_COLORS.ink,
  },
  confirmMessage: {
    fontSize: 14,
    color: SETTINGS_COLORS.muted,
    lineHeight: 20,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  confirmActionBtn: {
    flex: 1,
    backgroundColor: SETTINGS_COLORS.orangeDeep,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionDanger: {
    backgroundColor: SETTINGS_COLORS.danger,
  },
  confirmActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

