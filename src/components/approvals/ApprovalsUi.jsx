import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  allStatuses,
  formatAmount,
  money,
  nameFor,
  RULE_TRIGGER_META,
} from '../../utils/approvalsModel';

const ASSET_DISCOUNT = require('../../../assets/approvals-discount.png');
const ASSET_CREDIT = require('../../../assets/approvals-credit.png');

export const c = {
  ink: '#171E2D',
  muted: '#606C7E',
  bg: '#FFF8EF',
  line: '#E9E6E1',
  orange: '#ed7922',
  main: '#CC5205',
  rust: '#AD4207',
  pale: '#FFF0DF',
  teal: '#087968',
  red: '#B72C39',
};

export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.line,
    shadowColor: '#633F2C',
    shadowOpacity: 0.04,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 7,
    elevation: 1,
  },
  field: {
    color: c.ink,
    fontSize: 15,
    minHeight: 46,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#DCDFE4',
    borderRadius: 14,
    backgroundColor: '#fff',
  },
  rule: { height: 1, backgroundColor: '#EEECE9' },
  pad: { gap: 12, paddingBottom: 16 },
  footer: {
    backgroundColor: 'white',
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 10,
    borderTopWidth: 1,
    borderColor: c.line,
    shadowColor: '#633F2C',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: -2 },
    shadowRadius: 6,
    elevation: 4,
  },
});

export function T({ children, style, size = 14, weight = 400, color = c.ink, ...other }) {
  return (
    <Text
      style={[
        {
          fontSize: size,
          lineHeight: Math.ceil(size * 1.32),
          fontWeight: String(weight),
          color,
          flexShrink: 1,
        },
        style,
      ]}
      {...other}
    >
      {children}
    </Text>
  );
}

