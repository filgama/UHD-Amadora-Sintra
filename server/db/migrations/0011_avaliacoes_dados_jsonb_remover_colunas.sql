ALTER TABLE "avaliacao_motivos_incumprimento" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "avaliacao_motivos_incumprimento" CASCADE;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP CONSTRAINT "avaliacoes_sim_obrigatorios";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP CONSTRAINT "avaliacoes_sim_data_transferencia";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP CONSTRAINT "avaliacoes_outro_transporte";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP CONSTRAINT "avaliacoes_limites_texto";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ALTER COLUMN "dados" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "data_consentimento_informado";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "contacto_doente";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "cuidador_nao_aplicavel_autonomo";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "cuidador_nome";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "cuidador_parentesco";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "cuidador_telefone";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "cuidador_telemovel";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "condicoes_habitabilidade";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "condicoes_habitabilidade_justificacao";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "rua_av_travessa";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "numero_andar";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "freguesia_localidade_cp";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "ponto_referencia";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "terapeutica_disponivel";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "terapeutica_justificacao";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "mcdts_programados";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "mcdts_justificacao";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "articulacao_outras_especialidades";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "articulacao_justificacao";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "dispositivos_medicos_disponiveis";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "dispositivos_justificacao";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "estabilidade_clinica";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "tipo_transporte";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "outro_tipo_transporte";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "outros_motivos_texto";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" DROP COLUMN "observacoes";--> statement-breakpoint
ALTER TABLE "avaliacoes_uhd" ADD CONSTRAINT "avaliacoes_uhd_dados_objeto" CHECK (jsonb_typeof("avaliacoes_uhd"."dados") = 'object');--> statement-breakpoint
DROP TYPE "public"."parentesco_cuidador";
--> statement-breakpoint
-- Exportação: uma linha por avaliação, uma coluna por campo de `dados` ('' → NULL).
CREATE VIEW "v_avaliacoes_uhd" AS SELECT
	a."id",
	a."ordem_insercao",
	a."candidato_id",
	a."episodio_id",
	a."processo",
	a."nome_doente",
	a."diagnostico",
	a."registado_em_rotulo",
	a."registado_por_nome",
	a."registado_por_mecanografico",
	a."tipo_avaliacao",
	a."admissao_uhd",
	a."data_transferencia_prevista",
	a."avaliador_medico_nome",
	a."avaliador_medico_mecanografico",
	a."avaliador_enfermeiro_nome",
	a."avaliador_enfermeiro_mecanografico",
	a."versao",
	a."criado_em",
	a."atualizado_em",
	NULLIF(a."dados"->>'dataConsentimentoInformado', '')::date AS "data_consentimento_informado",
	(a."dados"->>'cuidadorNaoAplicavelAutonomo')::boolean AS "cuidador_nao_aplicavel_autonomo",
	NULLIF(a."dados"->>'contactoDoente', '') AS "contacto_doente",
	NULLIF(a."dados"->>'cuidadorNome', '') AS "cuidador_nome",
	NULLIF(a."dados"->>'cuidadorParentesco', '') AS "cuidador_parentesco",
	NULLIF(a."dados"->>'cuidadorTelefone', '') AS "cuidador_telefone",
	NULLIF(a."dados"->>'cuidadorTelemovel', '') AS "cuidador_telemovel",
	NULLIF(a."dados"->>'condicoesHabitabilidade', '') AS "condicoes_habitabilidade",
	NULLIF(a."dados"->>'condicoesHabitabilidadeJustificacao', '') AS "condicoes_habitabilidade_justificacao",
	NULLIF(a."dados"->>'ruaAvTravessa', '') AS "rua_av_travessa",
	NULLIF(a."dados"->>'numeroAndar', '') AS "numero_andar",
	NULLIF(a."dados"->>'freguesiaLocalidadeCP', '') AS "freguesia_localidade_cp",
	NULLIF(a."dados"->>'pontoReferencia', '') AS "ponto_referencia",
	NULLIF(a."dados"->>'terapeuticaDisponivel', '') AS "terapeutica_disponivel",
	NULLIF(a."dados"->>'terapeuticaJustificacao', '') AS "terapeutica_justificacao",
	NULLIF(a."dados"->>'mcdtsProgramados', '') AS "mcdts_programados",
	NULLIF(a."dados"->>'mcdtsJustificacao', '') AS "mcdts_justificacao",
	NULLIF(a."dados"->>'articulacaoOutrasEspecialidades', '') AS "articulacao_outras_especialidades",
	NULLIF(a."dados"->>'articulacaoJustificacao', '') AS "articulacao_justificacao",
	NULLIF(a."dados"->>'dispositivosMedicosDisponiveis', '') AS "dispositivos_medicos_disponiveis",
	NULLIF(a."dados"->>'dispositivosJustificacao', '') AS "dispositivos_justificacao",
	NULLIF(a."dados"->>'estabilidadeClinica', '') AS "estabilidade_clinica",
	NULLIF(a."dados"->>'tipoTransporte', '') AS "tipo_transporte",
	NULLIF(a."dados"->>'outroTipoTransporte', '') AS "outro_tipo_transporte",
	NULLIF(a."dados"->>'outrosMotivosTexto', '') AS "outros_motivos_texto",
	NULLIF(a."dados"->>'observacoes', '') AS "observacoes",
	(SELECT COALESCE(string_agg(m.v, '; ' ORDER BY m.o), '') FROM jsonb_array_elements_text(a."dados"->'motivosIncumprimento') WITH ORDINALITY AS m(v, o)) AS "motivos_incumprimento"
FROM "avaliacoes_uhd" a;
