ALTER TYPE "public"."estacionamento_ficha" ADD VALUE 'PorConfirmar';--> statement-breakpoint
ALTER TABLE "visitas" DROP CONSTRAINT "visitas_episodio_data";--> statement-breakpoint
ALTER TABLE "episodios_uhd" ALTER COLUMN "data_alta_prevista" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD COLUMN "numero" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_episodio_data_numero" UNIQUE("episodio_id","data","numero");