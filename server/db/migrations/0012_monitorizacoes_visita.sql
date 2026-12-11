CREATE TYPE "public"."contexto_origem_monitorizacao" AS ENUM('terreno', 'camas_virtuais');--> statement-breakpoint
CREATE TYPE "public"."estado_pedido_visita" AS ENUM('pendente', 'agendada_rota', 'resolvida');--> statement-breakpoint
CREATE TYPE "public"."nivel_prevencao_pedido" AS ENUM('P2', 'P4');--> statement-breakpoint
CREATE TABLE "monitorizacoes_visita" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "monitorizacoes_visita_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"contexto_origem" "contexto_origem_monitorizacao" NOT NULL,
	"autor_nome" text NOT NULL,
	"autor_numero_mecanografico" text NOT NULL,
	"registado_em_rotulo" text NOT NULL,
	"criado_offline" boolean NOT NULL,
	"sincronizado" boolean NOT NULL,
	"inclui_presencial" boolean NOT NULL,
	"inclui_telefonica" boolean NOT NULL,
	"nivel_prevencao" "nivel_prevencao",
	"dados" jsonb NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "monitorizacoes_visita_dados_objeto" CHECK (jsonb_typeof("monitorizacoes_visita"."dados") = 'object')
);
--> statement-breakpoint
CREATE TABLE "pedidos_visita_nao_programada" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "pedidos_visita_nao_programada_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"monitorizacao_id" text NOT NULL,
	"nivel_prevencao" "nivel_prevencao_pedido" NOT NULL,
	"competencia_requerida" "competencia_clinica" NOT NULL,
	"equipa_sugerida_id" text NOT NULL,
	"tempo_deslocacao_est_min" integer NOT NULL,
	"motivo_resumo" text NOT NULL,
	"criado_em_rotulo" text NOT NULL,
	"estado" "estado_pedido_visita" NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "pedidos_visita_tempo" CHECK ("pedidos_visita_nao_programada"."tempo_deslocacao_est_min" >= 0)
);
--> statement-breakpoint
ALTER TABLE "monitorizacoes_visita" ADD CONSTRAINT "monitorizacoes_visita_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitorizacoes_visita" ADD CONSTRAINT "monitorizacoes_visita_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitorizacoes_visita" ADD CONSTRAINT "monitorizacoes_visita_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_visita_nao_programada" ADD CONSTRAINT "pedidos_visita_nao_programada_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_visita_nao_programada" ADD CONSTRAINT "pedidos_visita_nao_programada_monitorizacao_id_monitorizacoes_visita_id_fk" FOREIGN KEY ("monitorizacao_id") REFERENCES "public"."monitorizacoes_visita"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_visita_nao_programada" ADD CONSTRAINT "pedidos_visita_nao_programada_equipa_sugerida_id_equipas_id_fk" FOREIGN KEY ("equipa_sugerida_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_visita_nao_programada" ADD CONSTRAINT "pedidos_visita_nao_programada_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_visita_nao_programada" ADD CONSTRAINT "pedidos_visita_nao_programada_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "monitorizacoes_visita_episodio" ON "monitorizacoes_visita" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "pedidos_visita_episodio" ON "pedidos_visita_nao_programada" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "pedidos_visita_monitorizacao" ON "pedidos_visita_nao_programada" USING btree ("monitorizacao_id");
--> statement-breakpoint
-- Exportação: uma linha por monitorização, uma coluna por campo de `dados` ('' → NULL).
CREATE VIEW "v_monitorizacoes" AS SELECT
	m."id",
	m."ordem_insercao",
	m."episodio_id",
	m."contexto_origem",
	m."autor_nome",
	m."autor_numero_mecanografico",
	m."registado_em_rotulo",
	m."criado_offline",
	m."sincronizado",
	m."inclui_presencial",
	m."inclui_telefonica",
	m."nivel_prevencao",
	m."versao",
	m."criado_em",
	m."atualizado_em",
	d."nome" AS "nome_doente",
	NULLIF(m."dados"#>>'{presencial,modalidade}', '') AS "presencial_modalidade",
	NULLIF(m."dados"#>>'{presencial,chegadaData}', '')::date AS "presencial_chegada_data",
	NULLIF(m."dados"#>>'{presencial,chegadaHora}', '')::time AS "presencial_chegada_hora",
	NULLIF(m."dados"#>>'{presencial,saidaData}', '')::date AS "presencial_saida_data",
	NULLIF(m."dados"#>>'{presencial,saidaHora}', '')::time AS "presencial_saida_hora",
	NULLIF(m."dados"#>>'{presencial,duracaoDeslocacao}', '') AS "presencial_escalao_deslocacao",
	NULLIF(m."dados"#>>'{presencial,tipoEquipa}', '') AS "presencial_tipo_equipa",
	NULLIF(m."dados"#>>'{telefonica,origem}', '') AS "telefonica_origem",
	NULLIF(m."dados"#>>'{telefonica,dataAvaliacao}', '')::date AS "telefonica_data_avaliacao",
	NULLIF(m."dados"#>>'{telefonica,horaAvaliacao}', '')::time AS "telefonica_hora_avaliacao",
	NULLIF(m."dados"#>>'{telefonica,tipoEquipa}', '') AS "telefonica_tipo_equipa",
	NULLIF(m."dados"#>>'{presencial,equipa,medico_1,nome}', '') AS "presencial_medico_1_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,medico_1,numeroMecanografico}', '') AS "presencial_medico_1_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,medico_2,nome}', '') AS "presencial_medico_2_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,medico_2,numeroMecanografico}', '') AS "presencial_medico_2_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,enf_1,nome}', '') AS "presencial_enf_1_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,enf_1,numeroMecanografico}', '') AS "presencial_enf_1_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,enf_2,nome}', '') AS "presencial_enf_2_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,enf_2,numeroMecanografico}', '') AS "presencial_enf_2_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,ts_social,nome}', '') AS "presencial_ts_social_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,ts_social,numeroMecanografico}', '') AS "presencial_ts_social_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,nutricionista,nome}', '') AS "presencial_nutricionista_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,nutricionista,numeroMecanografico}', '') AS "presencial_nutricionista_numero_mecanografico",
	NULLIF(m."dados"#>>'{presencial,equipa,outro,nome}', '') AS "presencial_outro_nome",
	NULLIF(m."dados"#>>'{presencial,equipa,outro,numeroMecanografico}', '') AS "presencial_outro_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,medico_1,nome}', '') AS "telefonica_medico_1_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,medico_1,numeroMecanografico}', '') AS "telefonica_medico_1_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,medico_2,nome}', '') AS "telefonica_medico_2_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,medico_2,numeroMecanografico}', '') AS "telefonica_medico_2_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,enf_1,nome}', '') AS "telefonica_enf_1_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,enf_1,numeroMecanografico}', '') AS "telefonica_enf_1_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,enf_2,nome}', '') AS "telefonica_enf_2_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,enf_2,numeroMecanografico}', '') AS "telefonica_enf_2_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,ts_social,nome}', '') AS "telefonica_ts_social_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,ts_social,numeroMecanografico}', '') AS "telefonica_ts_social_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,nutricionista,nome}', '') AS "telefonica_nutricionista_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,nutricionista,numeroMecanografico}', '') AS "telefonica_nutricionista_numero_mecanografico",
	NULLIF(m."dados"#>>'{telefonica,equipa,outro,nome}', '') AS "telefonica_outro_nome",
	NULLIF(m."dados"#>>'{telefonica,equipa,outro,numeroMecanografico}', '') AS "telefonica_outro_numero_mecanografico",
	NULLIF(m."dados"#>>'{observacoes}', '') AS "observacoes"
FROM "monitorizacoes_visita" m
	JOIN "episodios_uhd" e ON e."id" = m."episodio_id"
	JOIN "doentes" d ON d."id" = e."doente_id";
