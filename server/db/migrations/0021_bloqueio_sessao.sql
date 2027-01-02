ALTER TABLE "sessoes" ADD COLUMN "bloqueio" text;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "tentativas_pin" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_bloqueio" CHECK ("sessoes"."bloqueio" in ('clinico', 'terreno'));