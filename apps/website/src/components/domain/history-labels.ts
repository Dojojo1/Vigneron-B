/** Libellés du registre (static/app.js, `historyActionLabels` et `historyPresentation`). */
export const HISTORY_ACTION_LABELS: Record<string, string> = {
  'add-sale': 'Dossier de blanchiment créé',
  'sale-detail': 'Dossier de blanchiment modifié',
  'finish-sale': 'Restitution confirmée',
  'cancel-sale': 'Dossier de blanchiment annulé',
  'sale-waiting': 'Dossier mis en attente',
  'sale-progress': 'Dossier mis en cours',
  'confirm-sales-reset': 'Semaine de blanchiment archivée',
  'add-machine': 'Lot de machines lancé',
  recover: 'Lot de machines récupéré',
  unrecover: 'Récupération du lot annulée',
  'cancel-machine': 'Lot de machines annulé',
  'edit-machine-time': 'Heure du lot corrigée',
  'add-vehicle': 'Véhicule ajouté à la tombola',
  'raffle-record': 'Fiche de tombola modifiée',
  'vehicle-buy': 'Statut d’achat du véhicule modifié',
  'vehicle-pay': 'Statut de paiement du véhicule modifié',
  'pay-all': 'Paiements des véhicules confirmés',
  'reset-payments': 'Paiements des véhicules remis en attente',
  'delete-vehicle': 'Véhicule retiré de la tombola',
  'delete-tombola-week': 'Semaine de tombola supprimée',
};

const MACHINE_ACTIONS = new Set([
  'add-machine',
  'recover',
  'unrecover',
  'cancel-machine',
  'edit-machine-time',
]);
const RAFFLE_ACTIONS = new Set(['pay-all', 'reset-payments', 'delete-vehicle', 'raffle-record']);

export interface HistoryEntry {
  title: string;
  detail: string;
}

export function historyPresentation(
  entry: HistoryEntry,
  refs: Record<string, string>,
): HistoryEntry {
  const match = /^([a-z][a-z-]+) · (.+)$/.exec(entry.detail);
  const action = match?.[1];
  const target = match?.[2];
  if (!action || !target || !HISTORY_ACTION_LABELS[action]) {
    return { title: entry.title || 'Opération enregistrée', detail: entry.detail || '—' };
  }
  const created = target === 'nouvelle fiche';
  const title =
    action === 'raffle-record' && created
      ? 'Fiche de tombola créée'
      : (HISTORY_ACTION_LABELS[action] ?? '');
  const vehicle = /^(.+)\|(\d+)$/.exec(target);
  let detail: string;
  if (created) detail = action === 'add-machine' ? 'Nouveau lot' : 'Nouvelle fiche';
  else if (action === 'confirm-sales-reset') detail = 'Semaine archivée';
  else if (action === 'delete-tombola-week') detail = `Semaine du ${target}`;
  else if (MACHINE_ACTIONS.has(action)) detail = `Lot ${target}`;
  else if (vehicle) detail = `Véhicule ${Number(vehicle[2]) + 1} · fiche ${vehicle[1]}`;
  else if (action.startsWith('vehicle-') || RAFFLE_ACTIONS.has(action))
    detail = `Fiche de tombola ${target}`;
  else detail = `Dossier ${refs[target] ?? target}`;
  return { title, detail };
}

/** Cellule CSV protégée contre les formules (static/app.js, export du registre). */
export const csvCell = (value: string) =>
  `"${value.replace(/^(?=[\s\uFEFF]*[=+@-]|[\t\r\n])/, "'").replaceAll('"', '""')}"`;
