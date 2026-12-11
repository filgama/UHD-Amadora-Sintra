CREATE TYPE "public"."sexo_doente" AS ENUM('M', 'F');--> statement-breakpoint
CREATE TYPE "public"."concelho_morada" AS ENUM('Amadora', 'Sintra', 'Outro');--> statement-breakpoint
CREATE TYPE "public"."confianca_geocoder" AS ENUM('alta', 'baixa');--> statement-breakpoint
CREATE TYPE "public"."estado_triagem" AS ENUM('pendente', 'admitido', 'recusado');--> statement-breakpoint
CREATE TYPE "public"."tipo_hl7" AS ENUM('ADT^A04', 'ADT^A08', 'ORU^R01');--> statement-breakpoint
CREATE TABLE "doentes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"processo" text NOT NULL,
	"nome" text NOT NULL,
	"data_nascimento" date NOT NULL,
	"sexo" "sexo_doente" NOT NULL,
	"morada_fiscal_hl7" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "doentes_processo_unique" UNIQUE("processo"),
	CONSTRAINT "doentes_processo" CHECK (length(trim("doentes"."processo")) > 0),
	CONSTRAINT "doentes_nome" CHECK (length(trim("doentes"."nome")) > 0)
);
--> statement-breakpoint
CREATE TABLE "moradas_internamento" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"texto" text NOT NULL,
	"codigo_postal" text NOT NULL,
	"freguesia" text NOT NULL,
	"concelho" "concelho_morada" NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"confianca_geocoder" "confianca_geocoder" NOT NULL,
	"pin_confirmado_manualmente" boolean NOT NULL,
	CONSTRAINT "moradas_internamento_lat" CHECK ("moradas_internamento"."lat" between -90 and 90),
	CONSTRAINT "moradas_internamento_lon" CHECK ("moradas_internamento"."lon" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "candidato_procedimentos" (
	"candidato_id" text NOT NULL,
	"procedimento" text NOT NULL,
	"ordem" integer NOT NULL,
	CONSTRAINT "candidato_procedimentos_candidato_id_procedimento_pk" PRIMARY KEY("candidato_id","procedimento")
);
--> statement-breakpoint
CREATE TABLE "candidato_validacoes_personalizadas" (
	"candidato_id" text NOT NULL,
	"chave" text NOT NULL,
	"ordem" integer NOT NULL,
	"valor" boolean NOT NULL,
	CONSTRAINT "candidato_validacoes_personalizadas_candidato_id_chave_pk" PRIMARY KEY("candidato_id","chave")
);
--> statement-breakpoint
CREATE TABLE "candidatos_su" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "candidatos_su_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"doente_id" text NOT NULL,
	"morada_id" text NOT NULL,
	"diagnostico" text NOT NULL,
	"codigo_diagnostico" text NOT NULL,
	"criterio_exclusao_absoluta" text,
	"janela_inicio" time NOT NULL,
	"janela_fim" time NOT NULL,
	"competencia_necessaria" "competencia_clinica" NOT NULL,
	"duracao_visita_min" integer NOT NULL,
	"estado_triagem" "estado_triagem" NOT NULL,
	"motivo_recusa" text,
	"cuidador_24h" boolean NOT NULL,
	"condicoes_habitacao" boolean NOT NULL,
	"consentimento_informado" boolean NOT NULL,
	"contacto_validado" boolean NOT NULL,
	"telefone_contacto" text NOT NULL,
	"observacoes_validacao" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "candidatos_su_duracao" CHECK ("candidatos_su"."duracao_visita_min" > 0)
);
--> statement-breakpoint
CREATE TABLE "mensagens_hl7" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"candidato_id" text NOT NULL,
	"tipo" "tipo_hl7" NOT NULL,
	"hora" time NOT NULL,
	"bruto" text NOT NULL,
	CONSTRAINT "mensagens_hl7_candidato_id_unique" UNIQUE("candidato_id")
);
--> statement-breakpoint
CREATE TABLE "sinais_vitais" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "sinais_vitais_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"candidato_id" text,
	"episodio_id" text,
	"pas" integer NOT NULL,
	"pad" integer NOT NULL,
	"fc" integer NOT NULL,
	"spo2" integer NOT NULL,
	"temp" double precision NOT NULL,
	"lactato" double precision,
	"pcr" double precision,
	"registado_em_rotulo" text NOT NULL,
	"registado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sinais_vitais_pas" CHECK ("sinais_vitais"."pas" between 40 and 300),
	CONSTRAINT "sinais_vitais_pad" CHECK ("sinais_vitais"."pad" between 20 and 200),
	CONSTRAINT "sinais_vitais_fc" CHECK ("sinais_vitais"."fc" between 20 and 250),
	CONSTRAINT "sinais_vitais_spo2" CHECK ("sinais_vitais"."spo2" between 50 and 100),
	CONSTRAINT "sinais_vitais_temp" CHECK ("sinais_vitais"."temp" between 30 and 45)
);
--> statement-breakpoint
ALTER TABLE "equipas" ADD COLUMN "ordem_insercao" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "equipas_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "doentes" ADD CONSTRAINT "doentes_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doentes" ADD CONSTRAINT "doentes_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidato_procedimentos" ADD CONSTRAINT "candidato_procedimentos_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidato_procedimentos" ADD CONSTRAINT "candidato_procedimentos_procedimento_tipos_procedimento_codigo_fk" FOREIGN KEY ("procedimento") REFERENCES "public"."tipos_procedimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidato_validacoes_personalizadas" ADD CONSTRAINT "candidato_validacoes_personalizadas_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidatos_su" ADD CONSTRAINT "candidatos_su_doente_id_doentes_id_fk" FOREIGN KEY ("doente_id") REFERENCES "public"."doentes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidatos_su" ADD CONSTRAINT "candidatos_su_morada_id_moradas_internamento_id_fk" FOREIGN KEY ("morada_id") REFERENCES "public"."moradas_internamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidatos_su" ADD CONSTRAINT "candidatos_su_motivo_recusa_motivos_incumprimento_codigo_fk" FOREIGN KEY ("motivo_recusa") REFERENCES "public"."motivos_incumprimento"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidatos_su" ADD CONSTRAINT "candidatos_su_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidatos_su" ADD CONSTRAINT "candidatos_su_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens_hl7" ADD CONSTRAINT "mensagens_hl7_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sinais_vitais" ADD CONSTRAINT "sinais_vitais_candidato_id_candidatos_su_id_fk" FOREIGN KEY ("candidato_id") REFERENCES "public"."candidatos_su"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "candidatos_su_doente" ON "candidatos_su" USING btree ("doente_id");--> statement-breakpoint
CREATE INDEX "sinais_vitais_candidato" ON "sinais_vitais" USING btree ("candidato_id","registado_em");--> statement-breakpoint
CREATE INDEX "sinais_vitais_episodio" ON "sinais_vitais" USING btree ("episodio_id","registado_em");