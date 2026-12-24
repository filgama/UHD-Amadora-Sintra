ALTER TABLE "sessoes" ADD COLUMN "bloqueada" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "pin_hash" text;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "pin_falhas" integer DEFAULT 0 NOT NULL;