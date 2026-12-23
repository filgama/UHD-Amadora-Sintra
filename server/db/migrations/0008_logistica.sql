CREATE TYPE "public"."estado_amostra" AS ENUM('em_colheita', 'em_transporte', 'entregue_laboratorio');--> statement-breakpoint
CREATE TYPE "public"."estado_equipamento" AS ENUM('em_domicilio', 'recolhido', 'higienizacao_qa', 'pronto');--> statement-breakpoint
CREATE TABLE "amostras_biologicas" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "amostras_biologicas_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"episodio_id" text NOT NULL,
	"equipa_id" text NOT NULL,
	"tipo_analise" text NOT NULL,
	"refrigerada" boolean NOT NULL,
	"colhida_em" timestamp with time zone NOT NULL,
	"limite_estabilidade_min" integer NOT NULL,
	"estado" "estado_amostra" NOT NULL,
	"entregue_em" time,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "amostras_limite" CHECK ("amostras_biologicas"."limite_estabilidade_min" > 0)
);
--> statement-breakpoint
CREATE TABLE "equipamentos" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ordem_insercao" bigint GENERATED ALWAYS AS IDENTITY (sequence name "equipamentos_ordem_insercao_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"codigo_patrimonio" text NOT NULL,
	"nome" text NOT NULL,
	"episodio_id" text,
	"equipa_id" text,
	"estado" "estado_equipamento" NOT NULL,
	"ultima_atualizacao_rotulo" text NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" text,
	"atualizado_por" text,
	CONSTRAINT "equipamentos_codigo_patrimonio_unique" UNIQUE("codigo_patrimonio")
);
--> statement-breakpoint
CREATE TABLE "indicadores_diarios" (
	"data" date PRIMARY KEY NOT NULL,
	"km_poupados" numeric(8, 1) NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" text
);
--> statement-breakpoint
CREATE TABLE "mala_verificacoes" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"data" date NOT NULL,
	"item_chave" text NOT NULL,
	"verificado" boolean NOT NULL,
	"verificado_por" text,
	"verificado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mala_verificacoes_data_item" UNIQUE("data","item_chave")
);
--> statement-breakpoint
ALTER TABLE "amostras_biologicas" ADD CONSTRAINT "amostras_biologicas_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amostras_biologicas" ADD CONSTRAINT "amostras_biologicas_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amostras_biologicas" ADD CONSTRAINT "amostras_biologicas_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "amostras_biologicas" ADD CONSTRAINT "amostras_biologicas_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_episodio_id_episodios_uhd_id_fk" FOREIGN KEY ("episodio_id") REFERENCES "public"."episodios_uhd"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_equipa_id_equipas_id_fk" FOREIGN KEY ("equipa_id") REFERENCES "public"."equipas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_criado_por_utilizadores_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indicadores_diarios" ADD CONSTRAINT "indicadores_diarios_atualizado_por_utilizadores_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mala_verificacoes" ADD CONSTRAINT "mala_verificacoes_verificado_por_utilizadores_id_fk" FOREIGN KEY ("verificado_por") REFERENCES "public"."utilizadores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "amostras_episodio" ON "amostras_biologicas" USING btree ("episodio_id");--> statement-breakpoint
CREATE INDEX "amostras_equipa" ON "amostras_biologicas" USING btree ("equipa_id");--> statement-breakpoint
CREATE INDEX "equipamentos_episodio" ON "equipamentos" USING btree ("episodio_id");