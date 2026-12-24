CREATE TABLE "ambiente_base" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"treino" boolean NOT NULL,
	CONSTRAINT "ambiente_base_uma_linha" CHECK ("ambiente_base"."id" = 1)
);
