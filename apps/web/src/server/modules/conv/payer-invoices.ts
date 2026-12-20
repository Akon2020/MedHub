import 'server-only';
import {
  appendAudit,
  generatePayerInvoice,
  insertPayerInvoice,
  localDayIn,
  schema,
  withTenant,
  type Tx,
} from '@medhub/db';
import {
  addDays,
  averagePaymentDays,
  guaranteeBalance,
  payerInvoiceBalance,
  type PayerLineKind,
} from '@medhub/domain';
import { AppError, uuidv7 } from '@medhub/shared';
import { and, asc, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { database } from '../../platform/db';
import { loadPermissions, requirePermission } from '../../platform/permissions';
import type { RequestContext } from '../../platform/tenant';
import { requireRecentStepUp } from '../core';

type Client = { ip: string | null };

/** Every write needs its permission and a fresh second factor. */
const write = <T>(ctx: RequestContext, permission: string, fn: (tx: Tx) => Promise<T>) =>
  withTenant(database().db, { tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => {
    requirePermission(await loadPermissions(tx, ctx.userId), permission);
    await requireRecentStepUp(tx, ctx);
    return fn(tx);
  });

const actor = (ctx: RequestContext, client: Client) => ({
  tenantId: ctx.tenantId,
  userId: ctx.userId,
  deviceId: ctx.deviceId,
  ip: client.ip,
});

const audit = (
  tx: Tx,
  ctx: RequestContext,
  client: Client,
  action: string,
  entity: string,
  entityId: string,
  diff: Record<string, unknown>,
) => appendAudit(tx, { ...actor(ctx, client), action, entity, entityId, diff });

async function timeZoneOf(tx: Tx, tenantId: string): Promise<string> {
  const [tenant] = await tx
    .select({ timeZone: schema.tenant.timezone })
    .from(schema.tenant)
    .where(eq(schema.tenant.id, tenantId));
  return tenant?.timeZone ?? 'Africa/Kinshasa';
}

/** Nothing is sent or received tomorrow: a wrong date would shift the due date and the delays. */
async function refuseFutureDay(tx: Tx, ctx: RequestContext, day: string): Promise<void> {
  if (day > localDayIn(new Date(), await timeZoneOf(tx, ctx.tenantId))) {
    throw new AppError('VALIDATION_FAILED', 400);
  }
}

/** Rejections already billed again on an invoice that is not voided. */
async function rebilledIds(tx: Tx, payerInvoiceId?: string): Promise<Map<string, string>> {
  const rows = await tx
    .select({
      rejectionId: schema.payerInvoiceLine.rejectionId,
      number: schema.payerInvoice.number,
    })
    .from(schema.payerInvoiceLine)
    .innerJoin(
      schema.payerInvoice,
      eq(schema.payerInvoice.id, schema.payerInvoiceLine.payerInvoiceId),
    )
    .where(
      and(
        isNotNull(schema.payerInvoiceLine.rejectionId),
        ne(schema.payerInvoice.status, 'voided'),
        payerInvoiceId ? eq(schema.payerInvoice.rebillOf, payerInvoiceId) : undefined,
      ),
    );
  return new Map(rows.map((r) => [String(r.rejectionId), r.number]));
}

/** Locks an invoice and gives its balance: two payments never pass each other. */
async function lockedInvoice(tx: Tx, id: string) {
  const [invoice] = await tx
    .select()
    .from(schema.payerInvoice)
    .where(eq(schema.payerInvoice.id, id))
    .for('update');
  if (!invoice) throw new AppError('NOT_FOUND', 404);
  const rejections = await tx
    .select()
    .from(schema.payerClaimRejection)
    .where(eq(schema.payerClaimRejection.payerInvoiceId, id));
  const payments = await tx
    .select()
    .from(schema.payerPayment)
    .where(eq(schema.payerPayment.payerInvoiceId, id));
  return {
    invoice,
    rejections,
    payments,
    balance: payerInvoiceBalance(invoice.total, rejections, payments),
  };
}

/** Invoices of the payers, and the position of each contract (outstanding, overdue, disputed). */
export async function listPayerInvoices(ctx: RequestContext) {
  return withTenant(database().db, { tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => {
    const permissions = await loadPermissions(tx, ctx.userId);
    requirePermission(permissions, 'payer_invoice:read');
    const today = localDayIn(new Date(), await timeZoneOf(tx, ctx.tenantId));
    const contracts = await tx
      .select({
        id: schema.contract.id,
        name: schema.contract.name,
        status: schema.contract.status,
        currency: schema.contract.currency,
        payerName: schema.payer.name,
      })
      .from(schema.contract)
      .innerJoin(schema.payer, eq(schema.payer.id, schema.contract.payerId))
      .where(ne(schema.contract.status, 'draft'))
      .orderBy(asc(schema.contract.name));
    const invoices = await tx
      .select()
      .from(schema.payerInvoice)
      .orderBy(desc(schema.payerInvoice.period), desc(schema.payerInvoice.number));
    const rejections = await tx.select().from(schema.payerClaimRejection);
    const payments = await tx.select().from(schema.payerPayment);
    const guarantees = await tx.select().from(schema.guarantee);
    const rebilled = await rebilledIds(tx);

    const rows = invoices.map((i) => {
      const paid = payments.filter((p) => p.payerInvoiceId === i.id);
      return {
        id: i.id,
        number: i.number,
        contractId: i.contractId,
        kind: i.kind,
        period: i.period,
        currency: i.currency,
        status: i.status,
        sentOn: i.sentOn,
        dueOn: i.dueOn,
        lastPaidOn:
          paid
            .map((p) => p.receivedOn)
            .sort()
            .at(-1) ?? null,
        ...payerInvoiceBalance(
          i.total,
          rejections.filter((r) => r.payerInvoiceId === i.id),
          paid,
        ),
      };
    });
    const overdue = (r: (typeof rows)[number]) =>
      r.status === 'sent' && r.remaining > 0 && r.dueOn !== null && r.dueOn < today;
    return {
      today,
      invoices: rows.map((r) => ({ ...r, overdue: overdue(r) })),
      contracts: contracts.map((c) => {
        const mine = rows.filter((r) => r.contractId === c.id);
        const sent = mine.filter((r) => r.status === 'sent');
        const ids = new Set(mine.map((r) => r.id));
        return {
          ...c,
          outstanding: sent.reduce((s, r) => s + r.remaining, 0),
          overdue: sent.filter(overdue).reduce((s, r) => s + r.remaining, 0),
          disputed: rejections
            .filter((r) => ids.has(r.payerInvoiceId) && r.status === 'open' && !rebilled.has(r.id))
            .reduce((s, r) => s + r.amount, 0),
          guarantee: guaranteeBalance(guarantees.filter((g) => g.contractId === c.id)).total,
          averageDays: averagePaymentDays(sent),
        };
      }),
      permissions: {
        generate: permissions.has('payer_invoice:generate'),
        send: permissions.has('payer_invoice:send'),
        pay: permissions.has('payer_invoice:record_payment'),
        reject: permissions.has('payer_invoice:handle_rejection'),
      },
    };
  });
}

export async function payerInvoiceDetail(ctx: RequestContext, id: string) {
  return withTenant(database().db, { tenantId: ctx.tenantId, userId: ctx.userId }, async (tx) => {
    requirePermission(await loadPermissions(tx, ctx.userId), 'payer_invoice:read');
    const [invoice] = await tx
      .select()
      .from(schema.payerInvoice)
      .where(eq(schema.payerInvoice.id, id));
    if (!invoice) throw new AppError('NOT_FOUND', 404);
    const [contract] = await tx
      .select({ name: schema.contract.name, code: schema.contract.code })
      .from(schema.contract)
      .where(eq(schema.contract.id, invoice.contractId));
    const [payer] = await tx
      .select({ name: schema.payer.name, contact: schema.payer.contact })
      .from(schema.payer)
      .where(eq(schema.payer.id, invoice.payerId));
    const lines = await tx
      .select()
      .from(schema.payerInvoiceLine)
      .where(eq(schema.payerInvoiceLine.payerInvoiceId, id))
      .orderBy(asc(schema.payerInvoiceLine.position));
    const rejections = await tx
      .select()
      .from(schema.payerClaimRejection)
      .where(eq(schema.payerClaimRejection.payerInvoiceId, id))
      .orderBy(asc(schema.payerClaimRejection.createdAt));
    const payments = await tx
      .select()
      .from(schema.payerPayment)
      .where(eq(schema.payerPayment.payerInvoiceId, id))
      .orderBy(asc(schema.payerPayment.createdAt));
    const rebilled = await rebilledIds(tx, id);
    const reversed = new Set(payments.map((p) => p.reversesId));
    return {
      invoice: {
        id: invoice.id,
        number: invoice.number,
        kind: invoice.kind,
        period: invoice.period,
        currency: invoice.currency,
        status: invoice.status,
        issuedAt: invoice.issuedAt.toISOString(),
        sentOn: invoice.sentOn,
        dueOn: invoice.dueOn,
        voidReason: invoice.voidReason,
        contractName: contract?.name ?? '',
        payerName: payer?.name ?? '',
        payerAddress: typeof payer?.contact.address === 'string' ? payer.contact.address : null,
      },
      balance: payerInvoiceBalance(invoice.total, rejections, payments),
      lines: lines.map((l) => ({
        id: l.id,
        kind: l.kind as PayerLineKind,
        memberNumber: l.memberNumber,
        memberName: l.memberName,
        familyNumber: l.familyNumber,
        reference: l.reference,
        voucherNumber: l.voucherNumber,
        code: l.code,
        label: l.label,
        performedOn: l.performedOn,
        quantity: l.quantity,
        amount: l.amount,
        note: l.note,
        rejected: rejections
          .filter((r) => r.payerInvoiceLineId === l.id)
          .reduce((s, r) => s + r.amount, 0),
      })),
      rejections: rejections.map((r) => ({
        id: r.id,
        lineId: r.payerInvoiceLineId,
        amount: r.amount,
        reason: r.reason,
        status: rebilled.has(r.id) ? 'rebilled' : r.status,
        rebilledOn: rebilled.get(r.id) ?? null,
        resolutionNote: r.resolutionNote,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        reference: p.reference,
        receivedOn: p.receivedOn,
        reason: p.reason,
        reversible: p.reversesId === null && !reversed.has(p.id),
      })),
    };
  });
}

export async function generateInvoice(
  ctx: RequestContext,
  input: { contractId: string; period: string },
  client: Client,
) {
  return write(ctx, 'payer_invoice:generate', async (tx) =>
    generatePayerInvoice(tx, actor(ctx, client), {
      ...input,
      timeZone: await timeZoneOf(tx, ctx.tenantId),
    }),
  );
}

/** Sent to the payer: the payment term starts, and the invoice can no longer be voided. */
export async function sendPayerInvoice(
  ctx: RequestContext,
  input: { id: string; sentOn: string },
  client: Client,
) {
  await write(ctx, 'payer_invoice:send', async (tx) => {
    const { invoice } = await lockedInvoice(tx, input.id);
    if (invoice.status !== 'issued') throw new AppError('CONV_INVOICE_STATUS', 409);
    const [payer] = await tx
      .select({ days: schema.payer.paymentTermDays })
      .from(schema.payer)
      .where(eq(schema.payer.id, invoice.payerId));
    await refuseFutureDay(tx, ctx, input.sentOn);
    const dueOn = addDays(input.sentOn, payer?.days ?? 30);
    await tx
      .update(schema.payerInvoice)
      .set({ status: 'sent', sentOn: input.sentOn, sentBy: ctx.userId, dueOn })
      .where(eq(schema.payerInvoice.id, invoice.id));
    await audit(tx, ctx, client, 'send', 'payer_invoice', invoice.id, {
      sentOn: input.sentOn,
      dueOn,
    });
  });
}

/** Before it is sent, a wrong invoice is voided: what it billed can be billed again. */
export async function voidPayerInvoice(
  ctx: RequestContext,
  input: { id: string; reason: string },
  client: Client,
) {
  await write(ctx, 'payer_invoice:generate', async (tx) => {
    const { invoice } = await lockedInvoice(tx, input.id);
    if (invoice.status !== 'issued') throw new AppError('CONV_INVOICE_STATUS', 409);
    await tx
      .update(schema.payerInvoice)
      .set({
        status: 'voided',
        voidedAt: new Date(),
        voidedBy: ctx.userId,
        voidReason: input.reason,
      })
      .where(eq(schema.payerInvoice.id, invoice.id));
    await audit(tx, ctx, client, 'void', 'payer_invoice', invoice.id, { reason: input.reason });
  });
}

export async function recordPayerPayment(
  ctx: RequestContext,
  input: {
    payerInvoiceId: string;
    amount: number;
    method: string;
    reference?: string | null;
    receivedOn: string;
  },
  client: Client,
) {
  return write(ctx, 'payer_invoice:record_payment', async (tx) => {
    const { invoice, balance } = await lockedInvoice(tx, input.payerInvoiceId);
    if (invoice.status !== 'sent') throw new AppError('CONV_INVOICE_STATUS', 409);
    if (input.amount > balance.remaining) throw new AppError('CONV_PAYMENT_TOO_HIGH', 409);
    await refuseFutureDay(tx, ctx, input.receivedOn);
    const id = uuidv7();
    await tx.insert(schema.payerPayment).values({
      id,
      tenantId: ctx.tenantId,
      createdBy: ctx.userId,
      payerInvoiceId: invoice.id,
      amount: input.amount,
      currency: invoice.currency,
      method: input.method,
      reference: input.reference ?? null,
      receivedOn: input.receivedOn,
    });
    await audit(tx, ctx, client, 'receive', 'payer_payment', id, {
      invoice: invoice.number,
      amount: input.amount,
      currency: invoice.currency,
    });
    return { id };
  });
}

/** A payment recorded by mistake is corrected by the opposite entry, never changed. */
export async function reversePayerPayment(
  ctx: RequestContext,
  input: { paymentId: string; reason: string },
  client: Client,
) {
  return write(ctx, 'payer_invoice:record_payment', async (tx) => {
    const [found] = await tx
      .select({ payerInvoiceId: schema.payerPayment.payerInvoiceId })
      .from(schema.payerPayment)
      .where(eq(schema.payerPayment.id, input.paymentId));
    if (!found) throw new AppError('NOT_FOUND', 404);
    const { payments } = await lockedInvoice(tx, found.payerInvoiceId);
    const payment = payments.find((p) => p.id === input.paymentId);
    if (!payment) throw new AppError('NOT_FOUND', 404);
    if (payment.reversesId || payments.some((p) => p.reversesId === payment.id)) {
      throw new AppError('CONV_PAYMENT_REVERSED', 409);
    }
    const id = uuidv7();
    await tx.insert(schema.payerPayment).values({
      id,
      tenantId: ctx.tenantId,
      createdBy: ctx.userId,
      payerInvoiceId: payment.payerInvoiceId,
      amount: -payment.amount,
      currency: payment.currency,
      method: payment.method,
      reference: payment.reference,
      receivedOn: payment.receivedOn,
      reversesId: payment.id,
      reason: input.reason,
    });
    await audit(tx, ctx, client, 'reverse', 'payer_payment', id, {
      reverses: payment.id,
      amount: payment.amount,
    });
    return { id };
  });
}

/** An amount the payer refuses: never more than the line, nor than what is still owed. */
export async function recordRejection(
  ctx: RequestContext,
  input: { lineId: string; amount: number; reason: string },
  client: Client,
) {
  return write(ctx, 'payer_invoice:handle_rejection', async (tx) => {
    const [line] = await tx
      .select()
      .from(schema.payerInvoiceLine)
      .where(eq(schema.payerInvoiceLine.id, input.lineId));
    if (!line) throw new AppError('NOT_FOUND', 404);
    const { invoice, rejections, balance } = await lockedInvoice(tx, line.payerInvoiceId);
    if (invoice.status !== 'sent') throw new AppError('CONV_INVOICE_STATUS', 409);
    const already = rejections
      .filter((r) => r.payerInvoiceLineId === line.id)
      .reduce((s, r) => s + r.amount, 0);
    if (input.amount > line.amount - already || input.amount > balance.remaining) {
      throw new AppError('CONV_REJECTION_TOO_HIGH', 409);
    }
    const id = uuidv7();
    await tx.insert(schema.payerClaimRejection).values({
      id,
      tenantId: ctx.tenantId,
      createdBy: ctx.userId,
      payerInvoiceId: invoice.id,
      payerInvoiceLineId: line.id,
      amount: input.amount,
      currency: invoice.currency,
      reason: input.reason,
    });
    await audit(tx, ctx, client, 'reject', 'payer_claim_rejection', id, {
      invoice: invoice.number,
      amount: input.amount,
    });
    return { id };
  });
}

/** The structure gives up the amount: the payer was right, or it is not worth claiming. */
export async function writeOffRejection(
  ctx: RequestContext,
  input: { rejectionId: string; note: string },
  client: Client,
) {
  await write(ctx, 'payer_invoice:handle_rejection', async (tx) => {
    const [found] = await tx
      .select({ payerInvoiceId: schema.payerClaimRejection.payerInvoiceId })
      .from(schema.payerClaimRejection)
      .where(eq(schema.payerClaimRejection.id, input.rejectionId));
    if (!found) throw new AppError('NOT_FOUND', 404);
    const { rejections } = await lockedInvoice(tx, found.payerInvoiceId);
    const rejection = rejections.find((r) => r.id === input.rejectionId);
    if (
      rejection?.status !== 'open' ||
      (await rebilledIds(tx, found.payerInvoiceId)).has(rejection.id)
    ) {
      throw new AppError('CONV_REJECTION_CLOSED', 409);
    }
    await tx
      .update(schema.payerClaimRejection)
      .set({
        status: 'written_off',
        resolvedAt: new Date(),
        resolvedBy: ctx.userId,
        resolutionNote: input.note,
      })
      .where(eq(schema.payerClaimRejection.id, rejection.id));
    await audit(tx, ctx, client, 'write_off', 'payer_claim_rejection', rejection.id, {
      amount: rejection.amount,
    });
  });
}

/** Corrected rejections billed again on a new invoice, linked to the first one. */
export async function rebillRejections(
  ctx: RequestContext,
  input: {
    payerInvoiceId: string;
    items: { rejectionId: string; amount: number; note: string }[];
  },
  client: Client,
) {
  return write(ctx, 'payer_invoice:handle_rejection', async (tx) => {
    const { invoice, rejections } = await lockedInvoice(tx, input.payerInvoiceId);
    const rebilled = await rebilledIds(tx, invoice.id);
    const lines = await tx
      .select()
      .from(schema.payerInvoiceLine)
      .where(
        inArray(
          schema.payerInvoiceLine.id,
          rejections.map((r) => r.payerInvoiceLineId),
        ),
      );
    const drafts = input.items.map((item) => {
      const rejection = rejections.find((r) => r.id === item.rejectionId);
      const line = lines.find((l) => l.id === rejection?.payerInvoiceLineId);
      if (!rejection || !line) throw new AppError('NOT_FOUND', 404);
      if (rejection.status !== 'open' || rebilled.has(rejection.id)) {
        throw new AppError('CONV_REJECTION_CLOSED', 409);
      }
      if (item.amount > rejection.amount) throw new AppError('CONV_REJECTION_TOO_HIGH', 409);
      return {
        kind: 'rebill' as const,
        sourceKey: line.sourceKey,
        beneficiaryId: line.beneficiaryId,
        memberNumber: line.memberNumber,
        memberName: line.memberName,
        familyNumber: line.familyNumber,
        invoiceLineId: line.invoiceLineId,
        invoiceId: line.invoiceId,
        reference: line.reference,
        voucherNumber: line.voucherNumber,
        code: line.code,
        label: line.label,
        performedOn: line.performedOn,
        quantity: line.quantity,
        amount: item.amount,
        rejectionId: rejection.id,
        note: item.note,
      };
    });
    const now = new Date();
    return insertPayerInvoice(tx, actor(ctx, client), {
      contract: {
        id: invoice.contractId,
        payerId: invoice.payerId,
        currency: invoice.currency,
      },
      kind: 'rebill',
      period: invoice.period,
      rebillOf: invoice.id,
      lines: drafts,
      now,
      year: Number(localDayIn(now, await timeZoneOf(tx, ctx.tenantId)).slice(0, 4)),
    });
  });
}
