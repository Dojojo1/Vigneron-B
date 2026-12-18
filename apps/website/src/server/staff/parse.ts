import type { GameLogEntry } from '@heritage/contracts';

/**
 * Lecture des logs du jeu (ADR 0008). Chaque ligne garde son texte d'origine ; on en tire le type,
 * les deux personnes en jeu (auteur et cible) et les montants. Une ligne qui ne correspond à aucun
 * format connu reste « unknown » : elle est conservée et visible, jamais perdue.
 */

export type GameLogKind =
  | 'wine-sale'
  | 'hire'
  | 'grade'
  | 'fire'
  | 'service-start'
  | 'service-end'
  | 'invoice'
  | 'transfer'
  | 'other-company'
  | 'unknown';

export interface GamePerson {
  gameId: string | null;
  name: string | null;
  discordId: string | null;
  playerName: string | null;
}

export interface ParsedGameLog {
  kind: GameLogKind;
  actor: GamePerson;
  target: GamePerson;
  amount: number | null;
  quantity: number | null;
  details: Record<string, string | number>;
}

const COMPANY = 'vigneron';

const clean = (value: string | undefined) => {
  const text = value?.trim();
  return text ? text : null;
};
const discord = (value: string | undefined) => {
  const text = clean(value);
  return text && /^\d{17,20}$/.test(text) ? text : null;
};
const gameId = (value: string | undefined) => {
  const text = clean(value);
  return text && /^\d{1,12}$/.test(text) ? text : null;
};
const integer = (value: string | undefined) => {
  if (!value) return null;
  const digits = value.replace(/[\s.,]/g, '');
  return /^-?\d{1,15}$/.test(digits) ? Number(digits) : null;
};

function person(fields: Record<string, string>, prefix: 'player' | 'targetPlayer'): GamePerson {
  return {
    gameId: gameId(fields[`${prefix}Id`]),
    name: clean(fields[`${prefix}Character`]),
    discordId: discord(fields[`${prefix}Discord`]),
    playerName: clean(fields[`${prefix}Name`]),
  };
}

const nobody: GamePerson = { gameId: null, name: null, discordId: null, playerName: null };

/** Vente de vin (message texte de vinbot) : « Vente de 12x Vin pour 120$ par Nom. 60$ pour la société ». */
function wineSale(text: string): ParsedGameLog {
  const quantity = /Vente de\s+(\d+)[xX]\s*Vin/i.exec(text)?.[1];
  const name = /par\s+([\p{L}\p{M}\p{N}_\s'’-]+?)\./iu.exec(text)?.[1]?.trim();
  const pocket = /pour\s+(\d+)\$/i.exec(text)?.[1];
  const company = /(\d+)\$\s+pour la soci/i.exec(text)?.[1];
  if (!quantity || !name) return { ...unknown(), details: {} };
  return {
    kind: 'wine-sale',
    actor: { ...nobody, name },
    target: nobody,
    quantity: Number(quantity),
    amount: company ? Number(company) : 0,
    details: { pocket: pocket ? Number(pocket) : 0 },
  };
}

function unknown(): ParsedGameLog {
  return {
    kind: 'unknown',
    actor: nobody,
    target: nobody,
    amount: null,
    quantity: null,
    details: {},
  };
}

export function parseGameLog(
  entry: Pick<GameLogEntry, 'channel' | 'description' | 'fields'>,
): ParsedGameLog {
  const text = entry.description.replace(/\s+/g, ' ').trim();
  if (entry.channel === 'sales') return wineSale(text);

  const fields = entry.fields;
  const job = clean(fields.jobName);
  const result: ParsedGameLog = {
    ...unknown(),
    actor: person(fields, 'player'),
    target: person(fields, 'targetPlayer'),
  };
  // Une autre entreprise apparaît parfois dans le même salon : gardée, mais rangée à part.
  if (job && job.toLocaleLowerCase('fr') !== COMPANY) return { ...result, details: { job } };

  if (entry.channel === 'recruitment') {
    const grade = /Modification du grade de (.+?)\s*:\s*(.+)$/i.exec(text);
    if (grade?.[2]) return { ...result, kind: 'grade', details: { grade: grade[2].trim() } };
    if (/^Recrutement de /i.test(text)) return { ...result, kind: 'hire' };
    if (/licenci|renvoi|renvoy|exclu|d[ée]mission|quitt/i.test(text)) {
      return { ...result, kind: 'fire' };
    }
    return result;
  }
  if (entry.channel === 'service') {
    if (/prise de service/i.test(text)) return { ...result, kind: 'service-start' };
    if (/fin de service/i.test(text)) return { ...result, kind: 'service-end' };
    return result;
  }
  if (entry.channel === 'invoice') {
    const invoice =
      /facture de\s+([\d\s.,]+?)\s*\$?\s*(?:\(taxes\s*(\d+(?:[.,]\d+)?)\s*%\))?\s*par\s+(.+)$/i.exec(
        text,
      );
    const amount = integer(invoice?.[1]);
    if (!invoice || amount === null) return result;
    return {
      ...result,
      kind: 'invoice',
      amount,
      details: {
        ...(invoice[2] ? { taxPercent: Number(invoice[2].replace(',', '.')) } : {}),
        payer: invoice[3]?.trim() ?? '',
      },
    };
  }
  // Compte entreprise.
  const transfer =
    /Transfert de\s+([\d\s.,]+)\$.*?vers le compte\s+([^\s.]+)\.?\s*Nouveau solde\s*:\s*(-?[\d\s.,]+)\$\s*(?:\(Raison\s*:\s*(.*)\))?\s*$/i.exec(
      text,
    );
  if (transfer) {
    const toJob = clean(fields.toJobName);
    return {
      ...result,
      kind: 'transfer',
      amount: integer(transfer[1]),
      details: {
        toAccount: transfer[2] ?? '',
        balance: integer(transfer[3]) ?? 0,
        reason: transfer[4]?.trim() ?? '',
        ...(toJob ? { toJob } : {}),
      },
    };
  }
  const amount = integer(/([\d\s.,]+)\s*\$/.exec(text)?.[1]);
  return { ...result, kind: 'other-company', amount };
}

/** Nom comparable : sans accents, sans casse, espaces simples. */
export function nameKey(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('fr')
    .replace(/\s+/g, ' ')
    .trim();
}
