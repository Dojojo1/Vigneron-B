// Réglages et liens Discord du bot Python vers la nouvelle base (ADR 0006).
//
// Lit la sauvegarde en lecture seule et écrit un fichier SQL à appliquer une fois, après le
// transfert du site (scripts/import-old-site.mjs) : salons, listes des menus, curseur du coffre,
// fils d'annonce et avis des machines. Les fiches sont retrouvées par leur message Discord, donc
// le fichier peut être rejoué sans rien dupliquer. Rien n'est envoyé nulle part.
//
//   node scripts/import-old-bot.mjs <site.sqlite3> <dossier du bot> <sortie.sql>
//
// Le fichier contient des identifiants réels : ne jamais le mettre dans le dépôt.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [sitePath, botDir, outPath] = process.argv.slice(2);
if (!sitePath || !botDir || !outPath) {
  console.error(
    'Usage : node scripts/import-old-bot.mjs <site.sqlite3> <dossier du bot> <sortie.sql>',
  );
  process.exit(1);
}

const readJson = (name) => {
  const path = join(botDir, 'data', name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};
const snowflake = (value) => (/^\d{17,20}$/.test(String(value ?? '')) ? String(value) : null);
const text = (value) => (value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);
const json = (value) => `${text(JSON.stringify(value))}::jsonb`;
const textArray = (list) =>
  list.length ? `ARRAY[${list.map(text).join(',')}]::text[]` : `ARRAY[]::text[]`;

// --- Constantes du bot actuel ----------------------------------------------------------------
function constants(file) {
  const source = readFileSync(join(botDir, file), 'utf8');
  const found = {};
  for (const [, name, raw] of source.matchAll(/^([A-Z_]+)\s*=\s*(.+?)\s*(?:#.*)?$/gm)) {
    found[name] = raw;
  }
  const id = (name) => snowflake(found[name]);
  const ids = (name) =>
    (found[name] ?? '')
      .replace(/[()[\]\s]/g, '')
      .split(',')
      .filter(Boolean)
      .map((part) => snowflake(part) ?? id(part))
      .filter(Boolean);
  const string = (name) => /^["'](.*)["']$/.exec(found[name] ?? '')?.[1] ?? null;
  return { id, ids, string };
}
const bot = constants('bot.py');
const coffre = constants('coffre_relay.py');
const config = {
  salesChannelIds: bot.ids('SALES_CHANNEL_IDS'),
  machinesChannelId: bot.id('MACHINES_CHANNEL_ID'),
  machineReminderChannelId: bot.id('MACHINE_REMINDER_CHANNEL_ID'),
  machineReminderRoleName: bot.string('MACHINE_REMINDER_ROLE_NAME') ?? 'Employés',
  machineStatsChannelId: bot.id('MACHINE_STATS_CHANNEL_ID'),
  machineLogsChannelId: bot.id('MACHINE_LOGS_CHANNEL_ID'),
  tombolaChannelId: bot.id('TOMBOLA_CHANNEL_ID'),
  tombolaPanelChannelId: bot.id('TOMBOLA_PANEL_CHANNEL_ID'),
  saleCompleteRoleName: 'Rubi Oscuro',
  coffreChannelId: coffre.id('CHANNEL_ID'),
  coffreAuthorId: coffre.id('AUTHOR_ID'),
  coffreAlertChannelId: coffre.id('ALERT_CHANNEL_ID'),
};
const missing = Object.entries(config).filter(
  ([, value]) => value === null || (Array.isArray(value) && !value.length),
);
if (missing.length) {
  console.error(`Réglages introuvables : ${missing.map(([key]) => key).join(', ')}`);
  process.exit(1);
}

const out = ['BEGIN;'];
const counts = {};
const setting = (key, value) => {
  out.push(
    `INSERT INTO "Setting" ("key","value","updatedAt") VALUES (${text(key)},${json(value)},now()) ` +
      `ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = now();`,
  );
  counts.réglages = (counts.réglages ?? 0) + 1;
};
setting('botConfig', config);

// --- Personnes et groupes des menus -----------------------------------------------------------
const choices = readJson('sale_choices.json');
if (choices) {
  setting('saleChoices', {
    employees: Object.entries(choices.employees ?? {}).map(([label, gameId]) => ({
      label,
      gameId: String(gameId),
    })),
    groups: choices.groups ?? [],
  });
}

// --- Repères des tâches : semaine déjà archivée, classement, coffre -------------------------
const weeklyReset = readJson('weekly_sales_reset.json');
if (/^\d{4}-\d{2}-\d{2}$/.test(weeklyReset?.last_reset_date ?? '')) {
  setting('salesAutoResetWeek', weeklyReset.last_reset_date);
}
const stats = readJson('machine_weekly_stats.json');
if (stats?.week_start && snowflake(stats.message_id)) {
  setting('machineRankingMessage', { weekStart: stats.week_start, messageId: stats.message_id });
}
const coffrePath = join(botDir, 'data', 'coffre_relay.sqlite3');
if (existsSync(coffrePath)) {
  const relay = new DatabaseSync(coffrePath, { readOnly: true });
  const cursor = snowflake(
    relay.prepare('SELECT message_id FROM cursor WHERE id = 1').get()?.message_id,
  );
  relay.close();
  if (cursor) setting('coffreCursor', cursor);
}

// --- Liens des dossiers : salon et fil d'annonce ----------------------------------------------
const site = new DatabaseSync(sitePath, { readOnly: true });
const store = JSON.parse(site.prepare('SELECT body FROM domain_store WHERE id = 1').get().body);
site.close();
const update = (table, set, messageId) => {
  out.push(`UPDATE "${table}" SET ${set} WHERE "discordMessageId" = ${text(messageId)};`);
};
for (const sale of store.sales ?? []) {
  const messageId = snowflake(sale.messageId ?? sale.messages?.messageId);
  const channelId = snowflake(sale.messages?.channelId);
  if (messageId && channelId) {
    update('Sale', `"discordChannelId" = ${text(channelId)}`, messageId);
    counts['salons des dossiers'] = (counts['salons des dossiers'] ?? 0) + 1;
  }
}
const progress = readJson('sale_progress_weekly.json');
for (const [messageId, note] of Object.entries(progress?.notifications ?? {})) {
  const threadId = snowflake(note?.thread_id);
  if (!snowflake(messageId) || !threadId) continue;
  update('Sale', `"threadId" = ${text(threadId)}`, messageId);
  counts["fils d'annonce"] = (counts["fils d'annonce"] ?? 0) + 1;
}

// --- Avis des machines et rappels déjà envoyés ------------------------------------------------
const reminders = new Map(
  (readJson('machine_reminders.json') ?? [])
    .filter((entry) => snowflake(entry.message_id))
    .map((entry) => [String(entry.message_id), entry]),
);
for (const machine of store.machines ?? []) {
  const launch = snowflake(machine.messages?.launchMessageId);
  if (!launch) continue;
  const reminder = reminders.get(launch);
  const notices = new Set(
    [
      ...(machine.messages?.messageIds ?? []),
      machine.messages?.finishMessageId,
      ...(reminder?.message_ids ?? []),
      reminder?.finish_message_id,
      reminder?.last_reminder_message_id,
    ]
      .map(snowflake)
      .filter((id) => id && id !== launch),
  );
  const set = [`"noticeMessageIds" = ${textArray([...notices])}`];
  // Avis de fin déjà envoyé : le nouveau bot ne le renvoie pas, il reprend les rappels.
  if (reminder?.finished_notified) {
    set.push(`"remindersSent" = GREATEST("remindersSent", 1)`);
    const last = Date.parse(reminder.last_reminder_at ?? '');
    if (!Number.isNaN(last)) set.push(`"lastReminderAt" = to_timestamp(${last / 1000})`);
  }
  if (reminder?.suppress_auto_reminders) set.push(`"remindersMuted" = TRUE`);
  update('Machine', set.join(', '), launch);
  counts['lots reliés'] = (counts['lots reliés'] ?? 0) + 1;
}

out.push('COMMIT;', '');
writeFileSync(outPath, out.join('\n'));
for (const [name, value] of Object.entries(counts)) console.log(`${name} : ${value}`);
