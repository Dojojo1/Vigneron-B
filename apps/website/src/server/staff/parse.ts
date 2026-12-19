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
  | 'salary'
  | 'ticket'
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

/** À augmenter quand la lecture change : les logs déjà reçus sont alors relus (voir store.ts). */
export const GAME_LOG_PARSER_VERSION = 4;

// Windows-1252 : caractères des octets 0x80 à 0x9F (les autres valent leur code).
const CP1252 = new Map(
  [...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ'].map((char, i) => [
    char,
    0x80 + i,
  ]),
);
const utf8 = new TextDecoder('utf-8', { fatal: true });

/**
 * Répare un texte encodé plusieurs fois par le jeu (« EmployÃƒÂ© » → « Employé ») : tant qu'il
 * contient ces traces, il est relu comme de l'UTF-8 écrit en Windows-1252.
 */
export function repairText(text: string) {
  let current = text;
  for (let round = 0; round < 3 && /[ÃÂ]/.test(current); round++) {
    const bytes: number[] = [];
    for (const char of current) {
      const code = CP1252.get(char) ?? char.codePointAt(0)!;
      if (code > 0xff) return current;
      bytes.push(code);
    }
    try {
      current = utf8.decode(new Uint8Array(bytes));
    } catch {
      return current;
    }
  }
  return current;
}

const clean = (value: string | undefined) => {
  const text = value === undefined ? undefined : repairText(value).trim();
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
  const text = repairText(entry.description).replace(/\s+/g, ' ').trim();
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
    // Transcription d'un ticket (candidature…) : rangée à part, ce n'est pas un log du jeu.
    const panel = clean(fields['Panel Name']);
    if (panel) {
      const owner = /\d{17,20}/.exec(fields['Ticket Owner'] ?? '')?.[0];
      return {
        ...result,
        kind: 'ticket',
        target: owner ? { ...nobody, discordId: owner } : nobody,
        details: { panel, ticket: clean(fields['Ticket Name']) ?? '' },
      };
    }
    const grade = /Modification du grade de (.+?)\s*:\s*(.+)$/i.exec(text);
    if (grade?.[2]) return { ...result, kind: 'grade', details: { grade: grade[2].trim() } };
    if (/^Recrutement de /i.test(text)) return { ...result, kind: 'hire' };
    if (/licenci|renvoi|renvoy|exclu|d[ée]mission|quitt|wipe|ne fait plus partie/i.test(text)) {
      // « X a quitté l'entreprise », « X a été wipe… » : pas de cible, c'est l'auteur qui part.
      const leaver = result.target.gameId ? result.target : result.actor;
      return { ...result, kind: 'fire', target: leaver };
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
      /facture( d['’]entreprise)? de\s+([\d\s.,]+?)\s*\$?\s*(?:\(taxes\s*(\d+(?:[.,]\d+)?)\s*%\))?\s*par\s+(.+)$/i.exec(
        text,
      );
    const amount = integer(invoice?.[2]);
    if (!invoice || amount === null) return result;
    return {
      ...result,
      kind: 'invoice',
      amount,
      details: {
        ...(invoice[1] ? { business: 1 } : {}),
        ...(invoice[3] ? { taxPercent: Number(invoice[3].replace(',', '.')) } : {}),
        payer: invoice[4]?.trim() ?? '',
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
  // « a retiré 4500000$ du compte de l'entreprise Vigneron. Motif: … » : retrait par un patron.
  const withdrawal = /a retir[ée]\s+([\d\s.,]+)\$\s+du compte.*?(?:Motif\s*:\s*(.*))?$/i.exec(text);
  if (withdrawal) {
    return {
      ...result,
      kind: 'transfer',
      amount: integer(withdrawal[1]),
      details: { withdrawal: 1, toJob: 'Retrait', reason: withdrawal[2]?.trim() ?? '' },
    };
  }
  // « X a versé un salaire/prime de 5000$ à Y » : paie sortie du compte de l'entreprise.
  const salary =
    /a vers[ée] (?:un |une )?(salaire|prime|salaire\/prime)\s+de\s+([\d\s.,]+)\$\s*à\s+(.+)$/i.exec(
      text,
    );
  if (salary) {
    const recipient = salary[3]?.trim() ?? '';
    return {
      ...result,
      kind: 'salary',
      amount: integer(salary[2]),
      target: result.target.name ? result.target : { ...nobody, name: recipient },
      details: { recipient },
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
