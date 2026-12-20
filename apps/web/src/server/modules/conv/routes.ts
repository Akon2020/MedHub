import 'server-only';
import {
  contractInput,
  guaranteeInput,
  payerInput,
  payerInvoiceGenerateInput,
  payerInvoiceSendInput,
  payerInvoiceVoidInput,
  payerPaymentInput,
  payerPaymentReverseInput,
  payerRebillInput,
  payerRejectionInput,
  payerWriteOffInput,
  priorAuthorizationDecisionInput,
} from '@medhub/domain';
import {
  decidePriorAuthorization,
  listGuarantees,
  listPriorAuthorizations,
  recordGuarantee,
} from './authorizations';
import {
  generateInvoice,
  listPayerInvoices,
  payerInvoiceDetail,
  rebillRejections,
  recordPayerPayment,
  recordRejection,
  reversePayerPayment,
  sendPayerInvoice,
  voidPayerInvoice,
  writeOffRejection,
} from './payer-invoices';
import { AppError } from '@medhub/shared';
import { z } from 'zod';
import { clientIp, defineRoute, json } from '../../platform/http';
import {
  conventionsOverview,
  importBeneficiaries,
  listBeneficiaries,
  publishPlan,
  savePayer,
  saveContract,
  savePlanDraft,
  setContractStatus,
} from './service';

export const conventionsRoute = defineRoute({
  route: 'contracts.read',
  handler: async ({ ctx }) => json(await conventionsOverview(ctx)),
});

export const payerSaveRoute = defineRoute({
  route: 'payers.save',
  schema: payerInput,
  handler: async ({ request, body, ctx }) =>
    json(await savePayer(ctx, body, { ip: clientIp(request) })),
});

export const contractSaveRoute = defineRoute({
  route: 'contracts.save',
  schema: contractInput,
  handler: async ({ request, body, ctx }) =>
    json(await saveContract(ctx, body, { ip: clientIp(request) })),
});

export const contractStatusRoute = defineRoute({
  route: 'contracts.status',
  schema: z.object({ id: z.uuid(), status: z.enum(['active', 'suspended', 'terminated']) }),
  handler: async ({ request, body, ctx }) => {
    await setContractStatus(ctx, body, { ip: clientIp(request) });
    return json({ ok: true });
  },
});

export const planDraftRoute = defineRoute({
  route: 'contract_plans.save_draft',
  schema: z.object({ contractId: z.uuid(), rules: z.unknown() }),
  handler: async ({ request, body, ctx }) =>
    json(await savePlanDraft(ctx, body, { ip: clientIp(request) })),
});

export const planPublishRoute = defineRoute({
  route: 'contract_plans.publish',
  schema: z.object({ contractId: z.uuid(), code: z.string().min(1).max(10) }),
  handler: async ({ request, body, ctx }) =>
    json(await publishPlan(ctx, body, { ip: clientIp(request) })),
});

export const beneficiariesRoute = defineRoute({
  route: 'beneficiaries.read',
  handler: async ({ request, ctx }) => {
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get('contract'));
    if (!id.success) throw new AppError('VALIDATION_FAILED', 400);
    return json(await listBeneficiaries(ctx, id.data));
  },
});

export const beneficiaryImportRoute = defineRoute({
  route: 'beneficiaries.import',
  schema: z.object({
    contractId: z.uuid(),
    csv: z.string().max(5_000_000),
    apply: z.boolean().default(false),
    completeList: z.boolean().default(false),
    effectiveOn: z.iso.date(),
  }),
  handler: async ({ request, body, ctx }) =>
    json(await importBeneficiaries(ctx, body, { ip: clientIp(request) })),
});

export const priorAuthorizationsRoute = defineRoute({
  route: 'prior_authorizations.read',
  handler: async ({ ctx }) => json(await listPriorAuthorizations(ctx)),
});

export const priorAuthorizationDecideRoute = defineRoute({
  route: 'prior_authorizations.decide',
  schema: priorAuthorizationDecisionInput,
  handler: async ({ request, body, ctx }) => {
    await decidePriorAuthorization(ctx, body, { ip: clientIp(request) });
    return json({ ok: true });
  },
});

export const guaranteesRoute = defineRoute({
  route: 'guarantees.read',
  handler: async ({ request, ctx }) => {
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get('contract'));
    if (!id.success) throw new AppError('VALIDATION_FAILED', 400);
    return json(await listGuarantees(ctx, id.data));
  },
});

export const guaranteeRecordRoute = defineRoute({
  route: 'guarantees.record',
  schema: guaranteeInput,
  handler: async ({ request, body, ctx }) =>
    json(await recordGuarantee(ctx, body, { ip: clientIp(request) })),
});

export const payerInvoicesRoute = defineRoute({
  route: 'payer_invoices.read',
  handler: async ({ request, ctx }) => {
    const id = new URL(request.url).searchParams.get('id');
    if (id === null) return json(await listPayerInvoices(ctx));
    if (!z.uuid().safeParse(id).success) throw new AppError('VALIDATION_FAILED', 400);
    return json(await payerInvoiceDetail(ctx, id));
  },
});

export const payerInvoiceGenerateRoute = defineRoute({
  route: 'payer_invoices.generate',
  schema: payerInvoiceGenerateInput,
  handler: async ({ request, body, ctx }) =>
    json(await generateInvoice(ctx, body, { ip: clientIp(request) })),
});

export const payerInvoiceSendRoute = defineRoute({
  route: 'payer_invoices.send',
  schema: payerInvoiceSendInput,
  handler: async ({ request, body, ctx }) => {
    await sendPayerInvoice(ctx, body, { ip: clientIp(request) });
    return json({ ok: true });
  },
});

export const payerInvoiceVoidRoute = defineRoute({
  route: 'payer_invoices.void',
  schema: payerInvoiceVoidInput,
  handler: async ({ request, body, ctx }) => {
    await voidPayerInvoice(ctx, body, { ip: clientIp(request) });
    return json({ ok: true });
  },
});

export const payerInvoiceRebillRoute = defineRoute({
  route: 'payer_invoices.rebill',
  schema: payerRebillInput,
  handler: async ({ request, body, ctx }) =>
    json(await rebillRejections(ctx, body, { ip: clientIp(request) })),
});

export const payerPaymentRoute = defineRoute({
  route: 'payer_payments.record',
  schema: payerPaymentInput,
  handler: async ({ request, body, ctx }) =>
    json(await recordPayerPayment(ctx, body, { ip: clientIp(request) })),
});

export const payerPaymentReverseRoute = defineRoute({
  route: 'payer_payments.reverse',
  schema: payerPaymentReverseInput,
  handler: async ({ request, body, ctx }) =>
    json(await reversePayerPayment(ctx, body, { ip: clientIp(request) })),
});

export const payerRejectionRoute = defineRoute({
  route: 'payer_claim_rejections.record',
  schema: payerRejectionInput,
  handler: async ({ request, body, ctx }) =>
    json(await recordRejection(ctx, body, { ip: clientIp(request) })),
});

export const payerWriteOffRoute = defineRoute({
  route: 'payer_claim_rejections.write_off',
  schema: payerWriteOffInput,
  handler: async ({ request, body, ctx }) => {
    await writeOffRejection(ctx, body, { ip: clientIp(request) });
    return json({ ok: true });
  },
});
