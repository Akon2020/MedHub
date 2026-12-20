import {
  buildPayerInvoice,
  formatNumber,
  PAYER_INVOICE_NUMBER_TEMPLATE,
  type CoveredAct,
  type PayerLineDraft,
} from '@medhub/domain';
import { AppError, uuidv7 } from '@medhub/shared';
import { and, eq, gt, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { appendAudit } from './audit';
import type { Tx } from './client';
import * as schema from './schema';

/**
 * Payer invoices against the database, shared by the screens and the nightly
 * job (docs/modules/conv.md section 5): the rules live in @medhub/domain,
 * this file only reads what they need and writes their result.
 */
export function localDayIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(at);
}

export type PayerInvoiceActor = {
  tenantId: string;
  userId: string | null;
  deviceId?: string | null;
  ip?: string | null;
};

type LineToInsert = PayerLineDraft & { rejectionId?: string | null; note?: string | null };

/** Numbers and writes an invoice with its lines; the caller holds the contract lock. */
export async function insertPayerInvoice(
  tx: Tx,
  actor: PayerInvoiceActor,
  input: {
    contract: { id: string; payerId: string; currency: string };
    kind: 'monthly' | 'rebill';
    period: string;
    rebillOf?: string | null;
    lines: readonly LineToInsert[];
    now: Date;
    year: number;
  },
): Promise<{ id: string; number: string; total: number }> {
  const id = uuidv7();
  const total = input.lines.reduce((s, l) => s + l.amount, 0);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`payer_invoice:${actor.tenantId}`}))`,
  );
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.payerInvoice)
    .where(sql`${schema.payerInvoice.number} like ${`FT-${input.year}-%`}`);
  const number = formatNumber(PAYER_INVOICE_NUMBER_TEMPLATE, {
    device: '',
    year: input.year,
    seq: (count?.n ?? 0) + 1,
  });
  await tx.insert(schema.payerInvoice).values({
    id,
    tenantId: actor.tenantId,
    createdBy: actor.userId,
    contractId: input.contract.id,
    payerId: input.contract.payerId,
    number,
    kind: input.kind,
    period: input.period,
    currency: input.contract.currency,
    total,
    issuedAt: input.now,
    rebillOf: input.rebillOf ?? null,
  });
  for (let i = 0; i < input.lines.length; i += 500) {
    await tx.insert(schema.payerInvoiceLine).values(
      input.lines.slice(i, i + 500).map((l, k) => ({
        ...l,
        id: uuidv7(),
        tenantId: actor.tenantId,
        payerInvoiceId: id,
        position: i + k + 1,
      })),
    );
  }
  await appendAudit(tx, {
    tenantId: actor.tenantId,
    userId: actor.userId,
    deviceId: actor.deviceId ?? null,
    ip: actor.ip ?? null,
    action: input.kind === 'rebill' ? 'rebill' : 'generate',
    entity: 'payer_invoice',
    entityId: id,
    diff: { number, period: input.period, total, lines: input.lines.length },
  });
  return { id, number, total };
}

/** Covered acts of a contract not billed yet, and those whose patient invoice was cancelled. */
async function coveredActs(
  tx: Tx,
  contractId: string,
  timeZone: string,
  perCase: boolean,
): Promise<CoveredAct[]> {
  const line = schema.invoiceLine;
  const rows = await tx
    .select({
      id: line.id,
      invoiceId: line.invoiceId,
      invoiceNumber: schema.invoice.number,
      invoiceStatus: schema.invoice.status,
      patientId: line.patientId,
      beneficiaryId: line.beneficiaryId,
      code: line.code,
      label: line.label,
      quantity: line.quantity,
      payerShare: line.payerShare,
      currency: line.currency,
      performedOn: sql<string>`to_char(${line.performedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`,
      coverage: line.coverage,
    })
    .from(line)
    .innerJoin(schema.invoice, eq(schema.invoice.id, line.invoiceId))
    .where(
      and(
        eq(line.contractId, contractId),
        eq(line.status, 'active'),
        gt(line.payerShare, 0),
        perCase ? undefined : sql`coalesce(${line.coverage}->>'billing', '') <> 'package'`,
        or(
          eq(schema.invoice.status, 'voided'),
          sql`not exists (
            select 1 from ${schema.payerInvoiceLine} pl
            join ${schema.payerInvoice} pi on pi.id = pl.payer_invoice_id
            where pl.source_key = 'act:' || ${line.id}::text and pi.status <> 'voided'
          )`,
        ),
      ),
    );
  if (rows.length === 0) return [];
  const vouchers = await tx
    .select()
    .from(schema.referralVoucher)
    .where(eq(schema.referralVoucher.contractId, contractId));
  // An emergency regularised later: its voucher may be dated after the act.
  const regularized = await tx
    .select({
      patientId: schema.coverageException.patientId,
      voucherId: schema.coverageException.voucherId,
      day: sql<string>`to_char(${schema.coverageException.recordedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`,
    })
    .from(schema.coverageException)
    .where(
      and(
        eq(schema.coverageException.contractId, contractId),
        isNotNull(schema.coverageException.voucherId),
      ),
    );
  return rows.map(({ patientId, ...r }) => {
    const inForce = vouchers.find(
      (v) =>
        v.beneficiaryId === r.beneficiaryId &&
        v.issuedOn <= r.performedOn &&
        r.performedOn <= v.validUntil,
    );
    const later = regularized.find((e) => e.patientId === patientId && e.day === r.performedOn);
    return {
      ...r,
      voucherNumber: (inForce ?? vouchers.find((v) => v.id === later?.voucherId))?.number ?? null,
    };
  });
}

/**
 * Generates the consolidated invoice of a contract for a month. Acts that
 * arrive later (late synchronisation, invoice still open) go on the next one.
 */
export async function generatePayerInvoice(
  tx: Tx,
  actor: PayerInvoiceActor,
  input: { contractId: string; period: string; timeZone: string; now?: Date },
): Promise<{ id: string; number: string; total: number; lines: number; waiting: number }> {
  const now = input.now ?? new Date();
  const today = localDayIn(now, input.timeZone);
  if (input.period > today.slice(0, 7)) throw new AppError('CONV_PERIOD_FUTURE', 400);
  const [contract] = await tx
    .select()
    .from(schema.contract)
    .where(eq(schema.contract.id, input.contractId))
    .for('update');
  if (!contract) throw new AppError('NOT_FOUND', 404);
  if (contract.status === 'draft') throw new AppError('CONV_CONTRACT_NOT_ACTIVE', 409);

  const invoices = await tx
    .select({
      id: schema.payerInvoice.id,
      kind: schema.payerInvoice.kind,
      period: schema.payerInvoice.period,
    })
    .from(schema.payerInvoice)
    .where(
      and(
        eq(schema.payerInvoice.contractId, contract.id),
        ne(schema.payerInvoice.status, 'voided'),
      ),
    );
  const monthly = invoices.filter((i) => i.kind === 'monthly');
  if (monthly.some((i) => i.period === input.period)) {
    throw new AppError('CONV_PERIOD_ALREADY_BILLED', 409);
  }
  const ids = invoices.map((i) => i.id);
  const billedLines = ids.length
    ? await tx
        .select()
        .from(schema.payerInvoiceLine)
        .where(inArray(schema.payerInvoiceLine.payerInvoiceId, ids))
    : [];
  const rejections = ids.length
    ? await tx
        .select({
          lineId: schema.payerClaimRejection.payerInvoiceLineId,
          amount: schema.payerClaimRejection.amount,
        })
        .from(schema.payerClaimRejection)
        .where(inArray(schema.payerClaimRejection.payerInvoiceId, ids))
    : [];
  const rejectedByLine = new Map<string, number>();
  for (const r of rejections) {
    rejectedByLine.set(r.lineId, (rejectedByLine.get(r.lineId) ?? 0) + r.amount);
  }
  const plans = await tx
    .select()
    .from(schema.contractPlan)
    .where(eq(schema.contractPlan.contractId, contract.id));
  const members = await tx
    .select()
    .from(schema.beneficiary)
    .where(eq(schema.beneficiary.contractId, contract.id));
  const draft = buildPayerInvoice({
    period: input.period,
    contract: {
      currency: contract.currency,
      status: contract.status,
      validFrom: contract.validFrom,
      validUntil: contract.validUntil,
      terminatedOn: contract.terminatedAt
        ? localDayIn(contract.terminatedAt, input.timeZone)
        : null,
    },
    members,
    plans,
    acts: await coveredActs(
      tx,
      contract.id,
      input.timeZone,
      plans.some((p) => p.rules.billing === 'per_case_package'),
    ),
    billed: billedLines.map((l) => ({ ...l, rejected: rejectedByLine.get(l.id) ?? 0 })),
    billedPeriods: monthly.map((i) => i.period),
  });
  if (draft.lines.length === 0) {
    throw new AppError('CONV_NOTHING_TO_BILL', 409, { waiting: draft.waiting });
  }
  const created = await insertPayerInvoice(tx, actor, {
    contract,
    kind: 'monthly',
    period: input.period,
    lines: draft.lines,
    now,
    year: Number(today.slice(0, 4)),
  });
  return { ...created, lines: draft.lines.length, waiting: draft.waiting };
}