export function Tap({ label, style, children, disabled = false, selected, onPress, ...rest }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={!!disabled}
      onPress={onPress}
      style={({ pressed }) => [
        style,
        pressed && !disabled && { opacity: 0.75 },
        disabled && { opacity: 0.48 },
      ]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}

export function IconButton({ label, iconName, click, disabled, busy }) {
  return (
    <Tap
      label={label}
      onPress={click}
      disabled={disabled || busy}
      style={[
        s.card,
        {
          width: 42,
          height: 42,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
        },
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={c.main} /> : <Ionicons name={iconName} size={20} color={c.ink} />}
    </Tap>
  );
}

export function Bar({ title, subtitle, back, reload, busy, disabled }) {
  return (
    <View style={[s.row, { gap: 11, paddingTop: 2, paddingBottom: 6 }]}>
      {back ? <IconButton label="Go back" iconName="arrow-back" click={back} disabled={disabled} /> : null}
      <View style={s.flex}>
        <T accessibilityRole="header" size={22} weight={800} style={{ letterSpacing: -0.5 }}>
          {title}
        </T>
        {!!subtitle && (
          <T size={12} weight={500} color={c.muted} numberOfLines={1}>
            {subtitle}
          </T>
        )}
      </View>
      {reload ? (
        <IconButton label="Refresh" iconName="refresh" click={reload} busy={busy} disabled={disabled} />
      ) : null}
    </View>
  );
}

export function Button({ text, onPress, variant = 'main', disabled, busy, iconName, style }) {
  const [bg, fg, border] =
    {
      main: [c.orange, 'white', c.orange],
      muted: ['#F4F5F7', c.ink, '#E2E4E9'],
      reject: ['#FFF5F3', c.red, '#F4CBC8'],
      danger: [c.red, '#fff', c.red],
      link: [c.pale, c.rust, c.pale],
    }[variant] || [c.orange, 'white', c.orange];

  return (
    <Tap
      label={text}
      onPress={onPress}
      disabled={busy || disabled}
      style={[
        s.row,
        {
          justifyContent: 'center',
          gap: 7,
          minHeight: 46,
          borderRadius: 14,
          paddingHorizontal: 12,
          paddingVertical: 9,
          backgroundColor: bg,
          borderColor: border,
          borderWidth: 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : iconName ? (
        <Ionicons name={iconName} color={fg} size={18} />
      ) : null}
      <T style={{ textAlign: 'center' }} weight={700} color={fg} size={14.5}>
        {text}
      </T>
    </Tap>
  );
}

export function Status({ value }) {
  const [bg, fg, iconName] =
    {
      pending: ['#FFF3D6', '#8C5300', 'time-outline'],
      approved: ['#E1F6ED', '#077358', 'checkmark-circle-outline'],
      rejected: ['#FFEAEC', '#AD3037', 'close-circle-outline'],
      expired: ['#F3F4F6', '#4B5563', 'hourglass-outline'],
      cancelled: ['#F3F4F6', '#6B7280', 'ban-outline'],
    }[value] || ['#F3F4F6', c.muted, 'alert-circle-outline'];

  return (
    <View
      style={[
        s.row,
        {
          gap: 4,
          backgroundColor: bg,
          borderRadius: 20,
          paddingHorizontal: 9,
          paddingVertical: 4,
          alignSelf: 'flex-start',
        },
      ]}
    >
      <Ionicons name={iconName} size={13} color={fg} />
      <T size={11.5} color={fg} weight={700}>
        {allStatuses[value] || 'Unknown'}
      </T>
    </View>
  );
}

export function RuleBadge({ ruleTriggered }) {
  const meta = RULE_TRIGGER_META[ruleTriggered];
  if (!meta) return null;
  return (
    <View
      style={{
        backgroundColor: meta.bg,
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <T size={11} weight={700} color={meta.fg}>
        {meta.label}
      </T>
    </View>
  );
}

export function Notice({ text, error = false }) {
  if (!text) return null;
  const iconName = error ? 'alert-circle-outline' : 'checkmark-circle-outline';
  const fg = error ? c.red : c.teal;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        s.row,
        {
          backgroundColor: error ? '#FFECE7' : '#E2F6ED',
          padding: 12,
          borderRadius: 13,
          gap: 8,
          borderWidth: 1,
          borderColor: error ? '#F7C9C0' : '#B9E8D2',
        },
      ]}
    >
      <Ionicons name={iconName} size={19} color={fg} />
      <T weight={600} color={fg} size={13.5}>
        {text}
      </T>
    </View>
  );
}

export function Center({ title, sub, locked, action, onPress, busy }) {
  const iconName = locked ? 'lock-closed-outline' : 'file-tray-outline';
  return (
    <View style={[s.card, { alignItems: 'center', padding: 22, gap: 10 }]}>
      <View
        style={{
          backgroundColor: c.pale,
          width: 56,
          height: 56,
          borderRadius: 20,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {busy ? (
          <ActivityIndicator color={c.main} />
        ) : (
          <Ionicons name={iconName} color={c.main} size={26} />
        )}
      </View>
      <T size={17} weight={700} style={{ textAlign: 'center' }}>
        {title}
      </T>
      {!!sub && (
        <T color={c.muted} style={{ textAlign: 'center' }} size={13.5}>
          {sub}
        </T>
      )}
      {!!action && <Button text={action} variant="link" onPress={onPress} />}
    </View>
  );
}

export function Head({ row }) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 355 || fontScale > 1.18;
  const subParts = [row.draft, row.billType].filter(Boolean);
  if (row.customerCode) subParts.push(row.customerCode);

  return (
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 8, alignItems: 'flex-start' }}>
      <View style={[!compact && s.flex, { gap: 3 }]}>
        <T weight={700} size={16.5} style={{ letterSpacing: -0.3 }}>
          {nameFor(row)}
        </T>
        <T color={c.muted} weight={500} size={12.5}>
          {subParts.join('  ·  ') || '—'}
        </T>
        {!!row.customerMobile && (
          <T color={c.muted} weight={500} size={12}>
            {row.customerMobile}
          </T>
        )}
      </View>
      <View style={{ gap: 5, alignItems: compact ? 'flex-start' : 'flex-end' }}>
        <Status value={row.status} />
        {row.type === 'credit' && !!row.ruleTriggered ? (
          <RuleBadge ruleTriggered={row.ruleTriggered} />
        ) : null}
      </View>
    </View>
  );
}

export function Amount({ row }) {
  const { width, fontScale } = useWindowDimensions();
  const credit = row.type === 'credit';
  const ink = credit ? '#08665D' : '#B94606';
  const formattedPrimary = money(row.requestedPaise);
  const showArt = width >= 340 && fontScale <= 1.15 && formattedPrimary.length <= 13;

  return (
    <View
      style={[
        s.row,
        {
          backgroundColor: credit ? '#E6F8F4' : '#FFF0E0',
          borderRadius: 15,
          paddingHorizontal: 14,
          paddingVertical: 12,
          gap: 6,
          overflow: 'hidden',
        },
      ]}
    >
      <View style={[s.flex, { gap: 3, alignItems: 'flex-start' }]}>
        <T weight={600} size={12.5} color={credit ? '#285D5B' : '#85451E'}>
          {formatAmount(row)}
        </T>
        <View style={[s.row, { gap: 7, flexWrap: 'wrap' }]}>
          <T
            weight={800}
            size={formattedPrimary.length > 12 ? 19 : 24}
            color={ink}
            style={{ letterSpacing: -0.7, fontVariant: ['tabular-nums'] }}
          >
            {formattedPrimary}
          </T>
          {!!row.rateText && (
            <View
              style={{
                borderRadius: 8,
                backgroundColor: 'rgba(255,255,255,.88)',
                paddingHorizontal: 7,
                paddingVertical: 3,
              }}
            >
              <T size={11.5} weight={700} color={ink}>
                {row.rateText}
              </T>
            </View>
          )}
        </View>
        <T color={c.muted} size={12.5}>
          {credit ? 'Proposed bill ' : 'Bill total '}
          <T size={12.5} weight={700}>
            {money(row.billPaise)}
          </T>
        </T>
        {!credit &&
          row.status === 'approved' &&
          Number.isSafeInteger(row.requestedAmountPaise) &&
          Number.isSafeInteger(row.approvedAmountPaise) &&
          row.requestedAmountPaise !== row.approvedAmountPaise && (
            <T color={c.muted} size={11.5}>
              Requested {money(row.requestedAmountPaise)}
            </T>
          )}
        {credit && (row.invoiceContext?.overLimitPaise > 0 || row.invoiceContext?.overduePaise > 0) && (
          <T color={c.red} weight={700} size={11.5}>
            {[
              row.invoiceContext?.overLimitPaise > 0
                ? `Over limit by ${money(row.invoiceContext.overLimitPaise)}`
                : null,
              row.invoiceContext?.overduePaise > 0
                ? `Overdue ${money(row.invoiceContext.overduePaise)}`
                : null,
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </T>
        )}
      </View>
      {showArt && (
        <Image
          accessible={false}
          resizeMode="contain"
          source={credit ? ASSET_CREDIT : ASSET_DISCOUNT}
          style={{ width: width < 380 ? 70 : 90, height: 74 }}
        />
      )}
    </View>
  );
}

export function RequestCard({ item, onOpen }) {
  return (
    <Tap
      label={'View ' + (item.draft || 'request') + ' for ' + nameFor(item)}
      style={[s.card, { padding: 15, gap: 13 }]}
      onPress={() => onOpen(item)}
    >
      <Head row={item} />
      <Amount row={item} />
      <View style={{ gap: 6 }}>
        <View style={[s.row, { gap: 8 }]}>
          <Ionicons name="person-outline" size={15} color={c.muted} />
          <T size={13} color={c.muted}>
            {item.staff || 'Staff unavailable'}
          </T>
        </View>
        <View style={[s.row, { gap: 8 }]}>
          <Ionicons name="calendar-outline" size={15} color={c.muted} />
          <T size={13} color={c.muted}>
            {item.when || 'Time unavailable'}
          </T>
        </View>
      </View>
      <View
        style={[
          s.row,
          {
            backgroundColor: item.status === 'pending' ? c.orange : c.pale,
            minHeight: 44,
            padding: 10,
            borderRadius: 13,
            justifyContent: 'center',
            gap: 8,
          },
        ]}
      >
        <T size={14.5} color={item.status === 'pending' ? 'white' : c.rust} weight={700}>
          {item.status === 'pending' ? 'Review request' : 'View details'}
        </T>
        <Ionicons
          name="arrow-forward"
          size={17}
          color={item.status === 'pending' ? 'white' : c.rust}
        />
      </View>
    </Tap>
  );
}

export function ApprovalsStickyBar({
  mode = 'decide', // 'decide' | 'confirm'
  action = null, // 'approve' | 'reject'
  canApprove = false,
  canReject = false,
  saving = false,
  onStage,
  onCancel,
  onSubmit,
}) {
  if (mode === 'confirm' && action) {
    return (
      <View style={[s.footer, s.row]}>
        <Button
          text="Cancel"
          variant="muted"
          disabled={saving}
          onPress={onCancel}
          style={{ flexShrink: 1, minWidth: 96 }}
        />
        <Button
          text={action === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
          onPress={onSubmit}
          variant={action === 'approve' ? 'main' : 'danger'}
          busy={saving}
          style={s.flex}
        />
      </View>
    );
  }

  return (
    <View style={[s.footer, s.row]}>
      {canReject ? (
        <Button
          text="Reject"
          iconName="close"
          variant="reject"
          onPress={() => onStage?.('reject')}
          style={s.flex}
        />
      ) : null}
      {canApprove ? (
        <Button
          text="Approve"
          iconName="checkmark"
          onPress={() => onStage?.('approve')}
          style={s.flex}
        />
      ) : null}
    </View>
  );
}

