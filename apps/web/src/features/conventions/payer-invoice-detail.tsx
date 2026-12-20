'use client';

import { parseAmount, PAYER_LINE_KINDS } from '@medhub/domain';
import { DEFAULT_CURRENCIES } from '@medhub/shared';
import { Ban, Download, FileText, Loader2, Plus, Send, Undo2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '@/client/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { useMoney } from '@/features/billing/invoice-card';
import { usePayerInvoiceExport } from './payer-invoice-export';
import type { InvoiceDetail, InvoiceLine, InvoicePermissions } from './payer-invoice-types';

const METHODS = ['transfer', 'cash', 'cheque', 'mobile_money'] as const;

/**
 * One payer invoice: its lines, then what happens to it (sent, rejected
 * lines corrected and billed again, payments). Its content never changes.
 */
export function PayerInvoiceDetail({
  id,
  today,
  permissions,
  guard,
  onChanged,
}: {
  id: string;
  today: string;
  permissions: InvoicePermissions;
  guard: <T>(call: () => Promise<T>) => Promise<T>;
  /** Called after a change, with the invoice created by a rebilling. */
  onChanged: (created?: string) => void;
}) {
  const t = useTranslations('conventions.payerInvoices');
  const tm = useTranslations('conventions.guarantees.methods');
  const tErr = useTranslations('errors');
  const format = useFormatter();
  const money = useMoney();
  const { downloadCsv, downloadPdf } = usePayerInvoiceExport();
  const [view, setView] = useState<InvoiceDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentOn, setSentOn] = useState(today);
  const [voidReason, setVoidReason] = useState('');
  const [rejecting, setRejecting] = useState<{
    lineId: string;
    amount: string;
    reason: string;
  } | null>(null);
  const [corrections, setCorrections] = useState<Record<string, { amount: string; note: string }>>(
    {},
  );
  const [payment, setPayment] = useState({
    amount: '',
    method: 'transfer' as (typeof METHODS)[number],
    reference: '',
    receivedOn: today,
  });
  const [reversing, setReversing] = useState<{ id: string; reason: string } | null>(null);

  const describe = useCallback(
    (err: unknown) => {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      return tErr.has(code) ? tErr(code) : tErr('UNKNOWN');
    },
    [tErr],
  );
  const refresh = useCallback(async () => {
    try {
      setView(await apiFetch<InvoiceDetail>(`/api/v1/payer-invoices?id=${id}`));
    } catch (err) {
      setError(describe(err));
    }
  }, [id, describe]);
  useEffect(() => {
    // Loading when the invoice opens is the purpose of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  async function send(path: string, body: unknown): Promise<{ id?: string } | null> {
    setBusy(true);
    setError(null);
    try {
      const out = await guard(() =>
        apiFetch<{ id?: string }>(path, { method: 'POST', body: JSON.stringify(body) }),
      );
      await refresh();
      return out;
    } catch (err) {
      setError(describe(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (!view) {
    return error ? (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    ) : (
      <Loader2 className="size-5 animate-spin" aria-hidden />
    );
  }

  const { invoice, balance } = view;
  const digits = DEFAULT_CURRENCIES[invoice.currency]?.minorUnit ?? 2;
  const fmt = (n: number) => money(n, invoice.currency);
  const typed = (n: number) => (n / 10 ** digits).toFixed(digits);
  const day = (d: string | null) =>
    d ? format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' }) : '';
  const sent = invoice.status === 'sent';
  const lineOf = (lineId: string) => view.lines.find((l) => l.id === lineId);
  const openRejections = view.rejections.filter((r) => r.status === 'open');
  const correctionOf = (r: { id: string; amount: number }) =>
    corrections[r.id] ?? { amount: typed(r.amount), note: '' };
  const toRebill = openRejections.flatMap((r) => {
    const c = correctionOf(r);
    const amount = parseAmount(c.amount, digits);
    return c.note.trim().length >= 3 && amount !== null && amount > 0
      ? [{ rejectionId: r.id, amount, note: c.note.trim() }]
      : [];
  });

  function submitPayment(event: FormEvent) {
    event.preventDefault();
    const amount = parseAmount(payment.amount, digits);
    if (!amount) return;
    void send('/api/v1/payer-payments', {
      payerInvoiceId: invoice.id,
      amount,
      method: payment.method,
      reference: payment.reference.trim() || null,
      receivedOn: payment.receivedOn,
    }).then((out) => {
      if (!out) return;
      setPayment({ ...payment, amount: '', reference: '' });
      onChanged();
    });
  }

  function submitRejection(event: FormEvent) {
    event.preventDefault();
    const amount = rejecting && parseAmount(rejecting.amount, digits);
    if (!rejecting || !amount) return;
    void send('/api/v1/payer-claim-rejections', {
      lineId: rejecting.lineId,
      amount,
      reason: rejecting.reason.trim(),
    }).then((out) => {
      if (!out) return;
      setRejecting(null);
      onChanged();
    });
  }

  const renderLine = (l: InvoiceLine) => (
    <li key={l.id} className="grid gap-2 border-t border-border py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-48 flex-1">
          <span className="block">
            {l.memberName ?? t('unknownMember')}{' '}
            <span className="font-mono text-xs text-muted-foreground">{l.memberNumber}</span>
          </span>
          <span className="block text-xs text-muted-foreground">
            {[
              l.label + (l.quantity > 1 ? ` × ${l.quantity}` : ''),
              day(l.performedOn),
              l.reference,
              l.voucherNumber && t('voucher', { number: l.voucherNumber }),
              l.note,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        {(l.kind === 'act' || l.kind === 'day_laborer') && !l.voucherNumber && (
          <Badge variant="warning">{t('noVoucher')}</Badge>
        )}
        {l.rejected > 0 && (
          <Badge variant="danger">{t('rejectedAmount', { amount: fmt(l.rejected) })}</Badge>
        )}
        <span className="font-mono">{fmt(l.amount)}</span>
        {sent &&
          permissions.reject &&
          l.amount > l.rejected &&
          balance.remaining > 0 &&
          rejecting?.lineId !== l.id && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setRejecting({
                  lineId: l.id,
                  amount: typed(Math.min(l.amount - l.rejected, balance.remaining)),
                  reason: '',
                })
              }
            >
              {t('reject')}
            </Button>
          )}
      </div>
      {rejecting?.lineId === l.id && (
        <form onSubmit={submitRejection} className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t('rejectAmount', { currency: invoice.currency })}
            inputMode="decimal"
            className="w-28"
            value={rejecting.amount}
            onChange={(e) => setRejecting({ ...rejecting, amount: e.target.value })}
          />
          <Input
            aria-label={t('rejectReason')}
            placeholder={t('rejectReason')}
            className="min-w-48 flex-1"
            value={rejecting.reason}
            onChange={(e) => setRejecting({ ...rejecting, reason: e.target.value })}
          />
          <Button size="sm" type="submit" disabled={busy || rejecting.reason.trim().length < 3}>
            {t('saveRejection')}
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setRejecting(null)}>
            {t('cancel')}
          </Button>
        </form>
      )}
    </li>
  );

  return (
    <div className="card-surface grid grid-cols-1 gap-5 p-4 text-sm">
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1">
          {(['total', 'rejected', 'paid', 'remaining'] as const).map((k) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{t(`balance.${k}`)}</dt>
              <dd className="text-right font-mono">{fmt(balance[k])}</dd>
            </div>
          ))}
        </dl>
        <div className="grid justify-items-end gap-2">
          {invoice.sentOn && (
            <p className="text-xs text-muted-foreground">
              {t('sentInfo', { sent: day(invoice.sentOn), due: day(invoice.dueOn) })}
            </p>
          )}
          {invoice.voidReason && (
            <p className="text-xs text-danger">{t('voidInfo', { reason: invoice.voidReason })}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void downloadPdf(view)}>
              <FileText />
              {t('pdf')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => downloadCsv(view)}>
              <Download />
              {t('csv')}
            </Button>
          </div>
        </div>
      </div>

      {invoice.status === 'issued' && (
        <div className="grid gap-3 rounded-xl bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">{t('issuedHint')}</p>
          {permissions.send && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor={`sent-${id}`}>{t('sentOn')}</Label>
                <Input
                  id={`sent-${id}`}
                  type="date"
                  max={today}
                  value={sentOn}
                  onChange={(e) => setSentOn(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                disabled={busy || !sentOn}
                onClick={() =>
                  void send('/api/v1/payer-invoices/send', { id, sentOn }).then(
                    (out) => out && onChanged(),
                  )
                }
              >
                <Send />
                {t('markSent')}
              </Button>
            </div>
          )}
          {permissions.generate && (
            <div className="flex flex-wrap items-end gap-2">
              <Input
                aria-label={t('voidReason')}
                placeholder={t('voidReason')}
                className="min-w-48 flex-1"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={busy || voidReason.trim().length < 3}
                onClick={() =>
                  void send('/api/v1/payer-invoices/void', {
                    id,
                    reason: voidReason.trim(),
                  }).then((out) => out && onChanged())
                }
              >
                <Ban />
                {t('void')}
              </Button>
            </div>
          )}
        </div>
      )}

      {PAYER_LINE_KINDS.map((kind) => {
        const lines = view.lines.filter((l) => l.kind === kind);
        if (lines.length === 0) return null;
        return (
          <details key={kind} open={lines.length <= 20}>
            <summary className="flex cursor-pointer flex-wrap justify-between gap-2 py-1 font-medium">
              <span>
                {t(`kinds.${kind}`)} ({lines.length})
              </span>
              <span className="font-mono">{fmt(lines.reduce((s, l) => s + l.amount, 0))}</span>
            </summary>
            <ul>{lines.map(renderLine)}</ul>
          </details>
        );
      })}

      {view.rejections.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-medium">{t('disputes')}</h3>
          <ul className="grid gap-3">
            {view.rejections.map((r) => {
              const c = correctionOf(r);
              const amount = parseAmount(c.amount, digits);
              const edit = (patch: Partial<typeof c>) =>
                setCorrections({ ...corrections, [r.id]: { ...c, ...patch } });
              return (
                <li key={r.id} className="grid gap-2 border-t border-border pt-2">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{fmt(r.amount)}</span>
                    <span className="min-w-40 flex-1">
                      {[lineOf(r.lineId)?.memberName, lineOf(r.lineId)?.label, r.reason]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <Badge variant={r.status === 'open' ? 'warning' : 'muted'}>
                      {r.rebilledOn
                        ? t('rebilledOn', { number: r.rebilledOn })
                        : t(`rejectionStatus.${r.status}`)}
                    </Badge>
                  </p>
                  {r.resolutionNote && (
                    <p className="text-xs text-muted-foreground">{r.resolutionNote}</p>
                  )}
                  {r.status === 'open' && permissions.reject && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        aria-label={t('correctedAmount', { currency: invoice.currency })}
                        inputMode="decimal"
                        className="w-28"
                        aria-invalid={amount === null || amount > r.amount}
                        value={c.amount}
                        onChange={(e) => edit({ amount: e.target.value })}
                      />
                      <Input
                        aria-label={t('correction')}
                        placeholder={t('correction')}
                        className="min-w-48 flex-1"
                        value={c.note}
                        onChange={(e) => edit({ note: e.target.value })}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || c.note.trim().length < 3}
                        onClick={() =>
                          void send('/api/v1/payer-claim-rejections/write-off', {
                            rejectionId: r.id,
                            note: c.note.trim(),
                          }).then((out) => out && onChanged())
                        }
                      >
                        {t('writeOff')}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {openRejections.length > 0 && permissions.reject && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={busy || toRebill.length === 0}
                onClick={() =>
                  void send('/api/v1/payer-invoices/rebill', {
                    payerInvoiceId: id,
                    items: toRebill,
                  }).then((out) => out && onChanged(out.id))
                }
              >
                {t('rebillAction', { count: toRebill.length })}
              </Button>
              <span className="text-xs text-muted-foreground">{t('rebillHint')}</span>
            </div>
          )}
        </section>
      )}

      {(view.payments.length > 0 || (sent && permissions.pay && balance.remaining > 0)) && (
        <section className="grid gap-2">
          <h3 className="font-medium">{t('payments')}</h3>
          <ul className="grid gap-2">
            {view.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{fmt(p.amount)}</span>
                <span className="min-w-40 flex-1 text-xs text-muted-foreground">
                  {[day(p.receivedOn), tm(p.method), p.reference, p.reason]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {p.reversible &&
                  permissions.pay &&
                  (reversing?.id === p.id ? (
                    <>
                      <Input
                        aria-label={t('reverseReason')}
                        placeholder={t('reverseReason')}
                        className="min-w-40 flex-1"
                        value={reversing.reason}
                        onChange={(e) => setReversing({ id: p.id, reason: e.target.value })}
                      />
                      <Button
                        size="sm"
                        disabled={busy || reversing.reason.trim().length < 3}
                        onClick={() =>
                          void send('/api/v1/payer-payments/reverse', {
                            paymentId: p.id,
                            reason: reversing.reason.trim(),
                          }).then((out) => {
                            if (!out) return;
                            setReversing(null);
                            onChanged();
                          })
                        }
                      >
                        {t('confirmReverse')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setReversing(null)}>
                        {t('cancel')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setReversing({ id: p.id, reason: '' })}
                    >
                      <Undo2 />
                      {t('reverse')}
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
          {sent && permissions.pay && balance.remaining > 0 && (
            <form onSubmit={submitPayment} className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor={`pay-amount-${id}`}>
                  {t('paymentAmount', { currency: invoice.currency })}
                </Label>
                <Input
                  id={`pay-amount-${id}`}
                  inputMode="decimal"
                  className="w-32"
                  value={payment.amount}
                  onChange={(e) => setPayment({ ...payment, amount: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`pay-method-${id}`}>{t('paymentMethod')}</Label>
                <NativeSelect
                  id={`pay-method-${id}`}
                  value={payment.method}
                  onChange={(e) =>
                    setPayment({
                      ...payment,
                      method: METHODS.find((m) => m === e.target.value) ?? 'transfer',
                    })
                  }
                >
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {tm(m)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`pay-ref-${id}`}>{t('paymentReference')}</Label>
                <Input
                  id={`pay-ref-${id}`}
                  className="w-36"
                  value={payment.reference}
                  onChange={(e) => setPayment({ ...payment, reference: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor={`pay-date-${id}`}>{t('receivedOn')}</Label>
                <Input
                  id={`pay-date-${id}`}
                  type="date"
                  max={today}
                  value={payment.receivedOn}
                  onChange={(e) => setPayment({ ...payment, receivedOn: e.target.value })}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={busy || !parseAmount(payment.amount, digits) || !payment.receivedOn}
              >
                <Plus />
                {t('recordPayment')}
              </Button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
