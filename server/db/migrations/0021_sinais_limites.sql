ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_pas";--> statement-breakpoint
ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_pad";--> statement-breakpoint
ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_fc";--> statement-breakpoint
ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_spo2";--> statement-breakpoint
ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_temp";--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_pas" CHECK ("sinais_vitais"."pas" between 30 and 300);--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_pad" CHECK ("sinais_vitais"."pad" between 10 and 250);--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_fc" CHECK ("sinais_vitais"."fc" between 20 and 300);--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_spo2" CHECK ("sinais_vitais"."spo2" between 1 and 100);--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_temp" CHECK ("sinais_vitais"."temp" between 25 and 45);