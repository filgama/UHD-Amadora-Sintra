CREATE TYPE "public"."turno_equipa" AS ENUM('Manha', 'Tarde');--> statement-breakpoint
CREATE TABLE "equipa_competencias" (
	"equipa_id" text NOT NULL,
	"competencia" "competencia_clinica" NOT NULL,
	"ordem" integer NOT NULL,
	CONSTRAINT "equipa_competencias_equipa_id_competencia_pk" PRIMARY KEY("equipa_id","competencia")
);
--> statement-breakpoint
CREATE TABLE "equipa_membros" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"equipa_id" text NOT NULL,
	"ordem" integer NOT NULL,
	"nome" text NOT NULL,
	"utilizador_id" text
);
--> statement-breakpoint
CREATE TABLE "equipas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nome" text NOT NULL,
	"viatura" text NOT NULL,
	"turno" "turno_equipa" NOT NULL,
	"hora_saida" time NOT NULL,
	"hora_fim_turno" time NOT NULL,
	"ativa" boolean NOT NULL,
	"telefone" text NOT NULL,
	"ultima_lat" double precision NOT NULL,
	"ultima_lon" double precision NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "equipas_nome" CHECK (length(trim("equipas"."nome")) > 0),
	CONSTRAINT "equipas_ultima_lat" CHECK ("equipas"."ultima_lat" between -90 and 90),
	CONSTRAINT "equipas_ultima_lon" CHECK ("equipas"."ultima_lon" between -180 and 180)
);
--> statement-breakpoint
ALTER TABLE "equipa_competencias" ADD CONSTRAINT "equipa_competencias_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipa_membros" ADD CONSTRAINT "equipa_membros_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipa_membros" ADD CONSTRAINT "equipa_membros_utilizador_id_utilizadores_id_fk" FOREIGN KEY ("utilizador_id") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipas" ADD CONSTRAINT "equipas_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipas" ADD CONSTRAINT "equipas_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "equipa_membros_equipa_ordem" ON "equipa_membros" USING btree ("equipa_id","ordem");