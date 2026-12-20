import type { payerInvoiceBalance, PayerLineKind } from '@medhub/domain';

export type Balance = ReturnType<typeof payerInvoiceBalance>;

export type InvoiceRow = Balance & {
  id: string;
  number: string;
  contractId: string;
  kind: string;
  period: string;
  currency: string;
  status: string;
  sentOn: string | null;
  dueOn: string | null;
  overdue: boolean;
};

export type ContractPosition = {
  id: string;
  name: string;
  status: string;
  currency: string;
  payerName: string;
  outstanding: number;
  overdue: number;
  disputed: number;
  guarantee: number;
  averageDays: number | null;
};

export type InvoicePermissions = {
  generate: boolean;
  send: boolean;
  pay: boolean;
  reject: boolean;
};

export type PayerInvoicesView = {
  today: string;
  invoices: InvoiceRow[];
  contracts: ContractPosition[];
  permissions: InvoicePermissions;
};

export type InvoiceLine = {
  id: string;
  kind: PayerLineKind;
  memberNumber: string | null;
  memberName: string | null;
  familyNumber: string | null;
  reference: string | null;
  voucherNumber: string | null;
  code: string | null;
  label: string;
  performedOn: string | null;
  quantity: number;
  amount: number;
  note: string | null;
  rejected: number;
};

export type InvoiceDetail = {
  invoice: {
    id: string;
    number: string;
    kind: string;
    period: string;
    currency: string;
    status: string;
    issuedAt: string;
    sentOn: string | null;
    dueOn: string | null;
    voidReason: string | null;
    contractName: string;
    payerName: string;
    payerAddress: string | null;
  };
  balance: Balance;
  lines: InvoiceLine[];
  rejections: {
    id: string;
    lineId: string;
    amount: number;
    reason: string;
    status: 'open' | 'rebilled' | 'written_off';
    rebilledOn: string | null;
    resolutionNote: string | null;
  }[];
  payments: {
    id: string;
    amount: number;
    method: string;
    reference: string | null;
    receivedOn: string;
    reason: string | null;
    reversible: boolean;
  }[];
};
