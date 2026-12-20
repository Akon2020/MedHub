import { isGenerationDay } from '@medhub/conventions';
import {
  generatePayerInvoice,
  localDayIn,
  schema,
  withSystem,
  withTenant,
  type Db,
} from '@medhub/db';
import { addDays } from '@medhub/domain';
import { isAppError } from '@medhub/shared';
import { and, eq, inArray } from 'drizzle-orm';

/** A server down on the generation day catches up during the next days. */
const CATCH_UP_DAYS = 3;

/** The month to bill when one of the last days was the generation day of the contract. */
export function periodToBill(today: string, invoiceDay: number): string | null {
  for (let back = 0; back <= CATCH_UP_DAYS; back += 1) {
    const day = addDays(today, -back);
    if (isGenerationDay(day, invoiceDay)) return day.slice(0, 7);
  }
  return null;
}

/**
 * Generates the invoices due today, contract by contract: one failure never
 * stops the others. A month that already has an invoice, even voided by a
 * user, is left to the user.
 */
export async function generateDuePayerInvoices(
  db: Db,
  options: { now?: Date; tenantId?: string; log?: (message: string) => void } = {},
): Promise<{ generated: number; failed: number }> {
  const now = options.now ?? new Date();
  const tenants = await withSystem(db, (tx) =>
    tx
      .select({ id: schema.tenant.id, timeZone: schema.tenant.timezone })
      .from(schema.tenant)
      .where(options.tenantId ? eq(schema.tenant.id, options.tenantId) : undefined),
  );
  let generated = 0;
  let failed = 0;
  for (const tenant of tenants) {
    const scope = { tenantId: tenant.id, userId: null };
    const contracts = await withTenant(db, scope, (tx) =>
      tx
        .select({ id: schema.contract.id, invoiceDay: schema.contract.invoiceDay })
        .from(schema.contract)
        .where(inArray(schema.contract.status, ['active', 'suspended'])),
    );
    for (const contract of contracts) {
      const period = periodToBill(localDayIn(now, tenant.timeZone), contract.invoiceDay);
      if (!period) continue;
      try {
        generated += await withTenant(db, scope, async (tx) => {
          const [existing] = await tx
            .select({ id: schema.payerInvoice.id })
            .from(schema.payerInvoice)
            .where(
              and(
                eq(schema.payerInvoice.contractId, contract.id),
                eq(schema.payerInvoice.period, period),
                eq(schema.payerInvoice.kind, 'monthly'),
              ),
            )
            .limit(1);
          if (existing) return 0;
          await generatePayerInvoice(
            tx,
            { tenantId: tenant.id, userId: null },
            { contractId: contract.id, period, timeZone: tenant.timeZone, now },
          );
          return 1;
        });
      } catch (error) {
        if (isAppError(error) && error.code === 'CONV_NOTHING_TO_BILL') continue;
        failed += 1;
        const code = error instanceof Error ? error.message.slice(0, 200) : 'UNKNOWN';
        options.log?.(`payer invoice of contract ${contract.id} (${period}) failed: ${code}`);
      }
    }
  }
  return { generated, failed };
}
