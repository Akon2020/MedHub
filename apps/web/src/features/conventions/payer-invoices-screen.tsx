'use client';

import { FilePlus2, Loader2, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '@/client/api';
import { useOnline } from '@/client/browser-state';
import { useRuntime } from '@/client/runtime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { useStepUp } from '@/features/auth/step-up';
import { useMoney } from '@/features/billing/invoice-card';
import { PageHeader } from '@/features/shell/page-header';
import { PayerInvoiceDetail } from './payer-invoice-detail';
import type { PayerInvoicesView } from './payer-invoice-types';

/**
 * Invoices of the payers (docs/modules/conv.md, P4 steps 7 to 9), online:
 * position of each contract, monthly generation, then one invoice at a time.
 */
export function PayerInvoicesScreen() {
  const t = useTranslations('conventions.payerInvoices');
  const ts = useTranslations('conventions.contracts.status');
  const tErr = useTranslations('errors');
  const format = useFormatter();
  const money = useMoney();
  const online = useOnline();
  const { identity } = useRuntime();
  const { guard, dialog } = useStepUp();
  const [view, setView] = useState<PayerInvoicesView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState({ contractId: '', period: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const describe = useCallback(
    (err: unknown) => {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      return tErr.has(code) ? tErr(code) : tErr('UNKNOWN');
    },
    [tErr],
  );
  const refresh = useCallback(async () => {
    try {
      const out = await apiFetch<PayerInvoicesView>('/api/v1/payer-invoices');
      setView(out);
      setForm((f) => ({
        contractId: f.contractId || (out.contracts[0]?.id ?? ''),
        period: f.period || out.today.slice(0, 7),
      }));
    } catch (err) {
      setError(describe(err));
    }
  }, [describe]);

  useEffect(() => {
    if (!online) return;
    // Loading on mount and on reconnection is the purpose of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [online, refresh]);

  async function generate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const out = await guard(() =>
        apiFetch<{ id: string; number: string; waiting: number }>('/api/v1/payer-invoices', {
          method: 'POST',
          body: JSON.stringify(form),
        }),
      );
      setNotice(
        out.waiting > 0
          ? t('generatedWaiting', { number: out.number, count: out.waiting })
          : t('generated', { number: out.number }),
      );
      setSelected(out.id);
      await refresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  const month = (period: string) =>
    format.dateTime(new Date(`${period}-01T12:00:00Z`), {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const contractName = (id: string) => view?.contracts.find((c) => c.id === id)?.name ?? '';

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          (identity?.permissions ?? []).includes('contract:read') && (
            <Button asChild variant="secondary" size="sm">
              <Link href="/app/parametres/conventions">{t('contractsLink')}</Link>
            </Button>
          )
        }
      />
      {!online && (
        <div className="flex gap-3 rounded-xl bg-warning-soft p-4 text-sm text-warning">
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{t('offline')}</p>
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-success-soft px-3.5 py-2.5 text-sm text-success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      {online && !view && !error && <Loader2 className="size-5 animate-spin" aria-hidden />}

      {view && view.contracts.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('noContract')}</p>
      )}

      {view && view.contracts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('positions')}</CardTitle>
            <CardDescription>{t('positionsHint')}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3">{t('contract')}</th>
                  {(['outstanding', 'overdue', 'disputed', 'guarantee', 'delay'] as const).map(
                    (k) => (
                      <th key={k} className="py-1 pl-3 text-right">
                        {t(k)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {view.contracts.map((c) => (
                  <tr key={c.id} className="border-t border-border">
                    <td className="py-2 pr-3">
                      <span className="font-medium">{c.name}</span>{' '}
                      {c.status !== 'active' && <Badge variant="muted">{ts(c.status)}</Badge>}
                      <span className="block text-xs text-muted-foreground">{c.payerName}</span>
                    </td>
                    <td className="py-2 pl-3 text-right font-mono">
                      {money(c.outstanding, c.currency)}
                    </td>
                    <td
                      className={`py-2 pl-3 text-right font-mono ${c.overdue > 0 ? 'text-danger' : ''}`}
                    >
                      {money(c.overdue, c.currency)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono">
                      {money(c.disputed, c.currency)}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono">
                      {money(c.guarantee, c.currency)}
                    </td>
                    <td className="py-2 pl-3 text-right">
                      {c.averageDays === null ? t('noDelay') : t('days', { count: c.averageDays })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {view?.permissions.generate && view.contracts.length > 0 && (
        <form onSubmit={generate} className="card-surface flex flex-wrap items-end gap-3 p-4">
          <div className="grid min-w-48 flex-1 gap-1">
            <Label htmlFor="payer-contract">{t('contract')}</Label>
            <NativeSelect
              id="payer-contract"
              value={form.contractId}
              onChange={(e) => setForm({ ...form, contractId: e.target.value })}
            >
              {view.contracts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="payer-period">{t('period')}</Label>
            <Input
              id="payer-period"
              type="month"
              max={view.today.slice(0, 7)}
              value={form.period}
              onChange={(e) => setForm({ ...form, period: e.target.value })}
            />
          </div>
          <Button type="submit" disabled={busy || !online || !/^\d{4}-\d{2}$/.test(form.period)}>
            {busy ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
            {t('generate')}
          </Button>
        </form>
      )}

      {view && view.contracts.length > 0 && view.invoices.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      )}
      <ul className="grid grid-cols-1 gap-2">
        {(view?.invoices ?? []).map((i) => (
          <li key={i.id} className="grid grid-cols-1 gap-2">
            <button
              type="button"
              aria-expanded={selected === i.id}
              onClick={() => setSelected(selected === i.id ? null : i.id)}
              className="card-surface flex w-full flex-wrap items-center gap-3 p-4 text-left text-sm hover:ring-primary"
            >
              <span className="min-w-40 flex-1">
                <span className="block font-medium">
                  {contractName(i.contractId)} · {month(i.period)}
                </span>
                <span className="font-mono text-xs text-muted-foreground">{i.number}</span>
              </span>
              {i.kind === 'rebill' && <Badge variant="outline">{t('rebill')}</Badge>}
              {i.overdue && <Badge variant="danger">{t('overdueBadge')}</Badge>}
              <Badge variant={i.status === 'issued' ? 'warning' : 'muted'}>
                {t(`status.${i.status}`)}
              </Badge>
              {i.status === 'sent' && (
                <Badge variant={i.state === 'paid' ? 'success' : 'info'}>
                  {t(`state.${i.state}`)}
                </Badge>
              )}
              <span className="font-mono">{money(i.total, i.currency)}</span>
            </button>
            {selected === i.id && view && (
              <PayerInvoiceDetail
                id={i.id}
                today={view.today}
                permissions={view.permissions}
                guard={guard}
                onChanged={(created) => {
                  if (created) setSelected(created);
                  setError(null);
                  setNotice(null);
                  void refresh();
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {dialog}
    </div>
  );
}
