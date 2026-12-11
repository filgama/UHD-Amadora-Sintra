import { boolean, check, date, doublePrecision, pgEnum, pgTable, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria, sexoDoente } from './comum';

export const concelhoMorada = pgEnum('concelho_morada', ['Amadora', 'Sintra', 'Outro']);
export const confiancaGeocoder = pgEnum('confianca_geocoder', ['alta', 'baixa']);

/** Identidade única do doente (por `processo`); candidatos, episódios, etc. referenciam-na. */
export const doentes = pgTable(
  'doentes',
  {
    id: chavePrimaria(),
    processo: text('processo').notNull().unique(),
    nome: text('nome').notNull(),
    dataNascimento: date('data_nascimento').notNull(),
    sexo: sexoDoente('sexo').notNull(),
    moradaFiscalHl7: text('morada_fiscal_hl7').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('doentes_processo', sql`length(trim(${t.processo})) > 0`),
    check('doentes_nome', sql`length(trim(${t.nome})) > 0`),
  ]
);

export const moradasInternamento = pgTable(
  'moradas_internamento',
  {
    id: chavePrimaria(),
    texto: text('texto').notNull(),
    codigoPostal: text('codigo_postal').notNull(),
    freguesia: text('freguesia').notNull(),
    concelho: concelhoMorada('concelho').notNull(),
    lat: doublePrecision('lat').notNull(),
    lon: doublePrecision('lon').notNull(),
    confiancaGeocoder: confiancaGeocoder('confianca_geocoder').notNull(),
    pinConfirmadoManualmente: boolean('pin_confirmado_manualmente').notNull(),
  },
  (t) => [
    check('moradas_internamento_lat', sql`${t.lat} between -90 and 90`),
    check('moradas_internamento_lon', sql`${t.lon} between -180 and 180`),
  ]
);
