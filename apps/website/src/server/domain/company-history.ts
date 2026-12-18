import { randomUUID } from 'node:crypto';
import type { Transaction } from '@heritage/database';

import { DomainError, MAX_AMOUNT } from './rules';
import { brusselsDay, isoDay, parseIsoDay } from './time';

export interface CompanyHistoryInput {
  asOf: string;
  gross: string;
  company: string;
  group: string;
  operations: string;
  completed: boolean;
  operationKey: string;
  /** Total remplacé, tel que vu par le propriétaire (évite d'écraser une déclaration plus récente). */
  expectedId: string | null;
}

function integer(raw: string, label: string) {
  const text = raw.trim().replace(/\s/g, '');
  if (!/^\d+$/.test(text)) throw new DomainError(`${label} : saisis un entier, sans décimales.`);
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT)
    throw new DomainError(`${label} : valeur hors limites.`);
  return value;
}

/** Contrôles de `backend/company_history.py` (`validate_history`). */
export function validateCompanyHistory(input: CompanyHistoryInput, now = new Date()) {
  const gross = integer(input.gross, 'Montant total');
  const company = integer(input.company, 'Part entreprise');
  const group = integer(input.group, 'Part groupes');
  const operations = integer(input.operations, 'Nombre d’opérations');
  if (company + group > gross)
    throw new DomainError('Les parts entreprise et groupes dépassent le montant total.');
  if (Boolean(operations) !== Boolean(gross)) {
    throw new DomainError('Le nombre d’opérations ne correspond pas au montant déclaré.');
  }
  if (!input.completed)
    throw new DomainError('Confirme que les opérations du total de départ sont terminées.');
  const asOf = parseIsoDay(input.asOf);
  if (!asOf) throw new DomainError('Indique la date de référence au format AAAA-MM-JJ.');
  if (asOf > brusselsDay(now))
    throw new DomainError('La date de référence ne peut pas être dans le futur.');
  if (!/^[A-Za-z0-9_:/.-]{1,128}$/.test(input.operationKey)) {
    throw new DomainError('La clé de la déclaration est invalide.');
  }
  return { gross, company, group, operations, asOf };
}

/**
 * Nouvelle référence du total de l'entreprise. Les lignes sont permanentes (la base refuse toute
 * modification) ; la plus récente s'applique. Les dossiers déjà présents sont marqués comme compris
 * dans ce total, avec leur montant du moment (0 s'ils sont annulés).
 */
export async function declareCompanyHistory(
  tx: Transaction,
  actorId: string,
  input: CompanyHistoryInput,
  now = new Date(),
) {
  const values = validateCompanyHistory(input, now);
  const previous = await tx.companyHistory.findUnique({
    where: { recordedBy_operationKey: { recordedBy: actorId, operationKey: input.operationKey } },
  });
  if (previous) {
    const same =
      Number(previous.gross) === values.gross &&
      Number(previous.company) === values.company &&
      Number(previous.group) === values.group &&
      Number(previous.operations) === values.operations &&
      isoDay(previous.asOf) === isoDay(values.asOf);
    if (!same) throw new DomainError('Cette clé a déjà servi à une autre déclaration.', 409);
    return { duplicate: true, id: previous.id, before: null };
  }
  const current = await tx.companyHistory.findFirst({ orderBy: { recordedAt: 'desc' } });
  if ((current?.id ?? null) !== input.expectedId) {
    throw new DomainError('Le total a changé. Recharge la déclaration avant de la remplacer.', 409);
  }
  const id = randomUUID().replaceAll('-', '');
  await tx.companyHistory.create({
    data: {
      id,
      gross: BigInt(values.gross),
      company: BigInt(values.company),
      group: BigInt(values.group),
      operations: BigInt(values.operations),
      asOf: values.asOf,
      recordedAt: now,
      recordedBy: actorId,
      operationKey: input.operationKey,
    },
  });
  await tx.$executeRaw`UPDATE "Sale" SET "openingRef" = ${id},
    "openingAmount" = CASE WHEN "status" = 'cancelled' THEN 0 ELSE "amount" END`;
  return {
    duplicate: false,
    id,
    before: current && {
      id: current.id,
      gross: Number(current.gross),
      company: Number(current.company),
      group: Number(current.group),
      operations: Number(current.operations),
      asOf: isoDay(current.asOf),
    },
  };
}
