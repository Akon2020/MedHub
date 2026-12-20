import { monthDue } from '@medhub/conventions';
import { minorAmountSchema } from '@medhub/shared';
import { z } from 'zod';
import { parsePlan } from './coverage';

/**
 * Consolidated invoice of a payer (docs/modules/conv.md section 5, P4 steps 7
 * and 8): family packages (every month begun is due), acts outside the
 * package, day laborers, corrections. An issued invoice never changes: a
 * rejection, a rebilling or a payment is a separate row and the balance is
 * computed. Pure, shared by the screen and the nightly job.
 */
export const PAYER_INVOICE_NUMBER_TEMPLATE = 'FT-{YYYY}-{SEQ:5}';

export const PAYER_LINE_KINDS = [
  'package',
  'case',
  'act',
  'day_laborer',
  'adjustment',
  'rebill',
] as const;
export type PayerLineKind = (typeof PAYER_LINE_KINDS)[number];

const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const reason = z.string().trim().min(3).max(500);
const positive = minorAmountSchema.refine((n) => n > 0, 'FACT_AMOUNT_ZERO');

export const payerInvoiceGenerateInput = z.object({ contractId: z.uuid(), period });
export const payerInvoiceSendInput = z.object({ id: z.uuid(), sentOn: z.iso.date() });
export const payerInvoiceVoidInput = z.object({ id: z.uuid(), reason });
export const payerPaymentInput = z.object({
  payerInvoiceId: z.uuid(),
  amount: positive,
  method: z.enum(['transfer', 'cash', 'cheque', 'mobile_money']),
  reference: z.string().trim().max(60).nullish(),
  receivedOn: z.iso.date(),
});
export const payerPaymentReverseInput = z.object({ paymentId: z.uuid(), reason });
export const payerRejectionInput = z.object({ lineId: z.uuid(), amount: positive, reason });
export const payerWriteOffInput = z.object({ rejectionId: z.uuid(), note: reason });
export const payerRebillInput = z.object({
  payerInvoiceId: z.uuid(),
  items: z
    .array(z.object({ rejectionId: z.uuid(), amount: positive, note: reason }))
    .min(1)
    .max(500)
    .refine((items) => new Set(items.map((i) => i.rejectionId)).size === items.length, {
      message: 'CONV_REJECTION_REPEATED',
    }),
});

export type PayerMember = {
  id: string;
  memberNumber: string;
  familyNumber: string;
  fullName: string;
  role: string;
  planCode: string;
  validFrom: string;
  validUntil: string | null;
  status: string;
  isDayLaborer: boolean;
};

/** A line of a patient invoice with a payer share on this contract. */
export type CoveredAct = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  invoiceStatus: string;
  beneficiaryId: string | null;
  code: string | null;
  label: string;
  quantity: number;
  payerShare: number;
  currency: string;
  /** Local day of the act. */
  performedOn: string;
  voucherNumber: string | null;
  coverage: Record<string, unknown> | null;
};

/** What was already billed for a source (voided payer invoices left out). */
export type BilledLine = {
  sourceKey: string;
  kind: string;
  amount: number;
  /** Rejected by the payer on this line. */
  rejected: number;
  beneficiaryId: string | null;
  familyNumber: string | null;
  label: string;
  invoiceLineId: string | null;
  invoiceId: string | null;
  reference: string | null;
};

export type PayerLineDraft = {
  kind: PayerLineKind;
  /** Identifies the thing billed, so that it is never billed twice. */
  sourceKey: string;
  beneficiaryId: string | null;
  memberNumber: string | null;
  memberName: string | null;
  familyNumber: string | null;
  invoiceLineId: string | null;
  invoiceId: string | null;
  /** Number of the patient invoice. */
  reference: string | null;
  voucherNumber: string | null;
  code: string | null;
  label: string;
  performedOn: string | null;
  quantity: number;
  amount: number;
};

export type PayerInvoiceDraft = {
  lines: PayerLineDraft[];
  total: number;
  /** Acts kept for the next invoice because the patient invoice is still open. */
  waiting: number;
};

