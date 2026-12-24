ALTER TABLE "episodios_uhd" ADD COLUMN "alvo_oxigenio_baixo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD COLUMN "fr" integer;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD COLUMN "oxigenio" boolean;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD COLUMN "consciencia" text;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD COLUMN "escala_spo2" integer;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_fr" CHECK ("sinais_vitais"."fr" between 1 and 80);--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_consciencia" CHECK ("sinais_vitais"."consciencia" in ('alerta', 'confusao', 'voz', 'dor', 'sem_resposta'));--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_escala_spo2" CHECK ("sinais_vitais"."escala_spo2" = 2);