import { planRules, PLAN_A, PLAN_B } from '@medhub/conventions';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  averagePaymentDays,
  buildPayerInvoice,
  packagePeriods,
  payerInvoiceBalance,
  payerRebillInput,
  type BilledLine,
  type CoveredAct,
  type PayerLineDraft,
  type PayerMember,
} from './payer-invoice';

const member = (over: Partial<PayerMember>): PayerMember => ({
  id: 'm1',
  memberNumber: 'AG-01',
  familyNumber: 'AG-01',
  fullName: 'Ilunga Marc',
  role: 'holder',
  planCode: 'B',
  validFrom: '2026-01-01',
  validUntil: null,
  status: 'active',
  isDayLaborer: false,
  ...over,
});
const act = (over: Partial<CoveredAct>): CoveredAct => ({
  id: 'l1',
  invoiceId: 'i1',
  invoiceNumber: 'FAC-1',
  invoiceStatus: 'finalized',
  beneficiaryId: 'm1',
  code: 'SCANNER',
  label: 'Scanner',
  quantity: 1,
  payerShare: 12000,
  currency: 'USD',
  performedOn: '2026-11-12',
  voucherNumber: 'BE-1',
  coverage: { billing: 'per_act', ruleVersion: 'pb@1', reasons: [] },
  ...over,
});
const plans = [
  { id: 'pa', code: 'A', version: 1, status: 'published', rules: planRules.parse(PLAN_A) },
  { id: 'pb', code: 'B', version: 1, status: 'published', rules: planRules.parse(PLAN_B) },
];
const base = {
  period: '2026-11',
  contract: {
    currency: 'USD',
    status: 'active',
    validFrom: '2026-01-01',
    validUntil: null,
    terminatedOn: null,
  },
  members: [
    member({}),
    member({ id: 'm2', memberNumber: 'AG-01-1', role: 'spouse' }),
    member({ id: 'm3', memberNumber: 'AG-02', familyNumber: 'AG-02', planCode: 'A' }),
  ],
  plans,
  acts: [] as CoveredAct[],
  billed: [] as BilledLine[],
  billedPeriods: [] as string[],
};
const billedFrom = (lines: PayerLineDraft[], rejected = 0): BilledLine[] =>
  lines.map((l) => ({ ...l, rejected }));

