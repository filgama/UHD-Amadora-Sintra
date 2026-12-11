ALTER TABLE "sinais_vitais" ADD COLUMN "doente_id" text;--> statement-breakpoint
UPDATE "sinais_vitais" sv SET "doente_id" = c."doente_id" FROM "candidatos_su" c WHERE sv."candidato_id" = c."id";--> statement-breakpoint
ALTER TABLE "sinais_vitais" ALTER COLUMN "doente_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_doente_id_doentes_id_fk" FOREIGN KEY ("doente_id") REFERENCES "public"."doentes"("id") ON DELETE no action ON UPDATE no action;
