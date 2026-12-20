import { resolve } from 'node:path';
import { PLAN_B } from '@medhub/conventions';
import {
  createDb,
  generatePayerInvoice,
  schema,
  withSystem,
  withTenant,
  type DbHandle,
} from '@medhub/db';
import { ManualClock, toIso, uuidv7 } from '@medhub/shared';
import { SyncClient, type SyncTransport } from '@medhub/sync/client';
import { processPush } from '@medhub/sync/server';
import { MemoryClientStore } from '@medhub/sync/testing';
import { config } from 'dotenv';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pgSyncStore } from '@/server/modules/sync';

config({
  path: [resolve(__dirname, '../../../../.env.local'), resolve(__dirname, '../../../../.env')],
  quiet: true,
});

const url = process.env.TEST_DATABASE_URL;
const tenantId = uuidv7();
const userId = uuidv7();
const PERMISSIONS = [
  'patient:create',
  'patient:read',
  'contract:read',
  'contract:create',
  'contract:update',
  'contract:activate',
  'beneficiary:read',
  'beneficiary:import',
  'invoice:read',
  'invoice:create',
  'invoice:add_line',
  'invoice:finalize',
  'payer_invoice:read',
  'payer_invoice:generate',
  'payer_invoice:send',
  'payer_invoice:record_payment',
  'payer_invoice:handle_rejection',
  'invoice:void',
  'approval:decide',
];

let handle: DbHandle;
type Conv = typeof import('@/server/modules/conv/service');
type Payer = typeof import('@/server/modules/conv/payer-invoices');
let conv: Conv;
let payer: Payer;
const ctx = () => ({
  tenantId,
  userId,
  sessionId: uuidv7(),
  deviceId: null,
  mfaVerifiedAt: new Date(),
});
const client = { ip: null };
const tenantTx = <T>(fn: Parameters<typeof withTenant<T>>[2]) =>
  withTenant(handle.db, { tenantId, userId: null }, fn);

function workstation() {
  const deviceId = uuidv7();
  const permissions = new Set(PERMISSIONS);
  const store = pgSyncStore(handle.db, { tenantId, userId, deviceId });
  const syncCtx = {
    tenantId,
    userId,
    deviceId,
    permissions,
    devicePublicKey: null,
    serverTime: () => new Date().toISOString(),
  };
  const transport: SyncTransport = {
    push: async (req) =>
      JSON.parse(
        JSON.stringify(await processPush(store, syncCtx, JSON.parse(JSON.stringify(req)))),
      ),
    pull: async () => ({ changes: [], nextCursor: 0, hasMore: false, serverTime: toIso(0) }),
  };
  return new SyncClient({
    store: new MemoryClientStore(),
    transport,
    clock: new ManualClock(Date.now()),
    identity: { tenantId, siteId: null, userId, deviceId },
    sign: (op) => ({ ...op, signature: '' }),
    permissions,
  });
}

