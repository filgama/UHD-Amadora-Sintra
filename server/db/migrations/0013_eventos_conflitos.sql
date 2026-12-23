CREATE TYPE "public"."resolucao_conflito_sync" AS ENUM('manter_servidor_anexar_registo', 'validar_administracao_terreno');--> statement-breakpoint
CREATE TYPE "public"."tipo_evento_clinico" AS ENUM('check_in', 'sinais_vitais', 'administracao_terapeutica', 'colheita_sangue', 'atraso_cascata', 'check_out', 'nota_evolucao', 'recolha_equipamento', 'monitorizacao_visita');--> statement-breakpoint
CREATE TABLE "conflitos_sync" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "conflitos_sync_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"evento_id" text NOT NULL,
	"prescricao_episodio_id" text NOT NULL,
	"prescricao_versao" integer NOT NULL,
	"detetado_em" timestamp with time zone NOT NULL,
	"resolvido" boolean DEFAULT false NOT NULL,
	"resolucao" "resolucao_conflito_sync",
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "conflitos_sync_evento" UNIQUE("evento_id"),
	CONSTRAINT "conflitos_sync_prescricao_do_episodio" CHECK ("conflitos_sync"."prescricao_episodio_id" = "conflitos_sync"."episodio_id"),
	CONSTRAINT "conflitos_sync_resolucao" CHECK ("conflitos_sync"."resolucao" is null or "conflitos_sync"."resolvido")
);
--> statement-breakpoint
CREATE TABLE "eventos_clinicos" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "eventos_clinicos_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"equipa_id" text NOT NULL,
	"tipo" "tipo_evento_clinico" NOT NULL,
	"timestamp_rotulo" text NOT NULL,
	"criado_offline" boolean NOT NULL,
	"sincronizado" boolean NOT NULL,
	"base_prescricao_versao" integer NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resumo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "eventos_clinicos_id_episodio" UNIQUE("id","episodio_id"),
	CONSTRAINT "eventos_clinicos_payload_objeto" CHECK (jsonb_typeof("eventos_clinicos"."payload") = 'object'),
	CONSTRAINT "eventos_clinicos_base_prescricao" CHECK ("eventos_clinicos"."base_prescricao_versao" >= 0)
);
--> statement-breakpoint
ALTER TABLE "conflitos_sync" ADD CONSTRAINT "conflitos_sync_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflitos_sync" ADD CONSTRAINT "conflitos_sync_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflitos_sync" ADD CONSTRAINT "conflitos_sync_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflitos_sync" ADD CONSTRAINT "conflitos_sync_evento_fk" FOREIGN KEY ("evento_id","episodio_id") REFERENCES "public"."eventos_clinicos"("id","episodio_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conflitos_sync" ADD CONSTRAINT "conflitos_sync_prescricao_fk" FOREIGN KEY ("prescricao_episodio_id","prescricao_versao") REFERENCES "public"."prescricoes"("episodio_id","versao") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos_clinicos" ADD CONSTRAINT "eventos_clinicos_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos_clinicos" ADD CONSTRAINT "eventos_clinicos_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos_clinicos" ADD CONSTRAINT "eventos_clinicos_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eventos_clinicos" ADD CONSTRAINT "eventos_clinicos_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conflitos_sync_episodio" ON "conflitos_sync" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "eventos_clinicos_episodio" ON "eventos_clinicos" USING btree ("episodio_id");