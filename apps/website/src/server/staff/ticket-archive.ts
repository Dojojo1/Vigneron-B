import 'server-only';
import type { Database } from '@heritage/database';

import { audit } from '../audit';
import { ticketSweepSchema } from '@heritage/contracts';

import { noticeRequest, NOTICE_KIND, SWEEP_KIND } from './game-sync';
import { readGameCategories, readStaffRules } from './views';

/**
 * Transcript puis suppression du ticket d'un ancien employé, demandés à la main (page Employés) :
 * la même demande de départ que celle des logs du jeu, ticket supprimé d'office. Sert aux départs
 * trop anciens pour le signalement automatique (plus de 48 h).
 */
export async function queueTicketArchive(
  db: Database,
  gameId: string,
  actorId: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  const employee = await db.employee.findUnique({ where: { gameId } });
  if (!employee) return { ok: false, error: 'Employé introuvable.' };
  if (employee.active) {
    return { ok: false, error: 'Employé encore en poste : son ticket est gardé.' };
  }
  if (!employee.discordId) {
    return {
      ok: false,
      error: 'Aucun compte Discord relié : vinbot ne peut pas vérifier que le ticket est le sien.',
    };
  }
  const rules = await readStaffRules(db);
  if (!rules.departures.transcriptChannelId) {
    return {
      ok: false,
      error: 'Indique d’abord le salon des transcripts dans Réglages des grades.',
    };
  }
  const pending = await db.botRequest.findMany({
    where: { kind: NOTICE_KIND, doneAt: null },
    select: { payload: true },
  });
  if (
    pending.some((row) => (row.payload as { employeeName?: string }).employeeName === employee.name)
  ) {
    return { ok: false, error: 'Déjà demandé : vinbot s’en occupe.' };
  }
  const request = noticeRequest(rules, employee, 'company', employee.leftAt ?? now);
  await db.$transaction(async (tx) => {
    await tx.botRequest.create({
      data: {
        ...request,
        payload: { ...(request.payload as object), deleteTicket: true },
      },
    });
    await audit(tx, {
      actorId,
      kind: 'ticket_archive_requested',
      page: 'staff',
      result: 'success',
      detail: { gameId, name: employee.name },
    });
  });
  return { ok: true };
}

/**
 * Tous les tickets d'une catégorie (anciens départs) : vinbot poste pour chacun la fiche et les
 * photos, le transcript, puis le supprime. Les catégories des tickets des grades sont refusées.
 */
export async function queueTicketSweep(
  db: Database,
  categoryId: string,
  actorId: string,
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const [rules, categories] = await Promise.all([readStaffRules(db), readGameCategories(db)]);
  const category = categories.find((item) => item.id === categoryId);
  if (!category) return { ok: false, error: 'Catégorie inconnue du serveur de l’entreprise.' };
  if (rules.grades.some((grade) => grade.ticketCategoryIds.includes(categoryId))) {
    return {
      ok: false,
      error: 'Catégorie des tickets d’un grade (employés en poste) : refusée.',
    };
  }
  if (!rules.departures.transcriptChannelId) {
    return {
      ok: false,
      error: 'Indique d’abord le salon des transcripts dans Réglages des grades.',
    };
  }
  const pending = await db.botRequest.count({
    where: { kind: SWEEP_KIND, doneAt: null, error: null },
  });
  if (pending)
    return { ok: false, error: 'Une catégorie est déjà en cours : attends qu’elle soit finie.' };
  const sweep = ticketSweepSchema.parse({
    categoryId,
    transcriptChannelId: rules.departures.transcriptChannelId,
    recapChannelId: rules.departures.recapChannelId,
    keepChannelIds: [
      rules.departures.recapChannelId,
      rules.departures.transcriptChannelId,
      rules.departures.fallbackChannelId,
      rules.promotionChannelId,
    ].filter((id): id is string => Boolean(id)),
  });
  await db.$transaction(async (tx) => {
    await tx.botRequest.create({ data: { kind: SWEEP_KIND, payload: sweep } });
    await audit(tx, {
      actorId,
      kind: 'ticket_sweep_requested',
      page: 'staff',
      result: 'success',
      detail: { categoryId, name: category.name },
    });
  });
  return { ok: true, name: category.name };
}