describe.skipIf(!url)('payer invoices against PostgreSQL', () => {
  let contractId = '';
  let draftContractId = '';
  let memberId = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.MEDHUB_FIELD_MASTER_KEY ??= Buffer.alloc(32, 19).toString('base64');
    process.env.MEDHUB_SESSION_SECRET ??= 'integration-test-session-secret-000000000';
    conv = await import('@/server/modules/conv/service');
    payer = await import('@/server/modules/conv/payer-invoices');
    handle = createDb(url as string, 4);
    await withSystem(handle.db, (tx) =>
      tx.insert(schema.tenant).values({
        id: tenantId,
        code: `TST-FTP-${String(Math.floor(Math.random() * 9000) + 1000)}`,
        legalName: 'Structure de test factures',
        displayName: 'Structure de test factures',
        type: 'clinic',
        status: 'active',
      }),
    );
    await tenantTx(async (tx) => {
      const roleId = uuidv7();
      await tx.insert(schema.role).values({ id: roleId, tenantId, code: 'dir', name: 'Direction' });
      await tx
        .insert(schema.rolePermission)
        .values(PERMISSIONS.map((permissionKey) => ({ tenantId, roleId, permissionKey })));
      await tx.insert(schema.userAccount).values({
        id: userId,
        tenantId,
        username: 'dir',
        displayName: 'Direction',
        passwordHash: 'x',
      });
      await tx.insert(schema.userRole).values({ id: uuidv7(), tenantId, userId, roleId });
    });
    const { id: payerId } = await conv.savePayer(
      ctx(),
      {
        code: 'ENT',
        name: 'Entreprise Test',
        kind: 'company',
        contact: {},
        paymentTermDays: 30,
        isActive: true,
      },
      client,
    );
    const agreement = (code: string) =>
      conv.saveContract(
        ctx(),
        { payerId, code, name: code, currency: 'USD', validFrom: '2026-01-01', invoiceDay: 25 },
        client,
      );
    ({ id: contractId } = await agreement('ENT-FT'));
    ({ id: draftContractId } = await agreement('ENT-FT-DRAFT'));
    await conv.savePlanDraft(ctx(), { contractId, rules: PLAN_B }, client);
    await conv.publishPlan(ctx(), { contractId, code: 'B' }, client);
    await conv.setContractStatus(ctx(), { id: contractId, status: 'active' }, client);
    await conv.importBeneficiaries(
      ctx(),
      {
        contractId,
        csv: 'matricule;nom;plan;debut\nAG-01;Ilunga Marc;B;2026-01-01',
        apply: true,
        completeList: false,
        effectiveOn: '2026-11-01',
      },
      client,
    );
    memberId = (await conv.listBeneficiaries(ctx(), contractId))[0]!.id;
  });

  afterAll(async () => {
    await handle?.pool.end();
  });

  const month = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);

  async function coveredInvoice(mrn: string, lines: { payerShare: number; coverage: object }[]) {
    const d = workstation();
    const { entityId: patientId } = await d.dispatch('patient.register', {
      mrn,
      familyName: 'Ilunga',
      sex: 'M',
    });
    await d.dispatch('patient_coverage.link', {
      patientId,
      contractId,
      beneficiaryId: memberId,
      linkedAt: new Date().toISOString(),
    });
    const invoice = await d.dispatch('invoice.open', {
      patientId,
      currency: 'USD',
      number: `FAC-${mrn}`,
      openedAt: new Date().toISOString(),
    });
    const ids: string[] = [];
    for (const l of lines) {
      const { entityId } = await d.dispatch(
        'invoice.add_line',
        {
          invoiceId: invoice.entityId,
          patientId,
          code: 'SCANNER',
          label: 'Scanner',
          category: 'imaging',
          quantity: 1,
          unitPrice: 15000,
          currency: 'USD',
          performedAt: new Date().toISOString(),
          contractId,
          beneficiaryId: memberId,
          payerShare: l.payerShare,
          coverage: l.coverage as Record<string, unknown>,
        },
        { dependsOn: [invoice.opId] },
      );
      ids.push(entityId);
    }
    const finalize = () =>
      d.dispatch(
        'invoice.finalize',
        { status: 'finalized', finalizedAt: new Date().toISOString() },
        { entityId: invoice.entityId },
      );
    return { d, patientId, invoiceId: invoice.entityId, lineIds: ids, finalize };
  }
  const perAct = { decision: 'covered', billing: 'per_act', ruleVersion: 'x@1', reasons: [] };
  const generate = () => payer.generateInvoice(ctx(), { contractId, period: month }, client);
  const linesOf = async (id: string) => (await payer.payerInvoiceDetail(ctx(), id)).lines;

  it('follows a month: generation, voiding, sending, rejection, rebilling, payments', async () => {
    const visit = await coveredInvoice('TST-FT-1', [
      { payerShare: 12000, coverage: perAct },
      { payerShare: 1000, coverage: { ...perAct, billing: 'package' } },
    ]);
    await visit.d.sync();

    // The patient invoice is still open: its act waits for the next invoice.
    const early = await generate();
    expect(early).toMatchObject({ total: 7500, lines: 1, waiting: 1 });
    expect(early.number).toMatch(/^FT-\d{4}-00001$/);
    await expect(generate()).rejects.toMatchObject({ code: 'CONV_PERIOD_ALREADY_BILLED' });

    // Voided before it is sent: everything can be billed again.
    await payer.voidPayerInvoice(ctx(), { id: early.id, reason: 'Générée trop tôt' }, client);
    await visit.finalize();
    await visit.d.sync();
    const invoice = await generate();
    expect(invoice).toMatchObject({ total: 19500, lines: 2, waiting: 0 });
    const act = (await linesOf(invoice.id)).find((l) => l.kind === 'act')!;
    expect(act).toMatchObject({ amount: 12000, memberNumber: 'AG-01' });

    const pay = (amount: number, id = invoice.id) =>
      payer.recordPayerPayment(
        ctx(),
        { payerInvoiceId: id, amount, method: 'transfer', receivedOn: today },
        client,
      );
    await expect(pay(100)).rejects.toMatchObject({ code: 'CONV_INVOICE_STATUS' });
    await expect(
      payer.sendPayerInvoice(ctx(), { id: invoice.id, sentOn: '2999-01-01' }, client),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await payer.sendPayerInvoice(ctx(), { id: invoice.id, sentOn: today }, client);
    await expect(
      payer.voidPayerInvoice(ctx(), { id: invoice.id, reason: 'Trop tard' }, client),
    ).rejects.toMatchObject({ code: 'CONV_INVOICE_STATUS' });

    const reject = (amount: number) =>
      payer.recordRejection(ctx(), { lineId: act.id, amount, reason: 'Accord non joint' }, client);
    await expect(reject(12001)).rejects.toMatchObject({ code: 'CONV_REJECTION_TOO_HIGH' });
    const { id: first } = await reject(5000);
    const { id: second } = await reject(2000);
    await expect(reject(5001)).rejects.toMatchObject({ code: 'CONV_REJECTION_TOO_HIGH' });

    const item = { rejectionId: first, amount: 4500, note: 'Accord joint, montant corrigé' };
    const rebilled = await payer.rebillRejections(
      ctx(),
      { payerInvoiceId: invoice.id, items: [item] },
      client,
    );
    expect(rebilled.total).toBe(4500);
    await expect(
      payer.rebillRejections(ctx(), { payerInvoiceId: invoice.id, items: [item] }, client),
    ).rejects.toMatchObject({ code: 'CONV_REJECTION_CLOSED' });
    await expect(
      payer.writeOffRejection(ctx(), { rejectionId: first, note: 'Abandon' }, client),
    ).rejects.toMatchObject({ code: 'CONV_REJECTION_CLOSED' });
    await payer.writeOffRejection(ctx(), { rejectionId: second, note: 'Hors contrat' }, client);

    // 19500 billed, 7000 rejected: 12500 owed, paid in two parts after one mistake.
    await expect(pay(12501)).rejects.toMatchObject({ code: 'CONV_PAYMENT_TOO_HIGH' });
    const { id: wrong } = await pay(12500);
    await payer.reversePayerPayment(ctx(), { paymentId: wrong, reason: 'Autre facture' }, client);
    await expect(
      payer.reversePayerPayment(ctx(), { paymentId: wrong, reason: 'Encore' }, client),
    ).rejects.toMatchObject({ code: 'CONV_PAYMENT_REVERSED' });
    await pay(10000);
    expect((await payer.payerInvoiceDetail(ctx(), invoice.id)).balance).toMatchObject({
      rejected: 7000,
      paid: 10000,
      remaining: 2500,
      state: 'partial',
    });
    await pay(2500);
    await payer.sendPayerInvoice(ctx(), { id: rebilled.id, sentOn: today }, client);

    const position = (await payer.listPayerInvoices(ctx())).contracts.find(
      (c) => c.id === contractId,
    );
    expect(position).toMatchObject({ outstanding: 4500, overdue: 0, disputed: 0, averageDays: 0 });
  });

  it('never bills the same payment twice when two users act at once', async () => {
    const list = await payer.listPayerInvoices(ctx());
    const rebill = list.invoices.find((i) => i.kind === 'rebill')!;
    const pay = () =>
      payer.recordPayerPayment(
        ctx(),
        { payerInvoiceId: rebill.id, amount: 4500, method: 'cash', receivedOn: today },
        client,
      );
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('takes back, month after month, an act whose patient invoice was cancelled', async () => {
    await tenantTx((tx) =>
      tx
        .update(schema.invoice)
        .set({ status: 'voided' })
        .where(eq(schema.invoice.number, 'FAC-TST-FT-1')),
    );
    const after = (months: number) => {
      const d = new Date(`${month}-15T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + months);
      return tenantTx((tx) =>
        generatePayerInvoice(
          tx,
          { tenantId, userId },
          {
            contractId,
            period: d.toISOString().slice(0, 7),
            timeZone: 'Africa/Kinshasa',
            now: d,
          },
        ),
      );
    };
    // Still billed for the act: 12000 - 7000 rejected + 4500 billed again = 9500.
    expect((await after(1)).total).toBe(0);
    expect((await after(2)).total).toBe(2 * 7500 - 9500);
    expect((await after(3)).total).toBe(7500);
  });

  it('refuses in the database any change of an issued invoice, a line or a payment', async () => {
    const attempts = [
      sql`update payer_invoice set total = 1 where contract_id = ${contractId}`,
      sql`update payer_invoice set status = 'issued' where contract_id = ${contractId}`,
      sql`update payer_invoice_line set amount = 1`,
      sql`update payer_payment set amount = 1`,
      sql`delete from payer_payment`,
      sql`update payer_claim_rejection set amount = 1`,
    ];
    for (const attempt of attempts) {
      await expect(tenantTx((tx) => tx.execute(attempt))).rejects.toThrow();
    }
  });

  it('asks for the permission and a fresh second factor', async () => {
    const input = { contractId, period: month };
    await expect(
      payer.generateInvoice({ ...ctx(), mfaVerifiedAt: null }, input, client),
    ).rejects.toMatchObject({ code: 'AUTH_STEP_UP_REQUIRED' });
    await expect(
      payer.generateInvoice({ ...ctx(), userId: uuidv7() }, input, client),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      payer.generateInvoice(ctx(), { contractId, period: '2999-01' }, client),
    ).rejects.toMatchObject({ code: 'CONV_PERIOD_FUTURE' });
    await expect(
      payer.generateInvoice(ctx(), { contractId: draftContractId, period: month }, client),
    ).rejects.toMatchObject({ code: 'CONV_CONTRACT_NOT_ACTIVE' });
  });
});
