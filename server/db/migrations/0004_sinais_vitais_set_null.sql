ALTER TABLE "sinais_vitais" DROP CONSTRAINT "sinais_vitais_candidato_id_candidatos_su_id_fk";
--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE set null ON UPDATE no action;