CREATE TYPE "public"."parentesco_cuidador" AS ENUM('pai_mae', 'filho_a', 'conjuge', 'outro_a');--> statement-breakpoint
CREATE TYPE "public"."resposta_sim_nao" AS ENUM('sim', 'nao');--> statement-breakpoint
CREATE TYPE "public"."tipo_avaliacao_uhd" AS ENUM('primeira_avaliacao', 'reavaliacao');--> statement-breakpoint
CREATE TABLE "avaliacao_motivos_incumprimento" (
	"avaliacao_id" text NOT NULL,
	"motivo" text NOT NULL,
	"ordem" integer NOT NULL,
	CONSTRAINT "avaliacao_motivos_incumprimento_avaliacao_id_motivo_pk" PRIMARY KEY("avaliacao_id","motivo")
);
--> statement-breakpoint
CREATE TABLE "avaliacoes_uhd" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "avaliacoes_uhd_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"candidato_id" text NOT NULL,
	"episodio_id" text,
	"processo" text NOT NULL,
	"nome_doente" text NOT NULL,
	"diagnostico" text NOT NULL,
	"registado_em_rotulo" text NOT NULL,
	"registado_por_nome" text NOT NULL,
	"registado_por_mecanografico" text NOT NULL,
	"tipo_avaliacao" "tipo_avaliacao_uhd" NOT NULL,
	"data_consentimento_informado" date,
	"contacto_doente" text,
	"cuidador_nao_aplicavel_autonomo" boolean NOT NULL,
	"cuidador_nome" text,
	"cuidador_parentesco" "parentesco_cuidador",
	"cuidador_telefone" text,
	"cuidador_telemovel" text,
	"condicoes_habitabilidade" "resposta_sim_nao",
	"condicoes_habitabilidade_justificacao" text,
	"rua_av_travessa" text,
	"numero_andar" text,
	"freguesia_localidade_cp" text,
	"ponto_referencia" text,
	"terapeutica_disponivel" "resposta_sim_nao",
	"terapeutica_justificacao" text,
	"mcdts_programados" "resposta_sim_nao",
	"mcdts_justificacao" text,
	"articulacao_outras_especialidades" "resposta_sim_nao",
	"articulacao_justificacao" text,
	"dispositivos_medicos_disponiveis" "resposta_sim_nao",
	"dispositivos_justificacao" text,
	"estabilidade_clinica" "resposta_sim_nao",
	"admissao_uhd" "resposta_sim_nao" NOT NULL,
	"data_transferencia_prevista" date,
	"tipo_transporte" "tipo_transporte_admissao",
	"outro_tipo_transporte" text,
	"outros_motivos_texto" text,
	"observacoes" text,
	"avaliador_medico_nome" text,
	"avaliador_medico_mecanografico" text,
	"avaliador_medico_utilizador_id" text,
	"avaliador_enfermeiro_nome" text,
	"avaliador_enfermeiro_mecanografico" text,
	"avaliador_enfermeiro_utilizador_id" text,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "avaliacoes_sim_obrigatorios" CHECK ("avaliacoes_uhd"."admissao_uhd" <> 'sim' or (
          "avaliacoes_uhd"."condicoes_habitabilidade" is not null
          and ("avaliacoes_uhd"."rua_av_travessa" is not null and "avaliacoes_uhd"."rua_av_travessa" ~ '\S')
          and ("avaliacoes_uhd"."numero_andar" is not null and "avaliacoes_uhd"."numero_andar" ~ '\S')
          and ("avaliacoes_uhd"."freguesia_localidade_cp" is not null and "avaliacoes_uhd"."freguesia_localidade_cp" ~ '\S')
          and "avaliacoes_uhd"."terapeutica_disponivel" is not null
          and "avaliacoes_uhd"."mcdts_programados" is not null
          and "avaliacoes_uhd"."articulacao_outras_especialidades" is not null
          and "avaliacoes_uhd"."dispositivos_medicos_disponiveis" is not null
          and "avaliacoes_uhd"."estabilidade_clinica" is not null
        )),
	CONSTRAINT "avaliacoes_sim_data_transferencia" CHECK ("avaliacoes_uhd"."admissao_uhd" <> 'sim' or "avaliacoes_uhd"."data_transferencia_prevista" is not null),
	CONSTRAINT "avaliacoes_outro_transporte" CHECK ("avaliacoes_uhd"."tipo_transporte" is distinct from 'outro' or ("avaliacoes_uhd"."outro_tipo_transporte" is not null and "avaliacoes_uhd"."outro_tipo_transporte" ~ '\S')),
	CONSTRAINT "avaliacoes_limites_texto" CHECK (char_length(coalesce("avaliacoes_uhd"."condicoes_habitabilidade_justificacao", '')) <= 1500
          and char_length(coalesce("avaliacoes_uhd"."terapeutica_justificacao", '')) <= 1500
          and char_length(coalesce("avaliacoes_uhd"."mcdts_justificacao", '')) <= 1500
          and char_length(coalesce("avaliacoes_uhd"."articulacao_justificacao", '')) <= 1500
          and char_length(coalesce("avaliacoes_uhd"."dispositivos_justificacao", '')) <= 1500
          and char_length(coalesce("avaliacoes_uhd"."observacoes", '')) <= 2000)
);
--> statement-breakpoint
CREATE TABLE "recusa_motivos" (
	"recusa_id" text NOT NULL,
	"motivo" text NOT NULL,
	"ordem" integer NOT NULL,
	CONSTRAINT "recusa_motivos_recusa_id_motivo_pk" PRIMARY KEY("recusa_id","motivo")
);
--> statement-breakpoint
CREATE TABLE "registos_recusa" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "registos_recusa_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"candidato_id" text,
	"avaliacao_id" text,
	"candidato_nome" text NOT NULL,
	"diagnostico" text NOT NULL,
	"freguesia" text NOT NULL,
	"motivo" text NOT NULL,
	"outro_motivo_texto" text,
	"data_rotulo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text
);
--> statement-breakpoint
ALTER TABLE "avaliacao_motivos_incumprimento" ADD CONSTRAINT "avaliacao_motivos_incumprimento_avaliacao_id_avaliacoes_uhd_id_fk" FOREIGN KEY ("avaliacao_id") REFERENCES "public"."avaliacoes_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacao_motivos_incumprimento" ADD CONSTRAINT "avaliacao_motivos_incumprimento_motivo_motivos_incumprimento_codigo_fk" FOREIGN KEY ("motivo") REFERENCES "public"."motivos_incumprimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_avaliador_medico_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("avaliador_medico_utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_avaliador_enfermeiro_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("avaliador_enfermeiro_utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recusa_motivos" ADD CONSTRAINT "recusa_motivos_recusa_id_registos_recusa_id_fk" FOREIGN KEY ("recusa_id") REFERENCES "public"."registos_recusa"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recusa_motivos" ADD CONSTRAINT "recusa_motivos_motivo_motivos_incumprimento_codigo_fk" FOREIGN KEY ("motivo") REFERENCES "public"."motivos_incumprimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registos_recusa" ADD CONSTRAINT "registos_recusa_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registos_recusa" ADD CONSTRAINT "registos_recusa_avaliacao_id_avaliacoes_uhd_id_fk" FOREIGN KEY ("avaliacao_id") REFERENCES "public"."avaliacoes_uhd"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registos_recusa" ADD CONSTRAINT "registos_recusa_motivo_motivos_incumprimento_codigo_fk" FOREIGN KEY ("motivo") REFERENCES "public"."motivos_incumprimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registos_recusa" ADD CONSTRAINT "registos_recusa_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registos_recusa" ADD CONSTRAINT "registos_recusa_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "avaliacoes_uhd_candidato" ON "avaliacoes_uhd" USING btree ("candidato_id");--> statement-breakpoint
CREATE INDEX "avaliacoes_uhd_episodio" ON "avaliacoes_uhd" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "registos_recusa_candidato" ON "registos_recusa" USING btree ("candidato_id");--> statement-breakpoint
CREATE INDEX "registos_recusa_avaliacao" ON "registos_recusa" USING btree ("avaliacao_id");