CREATE TABLE "payer_claim_rejection" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"payer_invoice_id" uuid NOT NULL,
	"payer_invoice_line_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution_note" text,
	CONSTRAINT "payer_claim_rejection_status_check" CHECK ("payer_claim_rejection"."status" in ('open','written_off')),
	CONSTRAINT "payer_claim_rejection_amount_check" CHECK ("payer_claim_rejection"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "payer_invoice" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"contract_id" uuid NOT NULL,
	"payer_id" uuid NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"period" text NOT NULL,
	"currency" text NOT NULL,
	"total" bigint NOT NULL,
	"status" text DEFAULT 'issued' NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"rebill_of" uuid,
	"sent_on" date,
	"sent_by" uuid,
	"due_on" date,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	CONSTRAINT "payer_invoice_kind_check" CHECK ("payer_invoice"."kind" in ('monthly','rebill')),
	CONSTRAINT "payer_invoice_status_check" CHECK ("payer_invoice"."status" in ('issued','sent','voided')),
	CONSTRAINT "payer_invoice_total_check" CHECK ("payer_invoice"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payer_invoice_line" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payer_invoice_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"source_key" text NOT NULL,
	"beneficiary_id" uuid,
	"member_number" text,
	"member_name" text,
	"family_number" text,
	"invoice_line_id" uuid,
	"invoice_id" uuid,
	"reference" text,
	"voucher_number" text,
	"code" text,
	"label" text NOT NULL,
	"performed_on" date,
	"quantity" integer NOT NULL,
	"amount" bigint NOT NULL,
	"rejection_id" uuid,
	"note" text,
	CONSTRAINT "payer_invoice_line_kind_check" CHECK ("payer_invoice_line"."kind" in ('package','case','act','day_laborer','adjustment','rebill'))
);
--> statement-breakpoint
CREATE TABLE "payer_payment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"payer_invoice_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"received_on" date NOT NULL,
	"reverses_id" uuid,
	"reason" text,
	CONSTRAINT "payer_payment_amount_check" CHECK (("payer_payment"."reverses_id" is null and "payer_payment"."amount" > 0) or ("payer_payment"."reverses_id" is not null and "payer_payment"."amount" < 0))
);
--> statement-breakpoint
CREATE INDEX "payer_claim_rejection_invoice_idx" ON "payer_claim_rejection" USING btree ("tenant_id","payer_invoice_id");--> statement-breakpoint
CREATE INDEX "payer_claim_rejection_line_idx" ON "payer_claim_rejection" USING btree ("tenant_id","payer_invoice_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payer_invoice_number_uq" ON "payer_invoice" USING btree ("tenant_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "payer_invoice_period_uq" ON "payer_invoice" USING btree ("tenant_id","contract_id","period") WHERE "payer_invoice"."kind" = 'monthly' and "payer_invoice"."status" <> 'voided';--> statement-breakpoint
CREATE INDEX "payer_invoice_line_invoice_idx" ON "payer_invoice_line" USING btree ("tenant_id","payer_invoice_id","position");--> statement-breakpoint
CREATE INDEX "payer_invoice_line_source_idx" ON "payer_invoice_line" USING btree ("tenant_id","source_key");--> statement-breakpoint
CREATE INDEX "payer_invoice_line_rejection_idx" ON "payer_invoice_line" USING btree ("tenant_id","rejection_id");--> statement-breakpoint
CREATE INDEX "payer_payment_invoice_idx" ON "payer_payment" USING btree ("tenant_id","payer_invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payer_payment_reverses_uq" ON "payer_payment" USING btree ("tenant_id","reverses_id");