CREATE TYPE "public"."estacionamento_ficha" AS ENUM('Facil', 'Moderado', 'Critico');--> statement-breakpoint
CREATE TYPE "public"."estado_episodio" AS ENUM('ativo', 'alerta_clinico', 'reavaliacao_60m', 'alta_prevista', 'alerta_su', 'alta_concluida');--> statement-breakpoint
CREATE TYPE "public"."modo_check_in" AS ENUM('gps_geofence', 'manual_override');--> statement-breakpoint
CREATE TYPE "public"."nivel_prevencao" AS ENUM('P1', 'P2', 'P3', 'P4');--> statement-breakpoint
CREATE TYPE "public"."tipo_transporte_admissao" AS ENUM('transporte_proprio', 'ambulancia_sentado', 'ambulancia_cadeira_rodas', 'ambulancia_maca', 'outro');--> statement-breakpoint
CREATE TABLE "episodio_procedimentos" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"procedimento" text NOT NULL,
	"ordem" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "episodios_uhd" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "episodios_uhd_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"doente_id" text NOT NULL,
	"morada_id" text NOT NULL,
	"candidato_origem_id" text,
	"equipa_id" text NOT NULL,
	"diagnostico" text NOT NULL,
	"data_admissao" date NOT NULL,
	"data_alta_prevista" date NOT NULL,
	"estado" "estado_episodio" NOT NULL,
	"risco_prioridade" integer NOT NULL,
	"competencia_necessaria" "competencia_clinica" NOT NULL,
	"duracao_visita_min" integer NOT NULL,
	"visita_nao_programada_pendente" boolean,
	"ultimo_nivel_prevencao" "nivel_prevencao",
	"reavaliacao_ate" time,
	"alerta_su_detalhe" text,
	"data_transferencia_prevista" date,
	"tipo_transporte_admissao" "tipo_transporte_admissao",
	"outro_tipo_transporte" text,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "episodios_uhd_morada_id_unique" UNIQUE("morada_id"),
	CONSTRAINT "episodios_uhd_risco" CHECK ("episodios_uhd"."risco_prioridade" between 1 and 4),
	CONSTRAINT "episodios_uhd_duracao" CHECK ("episodios_uhd"."duracao_visita_min" > 0)
);
--> statement-breakpoint
CREATE TABLE "fichas_sobrevivencia" (
	"episodio_id" text PRIMARY KEY NOT NULL,
	"codigo_predio" text NOT NULL,
	"andar_elevador" text NOT NULL,
	"estacionamento" "estacionamento_ficha" NOT NULL,
	"nota_estacionamento" text NOT NULL,
	"campainha" text NOT NULL,
	"animais" text NOT NULL,
	"cuidador_secundario" text NOT NULL,
	"ponto_referencia" text,
	"doente_autonomo" boolean,
	"cuidador_principal_resumo" text
);
--> statement-breakpoint
CREATE TABLE "notas_evolucao" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"ordem" integer NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prescricoes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"versao" integer NOT NULL,
	"descricao" text NOT NULL,
	"janela_inicio" time NOT NULL,
	"janela_fim" time NOT NULL,
	"atualizado_por" text NOT NULL,
	"atualizado_em_rotulo" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prescricoes_episodio_versao" UNIQUE("episodio_id","versao"),
	CONSTRAINT "prescricoes_versao" CHECK ("prescricoes"."versao" >= 1)
);
--> statement-breakpoint
CREATE TABLE "visitas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"data" date NOT NULL,
	"ordem_na_rota" integer NOT NULL,
	"tempo_previsto_min" integer NOT NULL,
	"concluida" boolean NOT NULL,
	"check_in_at" time,
	"check_in_modo" "modo_check_in",
	"check_out_at" time,
	"atraso_acumulado_min" integer NOT NULL,
	"lone_worker_overdue" boolean,
	CONSTRAINT "visitas_episodio_data" UNIQUE("episodio_id","data"),
	CONSTRAINT "visitas_ordem" CHECK ("visitas"."ordem_na_rota" >= 0),
	CONSTRAINT "visitas_tempo_previsto" CHECK ("visitas"."tempo_previsto_min" >= 0)
);
--> statement-breakpoint
ALTER TABLE "episodio_procedimentos" ADD CONSTRAINT "episodio_procedimentos_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodio_procedimentos" ADD CONSTRAINT "episodio_procedimentos_procedimento_tipos_procedimento_codigo_fk" FOREIGN KEY ("procedimento") REFERENCES "public"."tipos_procedimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_doente_id_doentes_id_fk" FOREIGN KEY ("doente_id") REFERENCES "public"."doentes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_morada_id_moradas_internamento_id_fk" FOREIGN KEY ("morada_id") REFERENCES "public"."moradas_internamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_candidato_origem_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_origem_id") REFERENCES "public"."candidatos_su"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD CONSTRAINT "episodios_uhd_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_sobrevivencia" ADD CONSTRAINT "fichas_sobrevivencia_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notas_evolucao" ADD CONSTRAINT "notas_evolucao_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescricoes" ADD CONSTRAINT "prescricoes_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visitas" ADD CONSTRAINT "visitas_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "episodio_procedimentos_ordem" ON "episodio_procedimentos" USING btree ("episodio_id","ordem");--> statement-breakpoint
CREATE INDEX "episodios_uhd_doente" ON "episodios_uhd" USING btree ("doente_id");--> statement-breakpoint
CREATE INDEX "episodios_uhd_equipa" ON "episodios_uhd" USING btree ("equipa_id");--> statement-breakpoint
CREATE INDEX "notas_evolucao_episodio" ON "notas_evolucao" USING btree ("episodio_id","ordem");--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE set null ON UPDATE no action;