const nextMonth = (p: string) => {
  const [y, m] = p.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/**
 * Months whose packages are looked at: from the first month ever billed to
 * the period, so that a family declared late is caught up. Months before the
 * first invoice of the contract are never billed retroactively.
 */
export function packagePeriods(billedPeriods: readonly string[], target: string): string[] {
  const first = [...billedPeriods].sort()[0];
  if (!first || first >= target) return [target];
  const out: string[] = [];
  for (let p = first; p <= target; p = nextMonth(p)) out.push(p);
  return out;
}

const earliest = (a: string | null, b: string | null) => (a && b ? (a < b ? a : b) : (a ?? b));

export function buildPayerInvoice(input: {
  period: string;
  contract: {
    currency: string;
    status: string;
    validFrom: string;
    validUntil: string | null;
    terminatedOn: string | null;
  };
  members: readonly PayerMember[];
  plans: readonly { id: string; code: string; version: number; status: string; rules: unknown }[];
  acts: readonly CoveredAct[];
  billed: readonly BilledLine[];
  billedPeriods: readonly string[];
}): PayerInvoiceDraft {
  const { contract, members, plans } = input;
  const lines: PayerLineDraft[] = [];
  const done = new Set(input.billed.filter((b) => b.kind !== 'adjustment').map((b) => b.sourceKey));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const person = (m: PayerMember | undefined) => ({
    beneficiaryId: m?.id ?? null,
    memberNumber: m?.memberNumber ?? null,
    memberName: m?.fullName ?? null,
    familyNumber: m?.familyNumber ?? null,
  });

  // 1. Family packages. A suspended contract covers nobody: only its acts are billed.
  if (contract.status === 'active' || contract.status === 'terminated') {
    const inForce = {
      validFrom: contract.validFrom,
      validUntil: earliest(contract.validUntil, contract.terminatedOn),
    };
    const families = new Map<string, PayerMember[]>();
    for (const m of members) {
      if (m.isDayLaborer || m.status === 'suspended') continue;
      families.set(m.familyNumber, [...(families.get(m.familyNumber) ?? []), m]);
    }
    for (const p of packagePeriods(input.billedPeriods, input.period)) {
      if (!monthDue(inForce, p)) continue;
      for (const [familyNumber, family] of [...families].sort(([a], [b]) => a.localeCompare(b))) {
        if (!family.some((m) => monthDue(m, p))) continue;
        const holder = family.find((m) => m.role === 'holder') ?? family[0];
        const published = plans.find(
          (x) => x.code === holder?.planCode && x.status === 'published',
        );
        const plan = published ? parsePlan(published.rules) : null;
        if (!holder || !plan || plan.billing !== 'family_monthly_package' || plan.price <= 0) {
          continue;
        }
        const sourceKey = `package:${familyNumber}:${p}`;
        if (done.has(sourceKey)) continue;
        lines.push({
          ...person(holder),
          kind: 'package',
          sourceKey,
          invoiceLineId: null,
          invoiceId: null,
          reference: p,
          voucherNumber: null,
          code: plan.code,
          label: plan.name,
          performedOn: null,
          quantity: 1,
          amount: plan.price,
        });
      }
    }
  }

  // 2. Acts: only those of finalized patient invoices, up to the end of the period.
  const due = input.acts
    .filter(
      (a) =>
        a.payerShare > 0 &&
        a.currency === contract.currency &&
        a.performedOn.slice(0, 7) <= input.period,
    )
    .sort((a, b) => a.performedOn.localeCompare(b.performedOn) || a.id.localeCompare(b.id));
  let waiting = 0;
  for (const act of due) {
    if (act.invoiceStatus === 'voided') continue;
    const trace = act.coverage ?? {};
    const planId = String(trace.ruleVersion ?? '').split('@')[0];
    const plan = parsePlan(plans.find((x) => x.id === planId)?.rules);
    const perCase = trace.billing === 'package' && plan?.billing === 'per_case_package';
    // Inside a monthly package the act is paid by the price of the package.
    if (trace.billing === 'package' && !perCase) continue;
    const sourceKey = perCase ? `case:${act.invoiceId}` : `act:${act.id}`;
    if (done.has(sourceKey)) continue;
    if (act.invoiceStatus !== 'finalized') {
      waiting += 1;
      continue;
    }
    if (perCase && (plan?.price ?? 0) <= 0) continue;
    done.add(sourceKey);
    const reasons = Array.isArray(trace.reasons) ? trace.reasons : [];
    lines.push({
      ...person(act.beneficiaryId ? memberById.get(act.beneficiaryId) : undefined),
      kind: perCase ? 'case' : reasons.includes('CONV_DAY_LABORER') ? 'day_laborer' : 'act',
      sourceKey,
      invoiceLineId: perCase ? null : act.id,
      invoiceId: act.invoiceId,
      reference: act.invoiceNumber,
      voucherNumber: act.voucherNumber,
      code: perCase ? (plan?.code ?? null) : act.code,
      label: perCase ? (plan?.name ?? act.label) : act.label,
      performedOn: act.performedOn,
      quantity: perCase ? 1 : act.quantity,
      amount: perCase ? (plan?.price ?? 0) : act.payerShare,
    });
  }

  // 3. Patient invoices cancelled after they were billed to the payer: taken back.
  const voided = new Set(
    input.acts.filter((a) => a.invoiceStatus === 'voided').map((a) => a.invoiceId),
  );
  const net = new Map<string, { amount: number; line: BilledLine }>();
  for (const b of input.billed) {
    if (!b.invoiceId || !voided.has(b.invoiceId)) continue;
    const before = net.get(b.sourceKey);
    net.set(b.sourceKey, {
      amount: (before?.amount ?? 0) + b.amount - b.rejected,
      line: before?.line ?? b,
    });
  }
  let total = lines.reduce((s, l) => s + l.amount, 0);
  for (const [sourceKey, { amount, line }] of net) {
    // An invoice is never negative: what is left is taken back on the next one.
    const takenBack = Math.min(amount, total);
    if (takenBack <= 0) continue;
    total -= takenBack;
    lines.push({
      ...person(line.beneficiaryId ? memberById.get(line.beneficiaryId) : undefined),
      kind: 'adjustment',
      sourceKey,
      invoiceLineId: line.invoiceLineId,
      invoiceId: line.invoiceId,
      reference: line.reference,
      voucherNumber: null,
      code: null,
      label: line.label,
      performedOn: null,
      quantity: 1,
      amount: -takenBack,
    });
  }
  if (!Number.isSafeInteger(total)) throw new Error('AMOUNT_OUT_OF_RANGE');
  return { lines, total, waiting };
}

export type PayerInvoiceState = 'unpaid' | 'partial' | 'paid';

/** Balance of an invoice: billed, minus what the payer rejected, minus the payments. */
export function payerInvoiceBalance(
  total: number,
  rejections: readonly { amount: number }[],
  payments: readonly { amount: number }[],
): {
  total: number;
  rejected: number;
  paid: number;
  remaining: number;
  state: PayerInvoiceState;
} {
  const rejected = rejections.reduce((s, r) => s + r.amount, 0);
  // A reversal is a payment with a negative amount.
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const remaining = total - rejected - paid;
  return {
    total,
    rejected,
    paid,
    remaining,
    state: remaining <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
  };
}

/** Average days between sending and the last payment, over the invoices fully paid. */
export function averagePaymentDays(
  invoices: readonly { sentOn: string | null; lastPaidOn: string | null; remaining: number }[],
): number | null {
  const days = invoices
    .filter((i) => i.remaining <= 0 && i.sentOn && i.lastPaidOn)
    .map((i) =>
      Math.max(
        0,
        Math.round((Date.parse(String(i.lastPaidOn)) - Date.parse(String(i.sentOn))) / 86_400_000),
      ),
    );
  return days.length === 0 ? null : Math.round(days.reduce((s, d) => s + d, 0) / days.length);
}
