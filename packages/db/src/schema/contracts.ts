import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appendOnlyColumns, syncColumns, tenantColumns } from '../columns';

/** A third party that pays for patients (docs/modules/conv.md section 2). */
export const payer = pgTable(
  'payer',
  {
    ...tenantColumns(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    contact: jsonb('contact').$type<Record<string, unknown>>().notNull().default({}),
    paymentTermDays: integer('payment_term_days').notNull().default(30),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [
    uniqueIndex('payer_code_uq').on(t.tenantId, t.code),
    check(
      'payer_kind_check',
      sql`${t.kind} in ('company','insurer','mutual','ngo','public_program')`,
    ),
  ],
);

export const contract = pgTable(
  'contract',
  {
    ...tenantColumns(),
    payerId: uuid('payer_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'),
    currency: text('currency').notNull(),
    validFrom: date('valid_from').notNull(),
    validUntil: date('valid_until'),
    /** Day of the month the consolidated payer invoice is generated (25 by default). */
    invoiceDay: integer('invoice_day').notNull().default(25),
    /** Negotiated prices of covered acts; the public list otherwise. */
    priceListId: uuid('price_list_id'),
    terminatedAt: timestamp('terminated_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('contract_code_uq').on(t.tenantId, t.code),
    check('contract_status_check', sql`${t.status} in ('draft','active','suspended','terminated')`),
    check('contract_invoice_day_check', sql`${t.invoiceDay} between 1 and 31`),
  ],
);

/**
 * A plan of a contract, versioned like the configuration: a published
 * version is frozen (guard medhub_config_guard); a change is a new version,
 * and lines already billed keep the version they were evaluated with.
 */
export const contractPlan = pgTable(
  'contract_plan',
  {
    ...tenantColumns(),
    contractId: uuid('contract_id').notNull(),
    code: text('code').notNull(),
    version: integer('version').notNull(),
    rules: jsonb('rules').$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    publishedBy: uuid('published_by'),
  },
  (t) => [
    uniqueIndex('contract_plan_version_uq').on(t.tenantId, t.contractId, t.code, t.version),
    check('contract_plan_status_check', sql`${t.status} in ('draft','published','archived')`),
  ],
);

/** Members covered by a contract: workers and their dependants. */
export const beneficiary = pgTable(
  'beneficiary',
  {
    ...tenantColumns(),
    contractId: uuid('contract_id').notNull(),
    planCode: text('plan_code').notNull(),
    /** Number of the person at the payer (matricule); dependants have their own. */
    memberNumber: text('member_number').notNull(),
    /** Member number of the worker: the family. */
    familyNumber: text('family_number').notNull(),
    fullName: text('full_name').notNull(),
    role: text('role').notNull(),
    birthDate: date('birth_date'),
    validFrom: date('valid_from').notNull(),
    validUntil: date('valid_until'),
    status: text('status').notNull().default('active'),
    isDayLaborer: boolean('is_day_laborer').notNull().default(false),
  },
  (t) => [
    uniqueIndex('beneficiary_member_uq').on(t.tenantId, t.contractId, t.memberNumber),
    index('beneficiary_family_idx').on(t.tenantId, t.contractId, t.familyNumber),
    check('beneficiary_role_check', sql`${t.role} in ('holder','spouse','child','dependent')`),
    check('beneficiary_status_check', sql`${t.status} in ('active','suspended','left')`),
  ],
);

/** Every change of the list, kept: entries, exits, changes, with their source. */
export const beneficiaryMovement = pgTable(
  'beneficiary_movement',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by'),
    beneficiaryId: uuid('beneficiary_id').notNull(),
    kind: text('kind').notNull(),
    effectiveOn: date('effective_on').notNull(),
    source: text('source').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index('beneficiary_movement_idx').on(t.tenantId, t.beneficiaryId),
    check('beneficiary_movement_kind_check', sql`${t.kind} in ('entry','exit','change')`),
  ],
);

/** A patient linked to a beneficiary of a contract (synchronised, offline at the desk). */
export const patientCoverage = pgTable(
  'patient_coverage',
  {
    ...syncColumns(),
    patientId: uuid('patient_id').notNull(),
    contractId: uuid('contract_id').notNull(),
    beneficiaryId: uuid('beneficiary_id').notNull(),
    linkedAt: timestamp('linked_at', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('active'),
    unlinkReason: text('unlink_reason'),
    fieldMeta: jsonb('field_meta')
      .$type<Record<string, { hlc: string; v: number }>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index('patient_coverage_patient_idx').on(t.tenantId, t.patientId),
    check('patient_coverage_status_check', sql`${t.status} in ('active','ended')`),
  ],
);

/** A signed referral voucher (bon d'envoi) presented by the beneficiary. */
export const referralVoucher = pgTable(
  'referral_voucher',
  {
    ...appendOnlyColumns(),
    patientId: uuid('patient_id').notNull(),
    contractId: uuid('contract_id').notNull(),
    beneficiaryId: uuid('beneficiary_id').notNull(),
    number: text('number').notNull(),
    signatory: text('signatory').notNull(),
    issuedOn: date('issued_on').notNull(),
    validUntil: date('valid_until').notNull(),
    encounterId: uuid('encounter_id'),
    registeredAt: timestamp('registered_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('referral_voucher_number_uq').on(t.tenantId, t.contractId, t.number),
    index('referral_voucher_patient_idx').on(t.tenantId, t.patientId),
  ],
);

/**
 * Emergency covered without voucher (service card shown): to regularise with
 * a voucher within the delay of the plan; overdue ones are flagged.
 */
export const coverageException = pgTable(
  'coverage_exception',
  {
    ...syncColumns(),
    patientId: uuid('patient_id').notNull(),
    contractId: uuid('contract_id').notNull(),
    encounterId: uuid('encounter_id'),
    reason: text('reason').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    dueBy: timestamp('due_by', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('open'),
    voucherId: uuid('voucher_id'),
    fieldMeta: jsonb('field_meta')
      .$type<Record<string, { hlc: string; v: number }>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index('coverage_exception_patient_idx').on(t.tenantId, t.patientId),
    index('coverage_exception_due_idx').on(t.tenantId, t.status, t.dueBy),
    check('coverage_exception_status_check', sql`${t.status} in ('open','regularized')`),
  ],
);

/**
 * Prior authorization of an act (docs/modules/conv.md): asked at the cash
 * desk, offline included, and the payer's decision recorded online. A decided
 * request never changes (guard).
 */
export const priorAuthorization = pgTable(
  'prior_authorization',
  {
    ...syncColumns(),
    patientId: uuid('patient_id').notNull(),
    contractId: uuid('contract_id').notNull(),
    beneficiaryId: uuid('beneficiary_id').notNull(),
    serviceItemId: uuid('service_item_id'),
    serviceCode: text('service_code'),
    label: text('label').notNull(),
    currency: text('currency').notNull(),
    amountRequested: bigint('amount_requested', { mode: 'number' }).notNull(),
    reason: text('reason').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'),
    authorizedAmount: bigint('authorized_amount', { mode: 'number' }),
    validUntil: date('valid_until'),
    payerReference: text('payer_reference'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionNote: text('decision_note'),
    fieldMeta: jsonb('field_meta')
      .$type<Record<string, { hlc: string; v: number }>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index('prior_authorization_patient_idx').on(t.tenantId, t.patientId),
    index('prior_authorization_status_idx').on(t.tenantId, t.status, t.requestedAt),
    check(
      'prior_authorization_status_check',
      sql`${t.status} in ('pending','approved','rejected')`,
    ),
    check('prior_authorization_amount_check', sql`${t.amountRequested} > 0`),
  ],
);

/** Guarantee per worker held for a contract: received, then refunded at termination. */
export const guarantee = pgTable(
  'guarantee',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by'),
    contractId: uuid('contract_id').notNull(),
    memberNumber: text('member_number'),
    kind: text('kind').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    method: text('method').notNull(),
    reference: text('reference'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('guarantee_contract_idx').on(t.tenantId, t.contractId),
    check('guarantee_kind_check', sql`${t.kind} in ('receive','refund')`),
    check('guarantee_amount_check', sql`${t.amount} > 0`),
  ],
);

/**
 * Consolidated invoice sent to a payer (docs/modules/conv.md section 5): its
 * content never changes once issued (guard medhub_payer_invoice_guard); only
 * the move to sent, or to voided before it is sent, is allowed.
 */
export const payerInvoice = pgTable(
  'payer_invoice',
  {
    ...tenantColumns(),
    createdBy: uuid('created_by'),
    contractId: uuid('contract_id').notNull(),
    payerId: uuid('payer_id').notNull(),
    number: text('number').notNull(),
    kind: text('kind').notNull(),
    /** Month billed, YYYY-MM. */
    period: text('period').notNull(),
    currency: text('currency').notNull(),
    total: bigint('total', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('issued'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull(),
    rebillOf: uuid('rebill_of'),
    sentOn: date('sent_on'),
    sentBy: uuid('sent_by'),
    dueOn: date('due_on'),
    voidedAt: timestamp('voided_at', { withTimezone: true }),
    voidedBy: uuid('voided_by'),
    voidReason: text('void_reason'),
  },
  (t) => [
    uniqueIndex('payer_invoice_number_uq').on(t.tenantId, t.number),
    uniqueIndex('payer_invoice_period_uq')
      .on(t.tenantId, t.contractId, t.period)
      .where(sql`${t.kind} = 'monthly' and ${t.status} <> 'voided'`),
    check('payer_invoice_kind_check', sql`${t.kind} in ('monthly','rebill')`),
    check('payer_invoice_status_check', sql`${t.status} in ('issued','sent','voided')`),
    check('payer_invoice_total_check', sql`${t.total} >= 0`),
  ],
);

export const payerInvoiceLine = pgTable(
  'payer_invoice_line',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    payerInvoiceId: uuid('payer_invoice_id').notNull(),
    position: integer('position').notNull(),
    kind: text('kind').notNull(),
    /** What is billed (act, case, family and month): never billed twice. */
    sourceKey: text('source_key').notNull(),
    beneficiaryId: uuid('beneficiary_id'),
    memberNumber: text('member_number'),
    memberName: text('member_name'),
    familyNumber: text('family_number'),
    invoiceLineId: uuid('invoice_line_id'),
    invoiceId: uuid('invoice_id'),
    reference: text('reference'),
    voucherNumber: text('voucher_number'),
    code: text('code'),
    label: text('label').notNull(),
    performedOn: date('performed_on'),
    quantity: integer('quantity').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    /** Rejection this line bills again, with the correction made. */
    rejectionId: uuid('rejection_id'),
    note: text('note'),
  },
  (t) => [
    index('payer_invoice_line_invoice_idx').on(t.tenantId, t.payerInvoiceId, t.position),
    index('payer_invoice_line_source_idx').on(t.tenantId, t.sourceKey),
    index('payer_invoice_line_rejection_idx').on(t.tenantId, t.rejectionId),
    check(
      'payer_invoice_line_kind_check',
      sql`${t.kind} in ('package','case','act','day_laborer','adjustment','rebill')`,
    ),
  ],
);

/** An amount the payer refuses on a line: billed again once corrected, or written off. */
export const payerClaimRejection = pgTable(
  'payer_claim_rejection',
  {
    ...tenantColumns(),
    createdBy: uuid('created_by'),
    payerInvoiceId: uuid('payer_invoice_id').notNull(),
    payerInvoiceLineId: uuid('payer_invoice_line_id').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by'),
    resolutionNote: text('resolution_note'),
  },
  (t) => [
    index('payer_claim_rejection_invoice_idx').on(t.tenantId, t.payerInvoiceId),
    index('payer_claim_rejection_line_idx').on(t.tenantId, t.payerInvoiceLineId),
    check('payer_claim_rejection_status_check', sql`${t.status} in ('open','written_off')`),
    check('payer_claim_rejection_amount_check', sql`${t.amount} > 0`),
  ],
);

/** Payment of a payer; a wrong one is corrected by the opposite entry (rule 4). */
export const payerPayment = pgTable(
  'payer_payment',
  {
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by'),
    payerInvoiceId: uuid('payer_invoice_id').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    method: text('method').notNull(),
    reference: text('reference'),
    receivedOn: date('received_on').notNull(),
    reversesId: uuid('reverses_id'),
    reason: text('reason'),
  },
  (t) => [
    index('payer_payment_invoice_idx').on(t.tenantId, t.payerInvoiceId),
    uniqueIndex('payer_payment_reverses_uq').on(t.tenantId, t.reversesId),
    check(
      'payer_payment_amount_check',
      sql`(${t.reversesId} is null and ${t.amount} > 0) or (${t.reversesId} is not null and ${t.amount} < 0)`,
    ),
  ],
);
