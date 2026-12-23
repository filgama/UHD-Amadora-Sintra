CREATE TYPE "public"."perfil_nota" AS ENUM('medico', 'enfermeiro', 'outro');--> statement-breakpoint
ALTER TABLE "notas_evolucao" ADD COLUMN "autor_id" text;--> statement-breakpoint
ALTER TABLE "notas_evolucao" ADD COLUMN "autor_nome" text;--> statement-breakpoint
ALTER TABLE "notas_evolucao" ADD COLUMN "perfil" "perfil_nota";--> statement-breakpoint
ALTER TABLE "notas_evolucao" ADD CONSTRAINT "notas_evolucao_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;