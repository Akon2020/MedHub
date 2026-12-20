'use client';

import { simulatePlan, type PlanRules, type SimulatedAct } from '@medhub/conventions';
import { parseAmount, resolvePrice } from '@medhub/domain';
import { DEFAULT_CURRENCIES } from '@medhub/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { useRuntime } from '@/client/runtime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { useMoney } from '@/features/billing/invoice-card';
import { localDay } from '@/features/visits/visit-helpers';

type Act = SimulatedAct & { label: string };

/**
 * Tries a plan before it is activated (docs/modules/conv.md section 5): a
 * scenario of acts, who pays what, and the rule applied. The engine is the
 * one of the cash desk; nothing is recorded.
 */
export function PlanSimulator({ plan }: { plan: PlanRules }) {
  const t = useTranslations('conventions.simulator');
  const tc = useTranslations('billing.coverage');
  const money = useMoney();
  const { catalogs } = useRuntime();
  const finance = catalogs?.snapshot.finance;
  const services = (finance?.serviceItems ?? []).filter((s) => s.isActive);
  const digits = DEFAULT_CURRENCIES[plan.currency]?.minorUnit ?? 2;
  const [acts, setActs] = useState<Act[]>([]);
  const [serviceId, setServiceId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [voucher, setVoucher] = useState(true);
  const [emergency, setEmergency] = useState(false);
  const [dayLaborer, setDayLaborer] = useState(false);
  const [authorization, setAuthorization] = useState<'none' | 'approved' | 'rejected'>('none');

  const amount = parseAmount(price, digits);
  const result = simulatePlan(plan, acts, {
    day: localDay(new Date()),
    emergency,
    voucher: voucher ? 'valid' : 'missing',
    isDayLaborer: dayLaborer,
    priorAuthorization: { status: authorization },
    hospitalDaysUsed: 0,
  });

  function choose(id: string) {
    setServiceId(id);
    const found = resolvePrice(
      { serviceItemId: id, day: localDay(new Date()) },
      finance?.priceLists ?? [],
      finance?.prices ?? [],
    );
    setPrice(
      found?.unitPrice.currency === plan.currency
        ? (found.unitPrice.amount / 10 ** digits).toFixed(digits)
        : '',
    );
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const service = services.find((s) => s.id === serviceId);
    if (!service || amount === null) return;
    const count = Math.min(60, Math.max(1, Math.trunc(Number(quantity) || 1)));
    const act = {
      serviceCode: service.code,
      label: service.name,
      category: service.category,
      unitPrice: amount,
    };
    // One line per hospital day, as the cash desk bills them: the package may end midway.
    setActs([
      ...acts,
      ...(service.category === 'bed_day'
        ? Array.from({ length: count }, () => ({ ...act, quantity: 1 }))
        : [{ ...act, quantity: count }]),
    ]);
    setServiceId('');
    setQuantity('1');
    setPrice('');
  }

  const toggle = (label: string, value: boolean, change: (v: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        className="size-4 accent-[var(--primary)]"
        checked={value}
        onChange={(e) => change(e.target.checked)}
      />
      {label}
    </label>
  );

  return (
    <section aria-label={t('title')} className="grid gap-3 rounded-xl bg-muted/50 p-3 text-sm">
      <div>
        <p className="font-medium">{t('title')}</p>
        <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {toggle(t('voucher'), voucher, setVoucher)}
        {toggle(t('emergency'), emergency, setEmergency)}
        {toggle(t('dayLaborer'), dayLaborer, setDayLaborer)}
        <div className="flex items-center gap-2">
          <Label htmlFor="sim-authorization">{t('authorization')}</Label>
          <NativeSelect
            id="sim-authorization"
            value={authorization}
            onChange={(e) => setAuthorization(e.target.value as typeof authorization)}
          >
            {(['none', 'approved', 'rejected'] as const).map((a) => (
              <option key={a} value={a}>
                {t(`authorizations.${a}`)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-48 flex-1 gap-1">
          <Label htmlFor="sim-service">{t('act')}</Label>
          <NativeSelect id="sim-service" value={serviceId} onChange={(e) => choose(e.target.value)}>
            <option value="">{t('chooseAct')}</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="sim-quantity">{t('quantity')}</Label>
          <Input
            id="sim-quantity"
            type="number"
            min={1}
            max={60}
            className="w-20"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="sim-price">{t('price', { currency: plan.currency })}</Label>
          <Input
            id="sim-price"
            inputMode="decimal"
            className="w-28"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
        <Button type="submit" size="sm" disabled={!serviceId || amount === null}>
          <Plus />
          {t('add')}
        </Button>
      </form>
      {acts.length > 0 && (
        <>
          <ul className="grid gap-2">
            {acts.map((a, i) => {
              const r = result.acts[i];
              if (!r) return null;
              return (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-40 flex-1">
                    {a.label}
                    {a.quantity > 1 && ` × ${a.quantity}`}
                    <span className="block text-xs text-muted-foreground">
                      {r.matchedRule ? t('rule', { rule: r.matchedRule }) : t('defaultRule')}
                      {r.requires.map((q) => ` · ${tc(`requires.${q}`)}`)}
                    </span>
                  </span>
                  <Badge variant={r.thirdPartyShare > 0 ? 'info' : 'warning'}>
                    {tc(`decisions.${r.decision}`)}
                  </Badge>
                  <span className="text-xs">
                    {tc('shares', {
                      payer: money(r.thirdPartyShare, plan.currency),
                      patient: money(r.patientShare, plan.currency),
                    })}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('remove', { act: a.label })}
                    onClick={() => setActs(acts.filter((_, k) => k !== i))}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
          <dl className="grid gap-x-6 gap-y-1 border-t border-border pt-2 sm:grid-cols-2">
            {(
              [
                ['total', result.total],
                ['packaged', result.packaged],
                ['perAct', result.perAct],
                ['patient', result.patient],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-2">
                <dt>{t(key)}</dt>
                <dd className="font-mono">{money(value, plan.currency)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
