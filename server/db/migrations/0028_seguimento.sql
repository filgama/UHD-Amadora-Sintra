CREATE TABLE "idas_su" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "idas_su_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"saiu_em" timestamp with time zone NOT NULL,
	"causa" text NOT NULL,
	"voltou_em" timestamp with time zone,
	"voltou_por" text,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "idas_su_volta" CHECK (("idas_su"."voltou_em" is null) = ("idas_su"."voltou_por" is null))
);
--> statement-breakpoint
CREATE TABLE "rastreios_nutricionais" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "rastreios_nutricionais_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"em_risco" boolean NOT NULL,
	"autor_id" text,
	"autor_nome" text NOT NULL,
	"criado_em" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "respostas_satisfacao" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"mes" date NOT NULL,
	"respondente" text NOT NULL,
	"nota" integer NOT NULL,
	CONSTRAINT "respostas_satisfacao_mes" CHECK (extract(day from "respostas_satisfacao"."mes") = 1),
	CONSTRAINT "respostas_satisfacao_respondente" CHECK ("respostas_satisfacao"."respondente" in ('doente', 'cuidador')),
	CONSTRAINT "respostas_satisfacao_nota" CHECK ("respostas_satisfacao"."nota" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "idas_su" ADD CONSTRAINT "idas_su_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idas_su" ADD CONSTRAINT "idas_su_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rastreios_nutricionais" ADD CONSTRAINT "rastreios_nutricionais_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rastreios_nutricionais" ADD CONSTRAINT "rastreios_nutricionais_autor_id_utilizadores_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."utilizadores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idas_su_episodio" ON "idas_su" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "rastreios_nutricionais_episodio" ON "rastreios_nutricionais" USING btree ("episodio_id");