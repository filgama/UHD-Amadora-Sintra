CREATE TABLE "auditoria_politica" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "auditoria_politica_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"versao_politica" text NOT NULL,
	"autor_nome" text NOT NULL,
	"autor_cargo" text NOT NULL,
	"timestamp_rotulo" text NOT NULL,
	"resumo_alteracao" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text
);
--> statement-breakpoint
CREATE TABLE "criterio_valores_permitidos" (
	"politica_id" text NOT NULL,
	"criterio_id" text NOT NULL,
	"ordem" integer NOT NULL,
	"valor" text NOT NULL,
	CONSTRAINT "criterio_valores_permitidos_pk" PRIMARY KEY("politica_id","criterio_id","ordem"),
	CONSTRAINT "criterio_valores_permitidos_ordem" CHECK ("criterio_valores_permitidos"."ordem" >= 0)
);
--> statement-breakpoint
CREATE TABLE "criterios_elegibilidade" (
	"politica_id" text NOT NULL,
	"id" text NOT NULL,
	"ordem" integer NOT NULL,
	"categoria" text NOT NULL,
	"label" text NOT NULL,
	"descricao" text NOT NULL,
	"parametro" text NOT NULL,
	"operador" text NOT NULL,
	"valor_min" double precision,
	"valor_max" double precision,
	"unidade" text,
	"severidade_falha" text NOT NULL,
	"ativo" boolean NOT NULL,
	"origem" text NOT NULL,
	CONSTRAINT "criterios_elegibilidade_pk" PRIMARY KEY("politica_id","id"),
	CONSTRAINT "criterios_elegibilidade_categoria" CHECK ("criterios_elegibilidade"."categoria" in ('diagnostico','estabilidade','geografia','idade','social')),
	CONSTRAINT "criterios_elegibilidade_parametro" CHECK ("criterios_elegibilidade"."parametro" in ('idade','pas','fc','spo2','temp','lactato','pcr','tempo_conducao','concelho','diagnostico_lista','exclusao_absoluta','geocoder_pin','validacao_social','checklist_personalizado')),
	CONSTRAINT "criterios_elegibilidade_operador" CHECK ("criterios_elegibilidade"."operador" in ('>=','<=','entre','pertence','obrigatorio')),
	CONSTRAINT "criterios_elegibilidade_severidade" CHECK ("criterios_elegibilidade"."severidade_falha" in ('exclusao','validacao')),
	CONSTRAINT "criterios_elegibilidade_origem" CHECK ("criterios_elegibilidade"."origem" in ('dgs','hospital')),
	CONSTRAINT "criterios_elegibilidade_ordem_positiva" CHECK ("criterios_elegibilidade"."ordem" >= 0),
	CONSTRAINT "criterios_elegibilidade_intervalo" CHECK ("criterios_elegibilidade"."valor_min" is null or "criterios_elegibilidade"."valor_max" is null or "criterios_elegibilidade"."valor_min" <= "criterios_elegibilidade"."valor_max")
);
--> statement-breakpoint
CREATE TABLE "diagnosticos_elegiveis" (
	"politica_id" text NOT NULL,
	"codigo" text NOT NULL,
	"ordem" integer NOT NULL,
	"nome" text NOT NULL,
	CONSTRAINT "diagnosticos_elegiveis_pk" PRIMARY KEY("politica_id","codigo"),
	CONSTRAINT "diagnosticos_elegiveis_ordem_positiva" CHECK ("diagnosticos_elegiveis"."ordem" >= 0)
);
--> statement-breakpoint
CREATE TABLE "politicas_elegibilidade" (
	"id" text PRIMARY KEY NOT NULL,
	"ativa" boolean NOT NULL,
	"nome" text NOT NULL,
	"norma_referencia" text NOT NULL,
	"atualizado_por_rotulo" text NOT NULL,
	"atualizado_em_rotulo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "politicas_elegibilidade_id" CHECK (length(trim("politicas_elegibilidade"."id")) > 0)
);
--> statement-breakpoint
ALTER TABLE "auditoria_politica" ADD CONSTRAINT "auditoria_politica_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterio_valores_permitidos" ADD CONSTRAINT "criterio_valores_permitidos_criterio_fk" FOREIGN KEY ("politica_id","criterio_id") REFERENCES "public"."criterios_elegibilidade"("politica_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "criterios_elegibilidade" ADD CONSTRAINT "criterios_elegibilidade_politica_id_politicas_elegibilidade_id_fk" FOREIGN KEY ("politica_id") REFERENCES "public"."politicas_elegibilidade"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagnosticos_elegiveis" ADD CONSTRAINT "diagnosticos_elegiveis_politica_id_politicas_elegibilidade_id_fk" FOREIGN KEY ("politica_id") REFERENCES "public"."politicas_elegibilidade"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politicas_elegibilidade" ADD CONSTRAINT "politicas_elegibilidade_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "politicas_elegibilidade" ADD CONSTRAINT "politicas_elegibilidade_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auditoria_politica_ordem" ON "auditoria_politica" USING btree ("ordem_insercao");--> statement-breakpoint
CREATE UNIQUE INDEX "criterios_elegibilidade_ordem" ON "criterios_elegibilidade" USING btree ("politica_id","ordem");--> statement-breakpoint
CREATE UNIQUE INDEX "diagnosticos_elegiveis_ordem" ON "diagnosticos_elegiveis" USING btree ("politica_id","ordem");--> statement-breakpoint
CREATE UNIQUE INDEX "politicas_elegibilidade_uma_ativa" ON "politicas_elegibilidade" USING btree ("ativa") WHERE "politicas_elegibilidade"."ativa";