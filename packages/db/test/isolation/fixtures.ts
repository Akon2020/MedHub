import { uuidv7 } from '@medhub/shared';
import type { Tx } from '../../src/client';
import { appendAudit } from '../../src/audit';
import {
  allergy,
  appointment,
  clinicalEvent,
  clinicalNote,
  appointmentType,
  breakGlassEvent,
  changeLog,
  choiceItem,
  choiceList,
  configEntry,
  dataAccessLog,
  department,
  device,
  devicePatient,
  diagnosis,
  diagnosisCatalogItem,
  drug,
  approvalRequest,
  beneficiary,
  beneficiaryMovement,
  contract,
  contractPlan,
  coverageException,
  guarantee,
  payerClaimRejection,
  payerInvoice,
  payerInvoiceLine,
  payerPayment,
  priorAuthorization,
  patientCoverage,
  payer,
  referralVoucher,
  approvalThreshold,
  billingRule,
  creditNote,
  discountGrant,
  cashSession,
  exchangeRate,
  invoice,
  invoiceLine,
  price,
  priceList,
  serviceItem,
  tax,
  tenantCurrency,
  drugInteractionRule,
  formDefinition,
  medicationReconciliation,
  medicationStatement,
  payment,
  prescription,
  prescriptionItem,
  formResponse,
  formVersion,
  encounter,
  medicalHistory,
  duplicateCandidate,
  mfaRecoveryCode,
  numberSeries,
  opLog,
  patient,
  patientFavorite,
  patientFieldHistory,
  patientMerge,
  problem,
  program,
  programEnrollment,
  queue,
  queueTicket,
  role,
  rolePermission,
  scheduleException,
  scheduleTemplate,
  session,
  site,
  stockMovement,
  syncConflict,
  syncScopeRule,
  triage,
  userAccount,
  userRole,
  vitalSign,
  vitalSignDefinition,
} from '../../src/schema';

/**
 * One factory per tenant table. The isolation suite fails if a table with a
 * tenant_id column has no factory here, so a new table cannot skip the test.
 */
