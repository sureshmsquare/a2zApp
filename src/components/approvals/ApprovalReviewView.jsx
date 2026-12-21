import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Amount, Bar, c, Center, Head, Notice, s, T } from './ApprovalsUi';
import {
  allowed,
  checkRequest,
  computePaiseFromPercent,
  computePercentFromPaise,
  labels,
  money,
  noteError,
  paiseToInputText,
  parseRupeesToPaise,
  submitDecision,
  validateDiscountApproval,
} from '../../utils/approvalsModel';

function Info({ label, value }) {
  return (
    <View style={{ gap: 2 }}>
      <T color={c.muted} size={12.5}>
        {label}
      </T>
      <T weight={600} size={14.5}>
        {value ?? '—'}
      </T>
    </View>
  );
}

function MetricTile({ label, value, toneColor = c.ink, sub }) {
  return (
    <View
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        backgroundColor: '#FAF9F7',
        borderRadius: 13,
        borderWidth: 1,
        borderColor: '#ECE9E4',
        padding: 11,
        gap: 3,
      }}
    >
      <T size={11.5} color={c.muted} weight={600}>
        {label}
      </T>
      <T
        size={15}
        weight={800}
        color={toneColor}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </T>
      {!!sub && (
        <T size={11} color={toneColor === c.red ? c.red : c.muted} weight={600}>
          {sub}
        </T>
      )}
    </View>
  );
}

function CreditHealthCard({ row }) {
  const ctx = row?.invoiceContext;
  if (!ctx) return null;

  const pct = ctx.exposurePercent || 0;
  const barWidthPct = Math.min(100, Math.max(0, pct));
  const overLimit = ctx.overLimitPaise > 0;
  const hasOverdue = ctx.overduePaise > 0;

  return (
    <View style={[s.card, { padding: 16, gap: 12 }]}>
      <T size={16.5} weight={700}>
        Customer credit exposure
      </T>
      <View style={s.rule} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <MetricTile
          label="Credit Limit"
          value={money(ctx.creditLimitPaise)}
          sub={row.customerCreditDays > 0 ? `${row.customerCreditDays} days terms` : ''}
        />
        <MetricTile
          label="Current Outstanding"
          value={money(ctx.currentOutstandingPaise)}
        />
        <MetricTile
          label="Overdue Balance"
          value={money(ctx.overduePaise)}
          toneColor={hasOverdue ? c.red : c.ink}
          sub={
            hasOverdue && ctx.oldestOverdueDays > 0
              ? `Oldest ${ctx.oldestOverdueDays} days`
              : hasOverdue
                ? 'Past due'
                : 'No overdue'
          }
        />
        <MetricTile
          label="Proposed Bill"
          value={money(ctx.proposedSalePaise)}
          toneColor={c.main}
        />
      </View>

      <View
        style={{
          backgroundColor: overLimit ? '#FFF4F4' : '#FAF8F5',
          borderRadius: 13,
          borderWidth: 1,
          borderColor: overLimit ? '#F5C9CB' : '#EAE6DF',
          padding: 12,
          gap: 7,
        }}
      >
        <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
          <T size={12.5} weight={600} color={c.muted}>
            Projected exposure
          </T>
          <T
            size={14}
            weight={800}
            color={overLimit ? c.red : c.ink}
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {money(ctx.projectedExposurePaise)} ({pct}%)
          </T>
        </View>
        <View
          style={{
            height: 8,
            borderRadius: 999,
            backgroundColor: '#E5E7EB',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              height: '100%',
              width: `${barWidthPct}%`,
              backgroundColor: overLimit ? c.red : pct >= 85 ? c.orange : c.teal,
              borderRadius: 999,
            }}
          />
        </View>
        {overLimit && (
          <View style={[s.row, { gap: 5 }]}>
            <Ionicons name="warning-outline" size={14} color={c.red} />
            <T size={12} weight={700} color={c.red}>
              Exceeds credit limit by {money(ctx.overLimitPaise)}
            </T>
          </View>
        )}
      </View>
    </View>
  );
}

function Facts({ row }) {
  return (
    <View style={[s.card, { padding: 16, gap: 12 }]}>
      <T size={16.5} weight={700}>
        Request details
      </T>
      <View style={s.rule} />
      <Info label="Requested by" value={row.staff} />
      <Info label="Requested at" value={row.when} />
      {!!row.reason && <Info label="Reason for request" value={row.reason} />}
      {row.facts?.map(({ label, value }, i) => (
        <Info key={`${label}-${i}`} label={label} value={value} />
      ))}
    </View>
  );
}

