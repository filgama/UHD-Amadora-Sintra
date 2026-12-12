ALTER TABLE "episodios_uhd" ADD COLUMN "data_alta" date;
--> statement-breakpoint
UPDATE "episodios_uhd" SET "data_alta" = ("atualizado_em" AT TIME ZONE 'Europe/Lisbon')::date WHERE "estado" = 'alta_concluida' AND "data_alta" IS NULL;
