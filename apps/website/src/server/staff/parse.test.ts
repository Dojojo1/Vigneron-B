import { describe, expect, it } from 'vitest';

import { nameKey, parseGameLog, repairText } from './parse';

// Formats copiés des logs du jeu, avec de faux noms et de faux identifiants.
const recruiter = {
  playerNetId: '4544',
  playerDiscord: '900000000000000101',
  playerName: 'pseudo-recruteur',
  playerCharacter: 'Nora Vale',
  playerId: '900101',
};
const recruit = {
  targetPlayerNetId: '4343',
  targetPlayerDiscord: '900000000000000102',
  targetPlayerName: 'pseudo-recrue',
  targetPlayerCharacter: 'Milo Hart',
  targetPlayerId: '900102',
  jobId: '13',
  jobName: 'Vigneron',
};

describe('game logs', () => {
  it('reads a hire with the recruiter and the recruit', () => {
    const log = parseGameLog({
      channel: 'recruitment',
      description: "Recrutement de Milo Hart dans l'entreprise Vigneron",
      fields: { ...recruiter, ...recruit },
    });
    expect(log.kind).toBe('hire');
    expect(log.actor).toEqual({
      gameId: '900101',
      name: 'Nora Vale',
      discordId: '900000000000000101',
      playerName: 'pseudo-recruteur',
    });
    expect(log.target.gameId).toBe('900102');
    expect(log.target.discordId).toBe('900000000000000102');
  });

  it('reads a grade change', () => {
    const log = parseGameLog({
      channel: 'recruitment',
      description: 'Modification du grade de Milo Hart: Saisonnier',
      fields: { ...recruiter, ...recruit },
    });
    expect(log.kind).toBe('grade');
    expect(log.details).toEqual({ grade: 'Saisonnier' });
  });

  it('reads service start and end', () => {
    const fields = { ...recruiter, jobId: '13', jobName: 'Vigneron' };
    expect(
      parseGameLog({ channel: 'service', description: 'prise de service (Vigneron)', fields }).kind,
    ).toBe('service-start');
    const end = parseGameLog({
      channel: 'service',
      description: 'fin de service (Vigneron)',
      fields,
    });
    expect(end.kind).toBe('service-end');
    expect(end.actor.discordId).toBe('900000000000000101');
  });

  it('reads an invoice paid to a seller', () => {
    const log = parseGameLog({
      channel: 'invoice',
      description: "paiement d'une facture de 47250 (taxes 5%) par Client Test",
      fields: {
        ...recruiter,
        jobName: 'Vigneron',
        targetPlayerId: '900200',
        targetPlayerCharacter: 'Client Test',
      },
    });
    expect(log).toMatchObject({
      kind: 'invoice',
      amount: 47250,
      details: { taxPercent: 5, payer: 'Client Test' },
    });
    expect(log.actor.gameId).toBe('900101');
    expect(log.target.gameId).toBe('900200');
  });

  it('files ticket transcripts apart from game logs', () => {
    const log = parseGameLog({
      channel: 'recruitment',
      description: '',
      fields: {
        'Panel Name': 'Candidature',
        'Ticket Name': 'closed-0001',
        'Ticket Owner': '<@900000000000000102>',
      },
    });
    expect(log).toMatchObject({
      kind: 'ticket',
      details: { panel: 'Candidature', ticket: 'closed-0001' },
    });
    expect(log.target.discordId).toBe('900000000000000102');
  });

  it('reads a company invoice and marks it as such', () => {
    const log = parseGameLog({
      channel: 'invoice',
      description: "paiement d'une facture d'entreprise de 1919137 (taxes 5%) par Client Test",
      fields: { ...recruiter, jobName: 'Vigneron' },
    });
    expect(log).toMatchObject({
      kind: 'invoice',
      amount: 1919137,
      details: { business: 1, taxPercent: 5, payer: 'Client Test' },
    });
  });

  it('reads a departure without a target as the author leaving', () => {
    const log = parseGameLog({
      channel: 'recruitment',
      description: "Milo Hart a quitté l'entreprise Vigneron",
      fields: {
        playerId: '900102',
        playerCharacter: 'Milo Hart',
        jobName: 'Vigneron',
      },
    });
    expect(log.kind).toBe('fire');
    expect(log.target.gameId).toBe('900102');
  });

  it('reads a wipe as a departure of the author', () => {
    const log = parseGameLog({
      channel: 'recruitment',
      description: "Milo Hart a été wipe et ne fait plus partie de l'entreprise Vigneron",
      fields: { playerId: '900102', playerCharacter: 'Milo Hart', jobName: 'Vigneron' },
    });
    expect(log.kind).toBe('fire');
    expect(log.target.gameId).toBe('900102');
  });

  it('reads a withdrawal from the company account with its reason', () => {
    const log = parseGameLog({
      channel: 'company',
      description: "a retiré 4500000$ du compte de l'entreprise Vigneron. Motif: Achat de matériel",
      fields: { ...recruiter, jobName: 'Vigneron' },
    });
    expect(log).toMatchObject({
      kind: 'transfer',
      amount: 4500000,
      details: { withdrawal: 1, toJob: 'Retrait', reason: 'Achat de matériel' },
    });
  });

  it('reads a salary paid from the company account', () => {
    const log = parseGameLog({
      channel: 'company',
      description: 'Nora Vale a versé un salaire/prime de 25000$ à Milo Hart',
      fields: { ...recruiter, jobName: 'Vigneron' },
    });
    expect(log).toMatchObject({
      kind: 'salary',
      amount: 25000,
      details: { recipient: 'Milo Hart' },
    });
    expect(log.actor.name).toBe('Nora Vale');
    expect(log.target.name).toBe('Milo Hart');
  });

  it('reads a company transfer with its reason and balance', () => {
    const log = parseGameLog({
      channel: 'company',
      description:
        "Transfert de 100000$ depuis le compte de l'entreprise Vigneron vers le compte 21112. Nouveau solde: 1974774$ (Raison: #1 Location Goma street)",
      fields: {
        ...recruiter,
        jobName: 'Vigneron',
        toJobName: 'Assurance Test',
        toBankAccount: '21112',
      },
    });
    expect(log).toMatchObject({
      kind: 'transfer',
      amount: 100000,
      details: {
        toAccount: '21112',
        balance: 1974774,
        reason: '#1 Location Goma street',
        toJob: 'Assurance Test',
      },
    });
  });

  it('reads a wine sale from the sales channel', () => {
    const log = parseGameLog({
      channel: 'sales',
      description: 'Vente de 1355x Vin pour 13550$ par Milo Hart. 6775$ pour la société',
      fields: {},
    });
    expect(log).toMatchObject({
      kind: 'wine-sale',
      quantity: 1355,
      amount: 6775,
      details: { pocket: 13550 },
    });
    expect(log.actor.name).toBe('Milo Hart');
  });

  it('keeps unknown lines and other companies apart instead of guessing', () => {
    expect(
      parseGameLog({ channel: 'recruitment', description: 'Texte nouveau', fields: recruiter })
        .kind,
    ).toBe('unknown');
    const other = parseGameLog({
      channel: 'service',
      description: 'prise de service (Garage)',
      fields: { ...recruiter, jobName: 'Garage' },
    });
    expect(other.kind).toBe('unknown');
    expect(other.details).toEqual({ job: 'Garage' });
  });

  it('compares names without accents or case', () => {
    expect(nameKey('  Éloïse   DUPONT ')).toBe(nameKey('eloise dupont'));
  });

  it('repairs text encoded several times by the game', () => {
    expect(repairText('EmployÃƒÂ©')).toBe('Employé');
    expect(repairText('EmployÃ©')).toBe('Employé');
    expect(repairText('Employé')).toBe('Employé');
    expect(repairText('Âge du vin')).toBe('Âge du vin');
    const log = parseGameLog({
      channel: 'recruitment',
      description: 'Modification du grade de Milo Hart: EmployÃƒÂ©',
      fields: { ...recruiter, ...recruit },
    });
    expect(log.details).toEqual({ grade: 'Employé' });
  });
});