export const FACTORIES: Record<string, (tx: Tx, tenantId: string) => Promise<void>> = {
  site: async (tx, tenantId) => {
    await tx.insert(site).values({ id: uuidv7(), tenantId, code: 'KIN', name: 'Site test' });
  },
  config_entry: async (tx, tenantId) => {
    await tx.insert(configEntry).values({
      id: uuidv7(),
      tenantId,
      domain: 'security',
      key: 'security.auto_lock_minutes',
      version: 1,
      value: 5,
    });
  },
  choice_list: async (tx, tenantId) => {
    await tx
      .insert(choiceList)
      .values({ id: uuidv7(), tenantId, code: 'ARRIVEE', nameFr: "Mode d'arrivée" });
  },
  choice_item: async (tx, tenantId) => {
    await tx.insert(choiceItem).values({
      id: uuidv7(),
      tenantId,
      listId: uuidv7(),
      code: 'PIED',
      labelFr: 'À pied',
    });
  },
  department: async (tx, tenantId) => {
    await tx.insert(department).values({
      id: uuidv7(),
      tenantId,
      siteId: uuidv7(),
      code: 'CONS',
      name: 'Consultations',
      kind: 'clinical',
    });
  },
  duplicate_candidate: async (tx, tenantId) => {
    await tx.insert(duplicateCandidate).values({
      id: uuidv7(),
      tenantId,
      patientAId: '00000000-0000-7000-8000-000000000001',
      patientBId: '00000000-0000-7000-8000-000000000002',
      score: 95,
    });
  },
  device: async (tx, tenantId) => {
    await tx.insert(device).values({
      id: uuidv7(),
      tenantId,
      userId: uuidv7(),
      deviceCode: 'AA',
      name: 'Poste test',
      kind: 'desktop',
      publicKey: 'test',
    });
  },
  device_patient: async (tx, tenantId) => {
    await tx.insert(devicePatient).values({
      id: uuidv7(),
      tenantId,
      deviceId: uuidv7(),
      patientId: uuidv7(),
    });
  },
  patient_favorite: async (tx, tenantId) => {
    await tx.insert(patientFavorite).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      userId: uuidv7(),
      active: true,
      at: new Date(),
    });
  },
  sync_scope_rule: async (tx, tenantId) => {
    await tx.insert(syncScopeRule).values({
      id: uuidv7(),
      tenantId,
      entity: 'patient',
      rule: { mode: 'scoped', recentDays: 30 },
    });
  },
  encounter: async (tx, tenantId) => {
    await tx.insert(encounter).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      kind: 'outpatient',
      status: 'arrived',
      visitNumber: `KIN-AA-2026-${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`,
      startedAt: new Date(),
    });
  },
  queue_ticket: async (tx, tenantId) => {
    await tx.insert(queueTicket).values({
      id: uuidv7(),
      tenantId,
      queueId: uuidv7(),
      patientId: uuidv7(),
      number: 'C-AA-001',
      priority: 'normal',
      status: 'waiting',
      issuedAt: new Date(),
    });
  },
  triage: async (tx, tenantId) => {
    await tx.insert(triage).values({
      id: uuidv7(),
      tenantId,
      encounterId: uuidv7(),
      patientId: uuidv7(),
      priority: 'normal',
      chiefComplaint: 'Fièvre',
      triagedAt: new Date(),
    });
  },
  appointment: async (tx, tenantId) => {
    await tx.insert(appointment).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      resourceKind: 'practitioner',
      resourceId: uuidv7(),
      startsAt: new Date('2026-12-01T08:00:00Z'),
      endsAt: new Date('2026-12-01T08:15:00Z'),
      status: 'booked',
    });
  },
  allergy: async (tx, tenantId) => {
    await tx.insert(allergy).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      notedAt: new Date(),
      substance: 'Amoxicilline',
      severity: 'severe',
    });
  },
  medical_history: async (tx, tenantId) => {
    await tx.insert(medicalHistory).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      notedAt: new Date(),
      category: 'surgical',
      label: 'Appendicectomie',
    });
  },
  problem: async (tx, tenantId) => {
    await tx.insert(problem).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      notedAt: new Date(),
      label: 'Hypertension',
    });
  },
  clinical_event: async (tx, tenantId) => {
    await tx.insert(clinicalEvent).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      kind: 'problem',
      refTable: 'problem',
      refId: uuidv7(),
      occurredAt: new Date(),
    });
  },
  vital_sign_definition: async (tx, tenantId) => {
    await tx.insert(vitalSignDefinition).values({
      id: uuidv7(),
      tenantId,
      code: 'pulse',
      plausibleMin: 20,
      plausibleMax: 250,
    });
  },
  break_glass_event: async (tx, tenantId) => {
    await tx.insert(breakGlassEvent).values({
      id: uuidv7(),
      tenantId,
      userId: uuidv7(),
      patientId: uuidv7(),
      reasonCode: 'life_threatening',
      reasonText: 'Urgence vitale',
      startedAt: new Date(),
      endsAt: new Date(Date.now() + 3_600_000),
    });
  },
  program: async (tx, tenantId) => {
    await tx.insert(program).values({
      id: uuidv7(),
      tenantId,
      code: 'HTA',
      name: 'Hypertension',
      followUpIntervalDays: 30,
    });
  },
  program_enrollment: async (tx, tenantId) => {
    await tx.insert(programEnrollment).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      programId: uuidv7(),
      enrolledAt: new Date(),
    });
  },
  clinical_note: async (tx, tenantId) => {
    await tx.insert(clinicalNote).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      kind: 'consultation',
      sections: { complaint: 'Fièvre' },
      signedAt: new Date(),
    });
  },
  diagnosis: async (tx, tenantId) => {
    await tx.insert(diagnosis).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      codeSystem: 'local',
      label: 'Paludisme simple',
      certainty: 'suspected',
      diagnosedAt: new Date(),
    });
  },
  prior_authorization: async (tx, tenantId) => {
    await tx.insert(priorAuthorization).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      contractId: uuidv7(),
      beneficiaryId: uuidv7(),
      label: 'Scanner',
      currency: 'USD',
      amountRequested: 15000,
      reason: 'Demande de test',
      requestedAt: new Date(),
    });
  },
  payer_invoice: async (tx, tenantId) => {
    await tx.insert(payerInvoice).values({
      id: uuidv7(),
      tenantId,
      contractId: uuidv7(),
      payerId: uuidv7(),
      number: `FT-${uuidv7().slice(-10)}`,
      kind: 'monthly',
      period: '2026-11',
      currency: 'USD',
      total: 7500,
      issuedAt: new Date(),
    });
  },
  payer_invoice_line: async (tx, tenantId) => {
    await tx.insert(payerInvoiceLine).values({
      id: uuidv7(),
      tenantId,
      payerInvoiceId: uuidv7(),
      position: 1,
      kind: 'package',
      sourceKey: `package:${uuidv7()}:2026-11`,
      label: 'Forfait',
      quantity: 1,
      amount: 7500,
    });
  },
  payer_claim_rejection: async (tx, tenantId) => {
    await tx.insert(payerClaimRejection).values({
      id: uuidv7(),
      tenantId,
      payerInvoiceId: uuidv7(),
      payerInvoiceLineId: uuidv7(),
      amount: 1000,
      currency: 'USD',
      reason: 'Rejet de test',
    });
  },
  payer_payment: async (tx, tenantId) => {
    await tx.insert(payerPayment).values({
      id: uuidv7(),
      tenantId,
      payerInvoiceId: uuidv7(),
      amount: 7500,
      currency: 'USD',
      method: 'transfer',
      receivedOn: '2026-12-01',
    });
  },
  guarantee: async (tx, tenantId) => {
    await tx.insert(guarantee).values({
      id: uuidv7(),
      tenantId,
      contractId: uuidv7(),
      kind: 'receive',
      amount: 7500,
      currency: 'USD',
      method: 'transfer',
      recordedAt: new Date(),
    });
  },
  referral_voucher: async (tx, tenantId) => {
    await tx.insert(referralVoucher).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      contractId: uuidv7(),
      beneficiaryId: uuidv7(),
      number: `BE-${uuidv7().slice(-8)}`,
      signatory: 'Signataire de test',
      issuedOn: '2026-11-01',
      validUntil: '2026-11-30',
      registeredAt: new Date(),
    });
  },
  coverage_exception: async (tx, tenantId) => {
    await tx.insert(coverageException).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      contractId: uuidv7(),
      reason: 'Urgence de test',
      recordedAt: new Date(),
      dueBy: new Date(),
    });
  },
  payer: async (tx, tenantId) => {
    await tx
      .insert(payer)
      .values({ id: uuidv7(), tenantId, code: 'P', name: 'Tiers de test', kind: 'company' });
  },
  contract: async (tx, tenantId) => {
    await tx.insert(contract).values({
      id: uuidv7(),
      tenantId,
      payerId: uuidv7(),
      code: 'C',
      name: 'Convention de test',
      currency: 'USD',
      validFrom: '2026-01-01',
    });
  },
  contract_plan: async (tx, tenantId) => {
    await tx.insert(contractPlan).values({
      id: uuidv7(),
      tenantId,
      contractId: uuidv7(),
      code: 'A',
      version: 1,
      rules: { code: 'A' },
    });
  },
  beneficiary: async (tx, tenantId) => {
    await tx.insert(beneficiary).values({
      id: uuidv7(),
      tenantId,
      contractId: uuidv7(),
      planCode: 'A',
      memberNumber: 'M1',
      familyNumber: 'M1',
      fullName: 'Agent de test',
      role: 'holder',
      validFrom: '2026-01-01',
    });
  },
  beneficiary_movement: async (tx, tenantId) => {
    await tx.insert(beneficiaryMovement).values({
      id: uuidv7(),
      tenantId,
      beneficiaryId: uuidv7(),
      kind: 'entry',
      effectiveOn: '2026-01-01',
      source: 'manual',
    });
  },
  patient_coverage: async (tx, tenantId) => {
    await tx.insert(patientCoverage).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      contractId: uuidv7(),
      beneficiaryId: uuidv7(),
      linkedAt: new Date(),
    });
  },
  approval_request: async (tx, tenantId) => {
    await tx.insert(approvalRequest).values({
      id: uuidv7(),
      tenantId,
      kind: 'discount',
      invoiceId: uuidv7(),
      patientId: uuidv7(),
      currency: 'USD',
      amount: 100,
      reason: 'Remise de test',
      requestedAt: new Date(),
    });
  },
  discount_grant: async (tx, tenantId) => {
    await tx.insert(discountGrant).values({
      id: uuidv7(),
      tenantId,
      approvalRequestId: uuidv7(),
      invoiceId: uuidv7(),
      patientId: uuidv7(),
      currency: 'USD',
      amount: 100,
      reason: 'Remise de test',
      grantedAt: new Date(),
    });
  },
  credit_note: async (tx, tenantId) => {
    await tx.insert(creditNote).values({
      id: uuidv7(),
      tenantId,
      approvalRequestId: uuidv7(),
      invoiceId: uuidv7(),
      patientId: uuidv7(),
      number: `AV-${uuidv7().slice(-10)}`,
      currency: 'USD',
      amount: 100,
      reason: 'Avoir de test',
      issuedAt: new Date(),
    });
  },
  approval_threshold: async (tx, tenantId) => {
    await tx.insert(approvalThreshold).values({
      id: uuidv7(),
      tenantId,
      roleId: uuidv7(),
      kind: 'discount',
      currency: 'USD',
      maxAmount: 0,
    });
  },
  cash_session: async (tx, tenantId) => {
    await tx.insert(cashSession).values({
      id: uuidv7(),
      tenantId,
      openedAt: new Date(),
      openingFloat: { CDF: 0 },
    });
  },
  payment: async (tx, tenantId) => {
    await tx.insert(payment).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      invoiceId: uuidv7(),
      cashSessionId: uuidv7(),
      method: 'cash',
      currency: 'USD',
      amount: 1000,
      invoiceCurrency: 'USD',
      amountInInvoiceCurrency: 1000,
      receiptNumber: `REC-${uuidv7().slice(-12)}`,
      receivedAt: new Date(),
    });
  },
  invoice: async (tx, tenantId) => {
    await tx.insert(invoice).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      number: `FAC-${uuidv7().slice(-12)}`,
      currency: 'USD',
      openedAt: new Date(),
    });
  },
  invoice_line: async (tx, tenantId) => {
    await tx.insert(invoiceLine).values({
      id: uuidv7(),
      tenantId,
      invoiceId: uuidv7(),
      patientId: uuidv7(),
      label: 'Consultation de test',
      category: 'consultation',
      quantity: 1,
      unitPrice: 1000,
      currency: 'USD',
      performedAt: new Date(),
    });
  },
  billing_rule: async (tx, tenantId) => {
    await tx.insert(billingRule).values({ id: uuidv7(), tenantId, serviceItemId: uuidv7() });
  },
  service_item: async (tx, tenantId) => {
    await tx.insert(serviceItem).values({
      id: uuidv7(),
      tenantId,
      code: 'CONS',
      name: 'Consultation de test',
      category: 'consultation',
    });
  },
  price_list: async (tx, tenantId) => {
    await tx.insert(priceList).values({
      id: uuidv7(),
      tenantId,
      code: 'PUB',
      name: 'Public',
      kind: 'public',
      currency: 'USD',
    });
  },
  price: async (tx, tenantId) => {
    await tx.insert(price).values({
      id: uuidv7(),
      tenantId,
      priceListId: uuidv7(),
      serviceItemId: uuidv7(),
      amount: 1000,
      currency: 'USD',
      validFrom: '2026-01-01',
    });
  },
  tax: async (tx, tenantId) => {
    await tx.insert(tax).values({ id: uuidv7(), tenantId, code: 'T', name: 'Taxe', rate: '0' });
  },
  exchange_rate: async (tx, tenantId) => {
    await tx.insert(exchangeRate).values({
      id: uuidv7(),
      tenantId,
      fromCurrency: 'USD',
      toCurrency: 'CDF',
      rate: '2850',
      validFrom: '2026-11-01',
    });
  },
  tenant_currency: async (tx, tenantId) => {
    await tx.insert(tenantCurrency).values({ tenantId, currency: 'CDF', cashRoundingStep: 5000 });
  },
  drug: async (tx, tenantId) => {
    await tx.insert(drug).values({ id: uuidv7(), tenantId, code: 'TEST1', inn: 'Produit test' });
  },
  drug_interaction_rule: async (tx, tenantId) => {
    await tx.insert(drugInteractionRule).values({
      id: uuidv7(),
      tenantId,
      atcA: 'A01',
      atcB: 'B01',
      severity: 'minor',
      message: 'Règle de test',
    });
  },
  prescription: async (tx, tenantId) => {
    await tx.insert(prescription).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      prescribedAt: new Date(),
      verificationCode: uuidv7().slice(-10),
    });
  },
  prescription_item: async (tx, tenantId) => {
    await tx.insert(prescriptionItem).values({
      id: uuidv7(),
      tenantId,
      prescriptionId: uuidv7(),
      position: 0,
      label: 'Produit test',
      doseValue: 1,
      doseUnit: 'cp',
      frequency: '1x/d',
    });
  },
  medication_statement: async (tx, tenantId) => {
    await tx.insert(medicationStatement).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      notedAt: new Date(),
      label: 'Traitement habituel',
      source: 'patient_report',
    });
  },
  medication_reconciliation: async (tx, tenantId) => {
    await tx.insert(medicationReconciliation).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      kind: 'consultation',
      decisions: [],
      performedAt: new Date(),
    });
  },
  form_definition: async (tx, tenantId) => {
    await tx.insert(formDefinition).values({
      id: uuidv7(),
      tenantId,
      code: `suivi_${String(Math.floor(Math.random() * 1e6))}`,
      step: 'consultation',
      title: { fr: 'Suivi' },
    });
  },
  form_version: async (tx, tenantId) => {
    await tx.insert(formVersion).values({
      id: uuidv7(),
      tenantId,
      formDefinitionId: uuidv7(),
      version: 1,
      definition: { code: 'suivi' },
    });
  },
  form_response: async (tx, tenantId) => {
    await tx.insert(formResponse).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      formVersionId: uuidv7(),
      formCode: 'suivi',
      data: { motif: 'Contrôle' },
      state: 'completed',
      completedAt: new Date(),
    });
  },
  diagnosis_catalog_item: async (tx, tenantId) => {
    await tx.insert(diagnosisCatalogItem).values({
      id: uuidv7(),
      tenantId,
      codeSystem: 'local',
      code: 'PALU',
      label: 'Paludisme simple',
    });
  },
  queue: async (tx, tenantId) => {
    await tx.insert(queue).values({
      id: uuidv7(),
      tenantId,
      siteId: uuidv7(),
      code: 'CONS',
      name: 'Consultations',
      ticketPrefix: 'C',
    });
  },
  appointment_type: async (tx, tenantId) => {
    await tx.insert(appointmentType).values({
      id: uuidv7(),
      tenantId,
      code: 'CONS',
      name: 'Consultation',
      durationMin: 15,
    });
  },
  schedule_template: async (tx, tenantId) => {
    await tx.insert(scheduleTemplate).values({
      id: uuidv7(),
      tenantId,
      resourceKind: 'practitioner',
      resourceId: uuidv7(),
      weekday: 1,
      startTime: '08:00',
      endTime: '12:00',
      slotMin: 15,
    });
  },
  schedule_exception: async (tx, tenantId) => {
    await tx.insert(scheduleException).values({
      id: uuidv7(),
      tenantId,
      resourceKind: 'practitioner',
      resourceId: uuidv7(),
      date: '2026-12-25',
      kind: 'closed',
    });
  },
  patient_field_history: async (tx, tenantId) => {
    await tx.insert(patientFieldHistory).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      field: 'phone',
      oldValue: null,
      newValue: '0991234567',
      source: 'sync',
    });
  },
  patient_merge: async (tx, tenantId) => {
    await tx.insert(patientMerge).values({
      id: uuidv7(),
      tenantId,
      survivorId: uuidv7(),
      mergedId: uuidv7(),
      survivorBefore: {},
      mergedBefore: {},
      reason: 'Doublon de test',
      mergedBy: uuidv7(),
    });
  },
  role: async (tx, tenantId) => {
    await tx.insert(role).values({ id: uuidv7(), tenantId, code: 'nurse', name: 'Infirmier' });
  },
  role_permission: async (tx, tenantId) => {
    await tx
      .insert(rolePermission)
      .values({ tenantId, roleId: uuidv7(), permissionKey: 'patient:read' });
  },
  user_account: async (tx, tenantId) => {
    await tx.insert(userAccount).values({
      id: uuidv7(),
      tenantId,
      username: 'test',
      displayName: 'Utilisateur Test',
      passwordHash: 'x',
    });
  },
  user_role: async (tx, tenantId) => {
    await tx
      .insert(userRole)
      .values({ id: uuidv7(), tenantId, userId: uuidv7(), roleId: uuidv7() });
  },
  mfa_recovery_code: async (tx, tenantId) => {
    await tx
      .insert(mfaRecoveryCode)
      .values({ id: uuidv7(), tenantId, userId: uuidv7(), codeHash: uuidv7() });
  },
  session: async (tx, tenantId) => {
    await tx.insert(session).values({
      id: uuidv7(),
      tenantId,
      userId: uuidv7(),
      tokenHash: uuidv7(),
      expiresAt: new Date(Date.now() + 3_600_000),
    });
  },
  audit_log: async (tx, tenantId) => {
    await appendAudit(tx, { tenantId, userId: null, action: 'create', entity: 'test' });
  },
  data_access_log: async (tx, tenantId) => {
    await tx.insert(dataAccessLog).values({
      id: uuidv7(),
      tenantId,
      userId: uuidv7(),
      patientId: uuidv7(),
      screen: 'summary',
    });
  },
  number_series: async (tx, tenantId) => {
    await tx.insert(numberSeries).values({
      id: uuidv7(),
      tenantId,
      docType: 'invoice',
      year: 2026,
      template: '{SITE}-{DEVICE}-{YYYY}-{SEQ:6}',
    });
  },
  op_log: async (tx, tenantId) => {
    await tx.insert(opLog).values({
      opId: uuidv7(),
      tenantId,
      deviceId: uuidv7(),
      userId: uuidv7(),
      command: 'patient.register',
      entity: 'patient',
      entityId: uuidv7(),
      payload: {},
      hlc: '000000000000001:000000:x',
      clientTs: new Date(),
      status: 'applied',
      result: {},
      schemaVersion: 1,
      signature: 'x',
    });
  },
  change_log: async (tx, tenantId) => {
    await tx
      .insert(changeLog)
      .values({ tenantId, entity: 'patient', entityId: uuidv7(), version: 1 });
  },
  sync_conflict: async (tx, tenantId) => {
    await tx.insert(syncConflict).values({
      id: uuidv7(),
      tenantId,
      entity: 'patient',
      entityId: uuidv7(),
      opId: uuidv7(),
      kind: 'sensitive_field',
    });
  },
  patient: async (tx, tenantId) => {
    await tx.insert(patient).values({
      id: uuidv7(),
      tenantId,
      mrn: `T-${uuidv7()}`,
      familyName: 'Fictif',
      sex: 'U',
      searchText: 'fictif',
      phoneticKey: 'fiktif',
    });
  },
  vital_sign: async (tx, tenantId) => {
    await tx.insert(vitalSign).values({
      id: uuidv7(),
      tenantId,
      patientId: uuidv7(),
      code: 'temp',
      value: 37.2,
      unit: '°C',
      measuredAt: new Date(),
    });
  },
  stock_movement: async (tx, tenantId) => {
    await tx.insert(stockMovement).values({
      id: uuidv7(),
      tenantId,
      warehouseId: uuidv7(),
      productId: uuidv7(),
      kind: 'receipt',
      quantity: 10,
    });
  },
};
