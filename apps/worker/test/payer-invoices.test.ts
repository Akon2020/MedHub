import { resolve } from 'node:path';
import { PLAN_B, planRules } from '@medhub/conventions';
import { createDb, schema, withSystem, withTenant, type DbHandle } from '@medhub/db';
import { uuidv7 } from '@medhub/shared';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateDuePayerInvoices, periodToBill } from '../src/payer-invoices';

config({
  path: [resolve(__dirname, '../../../.env.local'), resolve(__dirname, '../../../.env')],
  quiet: true,
});

describe('periodToBill', () => {
  it('is due on the generation day and for three days after', () => {
    expect(periodToBill('2026-11-24', 25)).toBeNull();
    expect(periodToBill('2026-11-25', 25)).toBe('2026-11');
    expect(periodToBill('2026-11-28', 25)).toBe('2026-11');
    expect(periodToBill('2026-11-29', 25)).toBeNull();
  });

  it('keeps the month of the generation day when the catch-up crosses into the next one', () => {
    expect(periodToBill('2026-11-30', 31)).toBe('2026-11');
    expect(periodToBill('2026-12-02', 31)).toBe('2026-11');
  });
});

const url = process.env.TEST_DATABASE_URL;
const tenantId = uuidv7();
let handle: DbHandle;

describe.skipIf(!url)('monthly payer invoices', () => {
  beforeAll(async () => {
    handle = createDb(url as string, 4);
    await withSystem(handle.db, (tx) =>
      tx.insert(schema.tenant).values({
        id: tenantId,
        code: `TST-JOB-${String(Math.floor(Math.random() * 9000) + 1000)}`,
        legalName: 'Structure de test factures',
        displayName: 'Structure de test factures',
        type: 'clinic',
        status: 'active',
      }),
    );
    await withTenant(handle.db, { tenantId, userId: null }, async (tx) => {
      for (const [code, status] of [
        ['ACTIVE', 'active'],
        ['DRAFT', 'draft'],
        ['EMPTY', 'active'],
      ] as const) {
        const contractId = uuidv7();
        await tx.insert(schema.contract).values({
          id: contractId,
          tenantId,
          payerId: uuidv7(),
          code,
          name: code,
          status,
          currency: 'USD',
          validFrom: '2026-01-01',
        });
        if (code === 'EMPTY') continue;
        await tx.insert(schema.contractPlan).values({
          id: uuidv7(),
          tenantId,
          contractId,
          code: 'B',
          version: 1,
          rules: planRules.parse(PLAN_B) as unknown as Record<string, unknown>,
          status: 'published',
        });
        await tx.insert(schema.beneficiary).values({
          id: uuidv7(),
          tenantId,
          contractId,
          planCode: 'B',
          memberNumber: 'AG-01',
          familyNumber: 'AG-01',
          fullName: 'Ilunga Marc',
          role: 'holder',
          validFrom: '2026-01-01',
        });
      }
    });
  });

  afterAll(async () => {
    await handle?.pool.end();
  });

  it('generates once per contract and month, whatever the number of runs', async () => {
    const run = (day: string) =>
      generateDuePayerInvoices(handle.db, { tenantId, now: new Date(`${day}T02:30:00Z`) });
    expect(await run('2026-11-24')).toEqual({ generated: 0, failed: 0 });
    expect(await run('2026-11-25')).toEqual({ generated: 1, failed: 0 });
    expect(await run('2026-11-26')).toEqual({ generated: 0, failed: 0 });
    expect(await run('2026-12-25')).toEqual({ generated: 1, failed: 0 });
    const invoices = await withTenant(handle.db, { tenantId, userId: null }, (tx) =>
      tx.select().from(schema.payerInvoice),
    );
    expect(invoices.map((i) => [i.number, i.period, i.total]).sort()).toEqual([
      ['FT-2026-00001', '2026-11', 7500],
      ['FT-2026-00002', '2026-12', 7500],
    ]);
  });
});
