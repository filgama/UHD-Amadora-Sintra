-- Episódios admitidos a partir de um candidato passam a apontar para o doente do candidato.
-- Antes, a admissão gravava o processo UHD como outro doente; esse número fica em numero_processo_uhd.
CREATE TEMP TABLE "episodios_a_unificar" ON COMMIT DROP AS
SELECT e."id" AS "episodio_id", e."doente_id" AS "doente_antigo", c."doente_id" AS "doente_novo", d."processo" AS "processo_uhd"
FROM "episodios_uhd" e
JOIN "candidatos_su" c ON c."id" = e."candidato_origem_id"
JOIN "doentes" d ON d."id" = e."doente_id"
WHERE e."doente_id" <> c."doente_id";--> statement-breakpoint
UPDATE "episodios_uhd" e SET "numero_processo_uhd" = u."processo_uhd", "doente_id" = u."doente_novo"
FROM "episodios_a_unificar" u WHERE e."id" = u."episodio_id";--> statement-breakpoint
UPDATE "sinais_vitais" sv SET "doente_id" = u."doente_novo"
FROM "episodios_a_unificar" u WHERE sv."episodio_id" = u."episodio_id";--> statement-breakpoint
DELETE FROM "doentes" d
WHERE d."id" IN (SELECT "doente_antigo" FROM "episodios_a_unificar")
  AND NOT EXISTS (SELECT 1 FROM "episodios_uhd" e WHERE e."doente_id" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "candidatos_su" c WHERE c."doente_id" = d."id")
  AND NOT EXISTS (SELECT 1 FROM "sinais_vitais" sv WHERE sv."doente_id" = d."id");
