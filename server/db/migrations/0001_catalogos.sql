-- Catálogos de referência (espelham ORDEM_MOTIVOS_INCUMPRIMENTO_HFF, LABELS_MOTIVO_INCUMPRIMENTO_HFF e LABELS_PROCEDIMENTO).
INSERT INTO "motivos_incumprimento" ("codigo", "descricao", "ordem") VALUES
  ('voluntariedade_nao_comprovada', 'Voluntariedade do doente e cuidador não comprovada', 1),
  ('criterios_sociais', 'Critérios sociais, não reunidos', 2),
  ('criterios_clinicos', 'Critérios clínicos, não reunidos', 3),
  ('criterios_geograficos', 'Critérios geográficos, não reunidos', 4),
  ('exequibilidade_nao_garantida', 'A exequibilidade do tratamento não está garantida', 5),
  ('dependencia_substancias_alcool', 'Dependência a substâncias ilícitas ou dependência alcoólica com consumos ativos', 6),
  ('ideacao_suicida_psicose', 'Ideação suicida, agitação psicomotora e/ou psicose aguda', 7),
  ('incapacidade_mental', 'Incapacidade mental do doente e/ou do familiar/cuidador que condicione a compreensão dos cuidados necessários e os tratamentos prescritos', 8),
  ('incapacidade_fisica_emocional', 'Incapacidade física/ emocional que impeça quando necessário, a colaboração do doente ou do seu familiar/cuidador', 9),
  ('sem_vaga_uhd', 'Vaga em UHD não disponível', 10),
  ('outros', 'Outros', 11);
--> statement-breakpoint
INSERT INTO "tipos_procedimento" ("codigo", "descricao") VALUES
  ('antibioterapia_ev', 'Antibioterapia EV 12/12h'),
  ('colheita_analitica', 'Colheita analítica'),
  ('penso_complexo', 'Penso complexo'),
  ('avaliacao_medica', 'Avaliação médica'),
  ('oxigenoterapia_monitor', 'Monitorização O2'),
  ('diuretico_ev', 'Diurético EV');
