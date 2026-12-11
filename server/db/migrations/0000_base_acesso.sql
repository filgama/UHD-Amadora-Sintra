CREATE TYPE "public"."competencia_clinica" AS ENUM('enfermeiro_especialista', 'medico', 'assistente_social');--> statement-breakpoint
CREATE TYPE "public"."role_utilizador" AS ENUM('enfermeiro_uhd', 'medico_uhd', 'direcao_clinica', 'informatica_it');--> statement-breakpoint
CREATE TABLE "auditoria_acessos" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"utilizador_id" text,
	"acao" text NOT NULL,
	"entidade" text,
	"entidade_id" text,
	"ip" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comandos_processados" (
	"id_comando" text PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"utilizador_id" text,
	"processado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessoes" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" json NOT NULL,
	"expire" timestamp (6) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "utilizador_grupos_ad" (
	"utilizador_id" text NOT NULL,
	"grupo_ad" text NOT NULL,
	"ordem" integer NOT NULL,
	CONSTRAINT "utilizador_grupos_ad_utilizador_id_grupo_ad_pk" PRIMARY KEY("utilizador_id","grupo_ad")
);
--> statement-breakpoint
CREATE TABLE "utilizadores" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nome" text NOT NULL,
	"cargo" text NOT NULL,
	"upn" text NOT NULL,
	"sam_account_name" text NOT NULL,
	"numero_mecanografico" text NOT NULL,
	"role" "role_utilizador" NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "utilizadores_upn_unique" UNIQUE("upn"),
	CONSTRAINT "utilizadores_sam_account_name_unique" UNIQUE("sam_account_name"),
	CONSTRAINT "utilizadores_numero_mecanografico_unique" UNIQUE("numero_mecanografico")
);
--> statement-breakpoint
CREATE TABLE "motivos_incumprimento" (
	"codigo" text PRIMARY KEY NOT NULL,
	"descricao" text NOT NULL,
	"ordem" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tipos_procedimento" (
	"codigo" text PRIMARY KEY NOT NULL,
	"descricao" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracao_it" (
	"id" integer PRIMARY KEY NOT NULL,
	"dominio_ad" text NOT NULL,
	"endpoint_ad" text NOT NULL,
	"grupo_ad_direcao_clinica" text NOT NULL,
	"grupo_ad_informatica_it" text NOT NULL,
	"endpoint_mirth_mllp" text NOT NULL,
	"endpoint_motor_rotas" text NOT NULL,
	"endpoint_geocoder_photon" text NOT NULL,
	"raio_geofence_metros" integer NOT NULL,
	"retencao_cache_horas" integer NOT NULL,
	"timeout_clinico_minutos" integer NOT NULL,
	"timeout_backoffice_it_minutos" integer NOT NULL,
	"timeout_terreno_pin_minutos" integer NOT NULL,
	"aviso_pre_timeout_segundos" integer NOT NULL,
	"endpoint_health_rede_hff" text NOT NULL,
	"raio_geofence_hospital_metros" integer NOT NULL,
	"intervalo_check_rede_segundos" integer NOT NULL,
	"sincronizacao_automatica_rede_hff" boolean NOT NULL,
	"atualizado_por_rotulo" text NOT NULL,
	"atualizado_em_rotulo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "configuracao_it_linha_unica" CHECK ("configuracao_it"."id" = 1),
	CONSTRAINT "configuracao_it_dominio_ad" CHECK (length(trim("configuracao_it"."dominio_ad")) > 0),
	CONSTRAINT "configuracao_it_endpoint_ad" CHECK (length(trim("configuracao_it"."endpoint_ad")) > 0),
	CONSTRAINT "configuracao_it_endpoint_mirth" CHECK (length(trim("configuracao_it"."endpoint_mirth_mllp")) > 0),
	CONSTRAINT "configuracao_it_endpoint_rotas" CHECK (length(trim("configuracao_it"."endpoint_motor_rotas")) > 0),
	CONSTRAINT "configuracao_it_endpoint_health" CHECK (length(trim("configuracao_it"."endpoint_health_rede_hff")) > 0),
	CONSTRAINT "configuracao_it_raio_geofence" CHECK ("configuracao_it"."raio_geofence_metros" between 50 and 500),
	CONSTRAINT "configuracao_it_retencao_cache" CHECK ("configuracao_it"."retencao_cache_horas" between 1 and 72),
	CONSTRAINT "configuracao_it_timeout_clinico" CHECK ("configuracao_it"."timeout_clinico_minutos" between 5 and 120),
	CONSTRAINT "configuracao_it_timeout_backoffice" CHECK ("configuracao_it"."timeout_backoffice_it_minutos" between 5 and 60),
	CONSTRAINT "configuracao_it_timeout_terreno" CHECK ("configuracao_it"."timeout_terreno_pin_minutos" between 5 and 60),
	CONSTRAINT "configuracao_it_aviso_timeout" CHECK ("configuracao_it"."aviso_pre_timeout_segundos" between 15 and 180),
	CONSTRAINT "configuracao_it_raio_hospital" CHECK ("configuracao_it"."raio_geofence_hospital_metros" between 100 and 1000),
	CONSTRAINT "configuracao_it_intervalo_rede" CHECK ("configuracao_it"."intervalo_check_rede_segundos" between 10 and 300)
);
--> statement-breakpoint
ALTER TABLE "auditoria_acessos" ADD CONSTRAINT "auditoria_acessos_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comandos_processados" ADD CONSTRAINT "comandos_processados_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilizador_grupos_ad" ADD CONSTRAINT "utilizador_grupos_ad_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilizadores" ADD CONSTRAINT "utilizadores_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilizadores" ADD CONSTRAINT "utilizadores_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracao_it" ADD CONSTRAINT "configuracao_it_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracao_it" ADD CONSTRAINT "configuracao_it_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_sessoes_expire" ON "sessoes" USING btree ("expire");