describe('buildPayerInvoice', () => {
  it('bills one package per family, at the price of the plan of the worker', () => {
    const out = buildPayerInvoice(base);
    expect(out.lines.map((l) => [l.sourceKey, l.amount])).toEqual([
      ['package:AG-01:2026-11', 7500],
      ['package:AG-02:2026-11', 5500],
    ]);
    expect(out.total).toBe(13000);
  });

  it('owes every month begun, and none before the entry or after the exit', () => {
    const enrolled = (validFrom: string, validUntil: string | null) =>
      buildPayerInvoice({ ...base, members: [member({ validFrom, validUntil })] }).total;
    expect(enrolled('2026-11-30', null)).toBe(7500);
    expect(enrolled('2026-01-01', '2026-11-01')).toBe(7500);
    expect(enrolled('2026-12-01', null)).toBe(0);
    expect(enrolled('2026-01-01', '2026-10-31')).toBe(0);
  });

  it('catches up a family declared late, never a month before the first invoice', () => {
    expect(packagePeriods([], '2026-11')).toEqual(['2026-11']);
    expect(packagePeriods(['2025-11', '2025-12'], '2026-02')).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    const first = buildPayerInvoice({ ...base, period: '2026-10', members: [member({})] });
    const late = member({
      id: 'm9',
      memberNumber: 'AG-09',
      familyNumber: 'AG-09',
      validFrom: '2026-10-28',
    });
    const next = buildPayerInvoice({
      ...base,
      members: [member({}), late],
      billed: billedFrom(first.lines),
      billedPeriods: ['2026-10'],
    });
    expect(next.lines.map((l) => l.sourceKey)).toEqual([
      'package:AG-09:2026-10',
      'package:AG-01:2026-11',
      'package:AG-09:2026-11',
    ]);
  });

  it('bills the acts outside the package and the day laborers, not those inside it', () => {
    const out = buildPayerInvoice({
      ...base,
      members: [],
      acts: [
        act({}),
        act({ id: 'l2', coverage: { billing: 'package', ruleVersion: 'pb@1' } }),
        act({
          id: 'l3',
          payerShare: 900,
          coverage: { billing: 'per_act', ruleVersion: 'pb@1', reasons: ['CONV_DAY_LABORER'] },
        }),
        act({ id: 'l4', performedOn: '2026-12-01' }),
        act({ id: 'l5', invoiceStatus: 'open' }),
      ],
    });
    expect(out.lines.map((l) => [l.kind, l.sourceKey])).toEqual([
      ['act', 'act:l1'],
      ['day_laborer', 'act:l3'],
    ]);
    expect(out).toMatchObject({ total: 12900, waiting: 1 });
  });

  it('bills a package per case once for the visit', () => {
    const rules = planRules.parse({ ...PLAN_B, billing: 'per_case_package', price: 30000 });
    const trace = { billing: 'package', ruleVersion: 'pc@1' };
    const out = buildPayerInvoice({
      ...base,
      members: [],
      plans: [{ id: 'pc', code: 'B', version: 1, status: 'archived', rules }],
      acts: [act({ coverage: trace }), act({ id: 'l2', coverage: trace })],
    });
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toMatchObject({ kind: 'case', sourceKey: 'case:i1', amount: 30000 });
  });

  it('stops the packages of a terminated or suspended contract, not its acts', () => {
    const acts = [act({})];
    const ended = { ...base.contract, status: 'terminated', terminatedOn: '2026-10-15' };
    expect(buildPayerInvoice({ ...base, acts, contract: ended }).total).toBe(12000);
    const suspended = { ...base.contract, status: 'suspended' };
    expect(buildPayerInvoice({ ...base, acts, contract: suspended }).total).toBe(12000);
  });

  it('takes back a patient invoice cancelled after it was billed, net of the rejections', () => {
    const first = buildPayerInvoice({
      ...base,
      period: '2026-10',
      members: [],
      acts: [act({ performedOn: '2026-10-02' })],
    });
    const next = buildPayerInvoice({
      ...base,
      acts: [act({ performedOn: '2026-10-02', invoiceStatus: 'voided' })],
      billed: billedFrom(first.lines, 2000),
      billedPeriods: ['2026-10'],
    });
    const adjustment = next.lines.find((l) => l.kind === 'adjustment');
    expect(adjustment).toMatchObject({ amount: -10000, sourceKey: 'act:l1' });
    expect(next.total).toBeGreaterThanOrEqual(0);
  });

  it('spreads a credit larger than the month over the next invoices', () => {
    const acts = [act({ performedOn: '2026-10-02', invoiceStatus: 'voided' })];
    const members = [member({})];
    const billed = billedFrom(
      buildPayerInvoice({
        ...base,
        period: '2026-10',
        members: [],
        acts: [act({ performedOn: '2026-10-02' })],
      }).lines,
    );
    const totals = ['2026-11', '2026-12'].map((period) => {
      const out = buildPayerInvoice({
        ...base,
        period,
        members,
        acts,
        billed,
        billedPeriods: ['2026-11'],
      });
      billed.push(...billedFrom(out.lines));
      return out.total;
    });
    // 12000 taken back from two packages of 7500.
    expect(totals).toEqual([0, 3000]);
  });

  it('never bills anything twice, whatever the order of arrival (property)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            month: fc.integer({ min: 8, max: 12 }),
            arrival: fc.integer({ min: 8, max: 12 }),
            share: fc.integer({ min: 1, max: 50_000 }),
          }),
          { maxLength: 20 },
        ),
        (items) => {
          const billed: BilledLine[] = [];
          const periods: string[] = [];
          for (let m = 8; m <= 12; m += 1) {
            const period = `2026-${String(m).padStart(2, '0')}`;
            const acts = items.flatMap((x, i) =>
              Math.max(x.month, x.arrival) <= m
                ? [
                    act({
                      id: `l${i}`,
                      payerShare: x.share,
                      performedOn: `2026-${String(x.month).padStart(2, '0')}-10`,
                    }),
                  ]
                : [],
            );
            const out = buildPayerInvoice({
              ...base,
              period,
              acts,
              billed,
              billedPeriods: periods,
            });
            billed.push(...billedFrom(out.lines));
            periods.push(period);
          }
          const keys = billed.map((b) => b.sourceKey);
          expect(new Set(keys).size).toBe(keys.length);
          const expected = items.reduce((s, x) => s + x.share, 0) + 5 * 13000;
          expect(billed.reduce((s, b) => s + b.amount, 0)).toBe(expected);
        },
      ),
    );
  });
});

describe('balance of a payer invoice', () => {
  it('follows rejections, partial payments and reversals', () => {
    expect(payerInvoiceBalance(10000, [], [])).toMatchObject({ remaining: 10000, state: 'unpaid' });
    expect(payerInvoiceBalance(10000, [{ amount: 2000 }], [{ amount: 5000 }])).toMatchObject({
      remaining: 3000,
      state: 'partial',
    });
    expect(
      payerInvoiceBalance(10000, [{ amount: 2000 }], [{ amount: 8000 }, { amount: -8000 }]),
    ).toMatchObject({ remaining: 8000, state: 'unpaid' });
    expect(payerInvoiceBalance(10000, [{ amount: 10000 }], [])).toMatchObject({ state: 'paid' });
  });

  it('averages the payment delay over the paid invoices only', () => {
    expect(
      averagePaymentDays([
        { sentOn: '2026-11-25', lastPaidOn: '2026-12-05', remaining: 0 },
        { sentOn: '2026-10-25', lastPaidOn: '2026-11-14', remaining: 0 },
        { sentOn: '2026-11-25', lastPaidOn: '2026-11-26', remaining: 10 },
      ]),
    ).toBe(15);
    expect(averagePaymentDays([])).toBeNull();
  });

  it('refuses the same rejection twice in a rebilling', () => {
    const id = '0190a000-0000-7000-8000-000000000001';
    const item = { rejectionId: id, amount: 100, note: 'Corrigé' };
    expect(payerRebillInput.safeParse({ payerInvoiceId: id, items: [item] }).success).toBe(true);
    expect(payerRebillInput.safeParse({ payerInvoiceId: id, items: [item, item] }).success).toBe(
      false,
    );
  });
});
