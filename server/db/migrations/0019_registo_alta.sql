CREATE TYPE "public"."destino_alta" AS ENUM('csp', 'ecci', 'ecscp', 'rncci', 'consulta_externa', 'erpi', 'sem_seguimento', 'outro');--> statement-breakpoint
CREATE TYPE "public"."origem_alta" AS ENUM('manual', 'hospital');--> statement-breakpoint
CREATE TYPE "public"."tipo_fecho" AS ENUM('alta_clinica', 'transferencia_hospitalar', 'transferencia_outra', 'obito');--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "tipo_fecho" "tipo_fecho";--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "destino_alta" "destino_alta";--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "origem_alta" "origem_alta";--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "alta_registada_por_id" text;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "alta_registada_por" text;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "alta_registada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "observacao_alta" text;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_alta_registada_por_id_utilizadores_id_fk" FOREIGN KEY ("alta_registada_por_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;