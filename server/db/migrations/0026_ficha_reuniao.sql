CREATE TYPE "public"."estado_alergias" AS ENUM('por_confirmar', 'sem_alergias', 'com_alergias');--> statement-breakpoint
CREATE TYPE "public"."estado_limites" AS ENUM('por_definir', 'sem_limites', 'com_limites');--> statement-breakpoint
CREATE TYPE "public"."estado_transporte" AS ENUM('pedido', 'confirmado', 'a_caminho', 'concluido', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."resposta_regresso" AS ENUM('por_definir', 'sim', 'nao');--> statement-breakpoint
CREATE TABLE "alergias_doente" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"doente_id" text NOT NULL,
	"versao" integer NOT NULL,
	"estado" "estado_alergias" NOT NULL,
	"itens" jsonb NOT NULL,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "alergias_doente_versao" UNIQUE("doente_id","versao"),
	CONSTRAINT "alergias_doente_itens" CHECK (("alergias_doente"."estado" = 'com_alergias') = (jsonb_array_length("alergias_doente"."itens") > 0))
);
--> statement-breakpoint
CREATE TABLE "pedidos_transporte" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "pedidos_transporte_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"motivo" text NOT NULL,
	"destino" text NOT NULL,
	"tipo" "tipo_transporte_admissao" NOT NULL,
	"urgente" boolean NOT NULL,
	"estado" "estado_transporte" NOT NULL,
	"passos" jsonb NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text
);
--> statement-breakpoint
CREATE TABLE "planos_cuidados" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"versao" integer NOT NULL,
	"problemas" text NOT NULL,
	"objetivos" text NOT NULL,
	"criterios_alta" text NOT NULL,
	"destino_previsto" "destino_alta",
	"previsao_alta" date,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "planos_cuidados_versao" UNIQUE("episodio_id","versao")
);
--> statement-breakpoint
CREATE TABLE "planos_escalada" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"episodio_id" text NOT NULL,
	"versao" integer NOT NULL,
	"sinais_alarme" text NOT NULL,
	"o_que_fazer" text NOT NULL,
	"contacto" text NOT NULL,
	"desejos" text NOT NULL,
	"aceita_regresso" "resposta_regresso" NOT NULL,
	"limites" "estado_limites" NOT NULL,
	"limites_texto" text NOT NULL,
	"limites_por" text,
	"limites_em" timestamp with time zone,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "planos_escalada_versao" UNIQUE("episodio_id","versao"),
	CONSTRAINT "planos_escalada_limites_autor" CHECK ("planos_escalada"."limites" = 'por_definir' or ("planos_escalada"."limites_por" is not null and "planos_escalada"."limites_em" is not null))
);
--> statement-breakpoint
CREATE TABLE "reuniao_decisoes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "reuniao_decisoes_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"reuniao_id" text NOT NULL,
	"episodio_id" text NOT NULL,
	"data" date NOT NULL,
	"visita" boolean NOT NULL,
	"motivo" text,
	"em_alerta" boolean NOT NULL,
	"equipa_id" text,
	"previsao_alta" date,
	"nota" text,
	"depois_de_fechada" boolean NOT NULL,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "reuniao_decisoes_motivo" CHECK ("reuniao_decisoes"."visita" or "reuniao_decisoes"."motivo" is not null)
);
--> statement-breakpoint
CREATE TABLE "reunioes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"data" date NOT NULL,
	"presentes" text NOT NULL,
	"iniciada_por" text NOT NULL,
	"iniciada_em" timestamp with time zone NOT NULL,
	"fechada_por" text,
	"fechada_em" timestamp with time zone,
	"sem_decisao" jsonb NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "reunioes_data_unique" UNIQUE("data")
);
--> statement-breakpoint
CREATE TABLE "tarefas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "tarefas_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text,
	"texto" text NOT NULL,
	"responsavel" text NOT NULL,
	"prazo" date,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"concluida_por" text,
	"concluida_em" timestamp with time zone,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "tarefas_conclusao" CHECK (("tarefas"."concluida_por" is null) = ("tarefas"."concluida_em" is null))
);
--> statement-breakpoint
ALTER TABLE "episodios_uhd" ADD COLUMN "previsao_alta_confirmada" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "alergias_doente" ADD CONSTRAINT "alergias_doente_doente_id_doentes_id_fk" FOREIGN KEY ("doente_id") REFERENCES "public"."doentes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alergias_doente" ADD CONSTRAINT "alergias_doente_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_transporte" ADD CONSTRAINT "pedidos_transporte_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_transporte" ADD CONSTRAINT "pedidos_transporte_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_transporte" ADD CONSTRAINT "pedidos_transporte_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_cuidados" ADD CONSTRAINT "planos_cuidados_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_cuidados" ADD CONSTRAINT "planos_cuidados_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_escalada" ADD CONSTRAINT "planos_escalada_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_escalada" ADD CONSTRAINT "planos_escalada_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reuniao_decisoes" ADD CONSTRAINT "reuniao_decisoes_reuniao_id_reunioes_id_fk" FOREIGN KEY ("reuniao_id") REFERENCES "public"."reunioes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reuniao_decisoes" ADD CONSTRAINT "reuniao_decisoes_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reuniao_decisoes" ADD CONSTRAINT "reuniao_decisoes_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reuniao_decisoes" ADD CONSTRAINT "reuniao_decisoes_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunioes" ADD CONSTRAINT "reunioes_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunioes" ADD CONSTRAINT "reunioes_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedidos_transporte_episodio" ON "pedidos_transporte" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "reuniao_decisoes_episodio" ON "reuniao_decisoes" USING btree ("episodio_id","data");--> statement-breakpoint
CREATE INDEX "tarefas_episodio" ON "tarefas" USING btree ("episodio_id");