function BillItemsSnapshot({ row }) {
  const lines = Array.isArray(row?.lines) ? row.lines : [];
  if (lines.length === 0) return null;

  return (
    <View style={[s.card, { padding: 16, gap: 12 }]}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <T size={16.5} weight={700}>
          Bill items ({lines.length})
        </T>
        <T size={13} weight={700} color={c.ink} style={{ fontVariant: ['tabular-nums'] }}>
          Total {money(row.billPaise)}
        </T>
      </View>
      <View style={s.rule} />

      <View style={{ gap: 10 }}>
        {lines.map((line, index) => (
          <View
            key={line.key || index}
            style={{
              paddingBottom: index < lines.length - 1 ? 10 : 0,
              borderBottomWidth: index < lines.length - 1 ? 1 : 0,
              borderBottomColor: '#F0EDE8',
              gap: 3,
            }}
          >
            <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }]}>
              <View style={s.flex}>
                <T weight={700} size={14}>
                  {line.itemName}
                </T>
                {!!(line.productCode || line.specText) && (
                  <T size={12} color={c.muted}>
                    {[line.productCode, line.specText].filter(Boolean).join(' · ')}
                  </T>
                )}
              </View>
              <T weight={800} size={14} style={{ fontVariant: ['tabular-nums'] }}>
                {money(line.amountPaise)}
              </T>
            </View>
            <View style={[s.row, { justifyContent: 'space-between', gap: 8 }]}>
              <T size={12} color={c.muted}>
                {line.quantity} {line.unitLabel} × {money(line.ratePaise)}
              </T>
              <T size={12} color={c.muted}>
                GST {line.taxRatePercent}%
              </T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export function ApprovalReviewView({
  ctx,
  storeName,
  service,
  close,
  decision,
  denied,
  onLockChange,
  onStickyBarChange,
  onScrollToY,
  onScrollToEnd,
}) {
  const [row, setRow] = useState(null);
  const [loadNonce, setLoadNonce] = useState(0);
  const [error, setError] = useState('');
  const [action, setAction] = useState(null);
  const [note, setNote] = useState('');
  const [amountText, setAmountText] = useState('');
  const [percentText, setPercentText] = useState('');
  const [discountEditMode, setDiscountEditMode] = useState('amount');
  const [saving, setSaving] = useState(false);

  const mountedRef = useRef(true);
  const submitLockRef = useRef(false);
  const policy = row?.actions?.[action];

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const abort = new AbortController();

    Promise.resolve()
      .then(() => service.detail({ ...ctx, signal: abort.signal }))
      .then((data) => {
        if (!active) return;
        const checked = checkRequest(data, ctx);
        setRow(checked);
        if (checked.type === 'discount') {
          setAmountText(paiseToInputText(checked.requestedAmountPaise));
          setPercentText(
            checked.requestedPercent > 0 ? String(checked.requestedPercent) : ''
          );
          setDiscountEditMode('amount');
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err?.status === 403 || err?.status === 401) {
          denied();
          return;
        }
        setError(
          err?.status === 404
            ? 'This request is no longer available.'
            : err?.userMessage || 'Could not load this request. Please try again.'
        );
      });

    return () => {
      active = false;
      abort.abort();
    };
  }, [ctx, loadNonce, service, denied]);

  function stage(next) {
    if (submitLockRef.current) return;
    Keyboard.dismiss();
    setNote('');
    if (next === 'approve' && row?.type === 'discount') {
      setAmountText(paiseToInputText(row.requestedAmountPaise));
      setPercentText(row.requestedPercent > 0 ? String(row.requestedPercent) : '');
      setDiscountEditMode('amount');
    }
    setAction(next);
    setError('');
    onScrollToY?.(0);
  }

  function back() {
    if (submitLockRef.current) return true;
    if (action) {
      stage(null);
    } else {
      close();
    }
    return true;
  }

  const latestBackRef = useRef(back);
  useEffect(() => {
    latestBackRef.current = back;
  });

  useEffect(() => {
    const sub =
      Platform.OS === 'android'
        ? BackHandler.addEventListener('hardwareBackPress', () => latestBackRef.current())
        : null;
    return () => sub?.remove();
  }, []);

  function reload() {
    if (submitLockRef.current) return;
    stage(null);
    setRow(null);
    setLoadNonce((n) => n + 1);
  }

  function handleAmountInputChange(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setAmountText(cleaned);
    setDiscountEditMode('amount');
    setError('');

    const parsedPaise = parseRupeesToPaise(cleaned);
    if (parsedPaise !== null && row?.eligibleValuePaise > 0) {
      const pct = computePercentFromPaise(parsedPaise, row.eligibleValuePaise);
      setPercentText(pct > 0 ? String(pct) : '');
    } else {
      setPercentText('');
    }
  }

  function handlePercentInputChange(raw) {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setPercentText(cleaned);
    setDiscountEditMode('percent');
    setError('');

    const pct = Number(cleaned);
    if (Number.isFinite(pct) && pct > 0 && row?.eligibleValuePaise > 0) {
      const paise = computePaiseFromPercent(pct, row.eligibleValuePaise);
      setAmountText(paise > 0 ? paiseToInputText(paise) : '');
    } else {
      setAmountText('');
    }
  }

  async function submit() {
    if (submitLockRef.current || !allowed(row, action)) return;
    Keyboard.dismiss();

    let approvedAmountPaise;
    let approvedPercent;

    if (row.type === 'discount' && action === 'approve') {
      approvedAmountPaise = parseRupeesToPaise(amountText);
      approvedPercent = percentText.trim() !== '' ? Number(percentText) : undefined;
      if (
        discountEditMode === 'percent' &&
        Number.isFinite(approvedPercent) &&
        row.eligibleValuePaise > 0
      ) {
        approvedAmountPaise = computePaiseFromPercent(approvedPercent, row.eligibleValuePaise);
      }

      const discountIssue = validateDiscountApproval(row, {
        approvedAmountPaise,
        approvedPercent,
        note,
      });
      if (discountIssue) {
        setError(discountIssue);
        onScrollToEnd?.();
        return;
      }
    } else {
      const issue = noteError(row, action, note);
      if (issue) {
        setError(issue);
        onScrollToEnd?.();
        return;
      }
    }

    submitLockRef.current = true;
    onLockChange?.(true);
    setSaving(true);
    setError('');

    let outcome;
    try {
      outcome = await submitDecision({
        service,
        row,
        action,
        note,
        approvedAmountPaise,
        approvedPercent,
        discountEditMode,
        active: () => mountedRef.current,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (err?.status === 401 || err?.status === 403) {
        denied();
        return;
      }
      if (err?.status === 422 || err?.status === 400) {
        setError(err.userMessage || 'Check the information and try again.');
        onScrollToEnd?.();
        return;
      }
      setAction(null);
      setNote('');
      setRow(null);
      setError(
        err?.status === 409
          ? err.userMessage || 'This request changed. Refresh to see its latest status.'
          : err?.userMessage ||
              'The result could not be confirmed. Check the latest status before trying again.'
      );
      return;
    } finally {
      submitLockRef.current = false;
      onLockChange?.(false);
      if (mountedRef.current) {
        setSaving(false);
      }
    }

    if (!mountedRef.current || !outcome) return;
    if (outcome.changed) {
      setRow(outcome.changed);
      stage(null);
      setError('The request changed. Review its latest details before deciding.');
      return;
    }

    decision(outcome.result);
  }

  const canApprove = allowed(row, 'approve');
  const canReject = allowed(row, 'reject');
  const hasNote = ['optional', 'required'].includes(policy?.note);
  const title = action
    ? `${labels[action]} request?`
    : ctx.type === 'discount'
      ? 'Bill discount'
      : 'Credit override';

  const latestStageRef = useRef({ stage: null, submit: null });
  useEffect(() => {
    latestStageRef.current = { stage, submit };
  });

  useEffect(() => {
    if (!onStickyBarChange) return undefined;
    if (row && (canApprove || canReject)) {
      onStickyBarChange({
        mode: action ? 'confirm' : 'decide',
        action,
        canApprove,
        canReject,
        saving,
        onStage: (next) => latestStageRef.current.stage(next),
        onCancel: () => latestStageRef.current.stage(null),
        onSubmit: () => latestStageRef.current.submit(),
      });
    } else {
      onStickyBarChange(null);
    }
    return () => {
      onStickyBarChange(null);
    };
  }, [row, canApprove, canReject, action, saving, onStickyBarChange]);

  return (
    <View style={s.pad}>
      <Bar
        title={title}
        subtitle={storeName || undefined}
        back={back}
        disabled={saving}
        reload={!action && row ? reload : null}
      />

      {!row ? (
        <Center
          busy={!error}
          title={error || 'Loading request…'}
          action={error ? 'Check status' : null}
          onPress={reload}
        />
      ) : (
        <>
          {!!error && !action && <Notice text={error} error />}

          <View style={[s.card, { gap: 14, padding: 16 }]}>
            <Head row={row} />
            <Amount row={row} />
            {action ? (
              <>
                <View style={s.rule} />
                <Info label="Store" value={storeName || 'Current store'} />
              </>
            ) : null}
          </View>

          {!action ? (
            <>
              {row.type === 'credit' && <CreditHealthCard row={row} />}
              <Facts row={row} />
              <BillItemsSnapshot row={row} />

              {row.status !== 'pending' && row.decision && (
                <View style={[s.card, { padding: 16, gap: 12 }]}>
                  <T weight={700} size={16.5}>
                    Decision details
                  </T>
                  <View style={s.rule} />
                  {!!row.decision.staff && <Info label="Reviewed by" value={row.decision.staff} />}
                  {!!row.decision.when && <Info label="Reviewed at" value={row.decision.when} />}
                  {!!row.decision.note && <Info label="Review note" value={row.decision.note} />}
                </View>
              )}

              {row.status === 'pending' && !canApprove && !canReject && (
                <T color={c.muted}>
                  {row.readOnlyMessage || 'This request is available for viewing only.'}
                </T>
              )}
            </>
          ) : (
            <View style={[s.card, { padding: 16, gap: 12 }]}>
              <T size={16} weight={700}>
                {action === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
              </T>
              <T color={c.muted} size={13.5}>
                {policy?.confirmation ||
                  'This will mark the request as ' +
                    (action === 'approve' ? 'approved.' : 'rejected.')}
              </T>

              {row.type === 'discount' && action === 'approve' && (
                <View style={{ gap: 10 }}>
                  <View
                    style={[
                      s.row,
                      {
                        justifyContent: 'space-between',
                        backgroundColor: c.pale,
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 12,
                      },
                    ]}
                  >
                    <T size={13} weight={600} color={c.rust}>
                      Eligible bill value
                    </T>
                    <T
                      size={14}
                      weight={800}
                      color={c.rust}
                      style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {money(row.eligibleValuePaise)}
                    </T>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={[s.flex, { gap: 5 }]}>
                      <T size={13} weight={600}>
                        Approved amount (₹) *
                      </T>
                      <TextInput
                        style={s.field}
                        editable={!saving}
                        keyboardType="decimal-pad"
                        accessibilityLabel="Approved discount amount"
                        placeholder="0.00"
                        placeholderTextColor={c.muted}
                        value={amountText}
                        onChangeText={handleAmountInputChange}
                      />
                    </View>
                    <View style={{ width: 112, gap: 5 }}>
                      <T size={13} weight={600}>
                        Percent (%)
                      </T>
                      <TextInput
                        style={s.field}
                        editable={!saving}
                        keyboardType="decimal-pad"
                        accessibilityLabel="Approved discount percent"
                        placeholder="0.00"
                        placeholderTextColor={c.muted}
                        value={percentText}
                        onChangeText={handlePercentInputChange}
                      />
                    </View>
                  </View>

                  <T size={12} color={c.muted}>
                    Requested: {money(row.requestedAmountPaise)}
                    {row.requestedPercent > 0 ? ` (${row.requestedPercent}%)` : ''}
                  </T>
                </View>
              )}

              {hasNote && (
                <View style={{ gap: 6 }}>
                  <View style={[s.row, { justifyContent: 'space-between' }]}>
                    <T weight={600} size={13.5}>
                      {policy?.label || 'Review note'}
                      {policy?.note === 'required' ? ' *' : ' (optional)'}
                    </T>
                    <T size={11.5} color={c.muted}>
                      {note.trim().length}/{policy?.maxLength || 500}
                    </T>
                  </View>
                  <TextInput
                    style={[s.field, { minHeight: 96, textAlignVertical: 'top' }]}
                    editable={!saving}
                    accessibilityLabel="Review note"
                    placeholder={
                      action === 'reject'
                        ? 'Enter rejection reason (min 3 characters)'
                        : 'Add an optional approval note'
                    }
                    placeholderTextColor={c.muted}
                    maxLength={policy?.maxLength || 500}
                    value={note}
                    multiline
                    onChangeText={(v) => {
                      setNote(v);
                      setError('');
                    }}
                  />
                </View>
              )}

              {!!error && <Notice text={error} error />}
            </View>
          )}
        </>
      )}
    </View>
  );
}

export default ApprovalReviewView;
