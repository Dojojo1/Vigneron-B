// Transfert du site actuel (SQLite) et des données du bot Python vers la nouvelle base.
//
// Lit la sauvegarde en lecture seule et écrit un fichier SQL à importer dans PostgreSQL, une
// seule fois, sur une base déjà migrée. Rien n'est envoyé nulle part : le fichier reste local.
//
//   node scripts/import-old-site.mjs <site.sqlite3> <dossier avatars> <dossier data du bot> <sortie.sql>
//
// Le fichier contient des données réelles : ne jamais le mettre dans le dépôt.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [sitePath, avatarDir, botDataDir, outPath] = process.argv.slice(2);
if (!sitePath || !avatarDir || !botDataDir || !outPath) {
  console.error(
    'Usage : node scripts/import-old-site.mjs <site.sqlite3> <avatars> <data du bot> <sortie.sql>',
  );
  process.exit(1);
}

const db = new DatabaseSync(sitePath, { readOnly: true });
const rows = (sql) => db.prepare(sql).all();
const store = JSON.parse(rows('SELECT body FROM domain_store WHERE id = 1')[0].body);
const readJson = (name) => {
  const path = join(botDataDir, name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};

// --- Valeurs SQL ---------------------------------------------------------------------------
const text = (value) =>
  value === null || value === undefined ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`;
const int = (value) =>
  value === null || value === undefined || value === ''
    ? 'NULL'
    : String(BigInt(Math.trunc(Number(value))));
const bool = (value) => (value ? 'TRUE' : 'FALSE');
const json = (value) => `${text(JSON.stringify(value))}::jsonb`;
const seconds = (value) => (value ? `to_timestamp(${Number(value)})` : 'NULL');
const millis = (value) => (value ? `to_timestamp(${Number(value) / 1000})` : 'NULL');
const textArray = (list) =>
  list.length ? `ARRAY[${list.map(text).join(',')}]::text[]` : `'{}'::text[]`;
/** « 13/12/2026 » → date SQL ; vide ou invalide → NULL. */
function frenchDay(value) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value ?? '').trim());
  if (!match) return 'NULL';
  const [, day, month, year] = match;
  return `DATE '${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}'`;
}
const snowflake = (value) => (/^\d{17,20}$/.test(String(value ?? '')) ? String(value) : null);
const isoDay = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? `DATE '${value}'` : 'NULL');

const out = [];
const insert = (table, columns, values, conflict = 'DO NOTHING') => {
  if (!values.length) return;
  const head = `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')}) VALUES`;
  for (let start = 0; start < values.length; start += 500) {
    const chunk = values.slice(start, start + 500).map((row) => `(${row.join(', ')})`);
    out.push(`${head}\n${chunk.join(',\n')}\nON CONFLICT ${conflict};`);
  }
};
const counts = {};
const count = (name, value) => (counts[name] = value);

// --- Rôles, membres, accès -----------------------------------------------------------------
const PAGE_IDS = new Set([
  'overview',
  'sales',
  'machines',
  'tombola',
  'history',
  'stats',
  'journal',
  'logs',
  'team',
]);
const roles = rows('SELECT * FROM roles');
const retained = new Set(rows('SELECT role_id FROM access_roles').map((row) => row.role_id));
insert(
  'DiscordRole',
  ['id', 'name', 'position', 'active', 'inDomain', 'updatedAt'],
  roles.map((role) => [
    text(role.id),
    text(role.name),
    int(role.position),
    bool(role.active),
    bool(retained.has(role.id)),
    'now()',
  ]),
  '("id") DO UPDATE SET "inDomain" = EXCLUDED."inDomain"',
);
count('rôles', roles.length);
const knownRoles = new Set(roles.map((role) => role.id));
const permissions = rows('SELECT * FROM role_permissions').filter(
  (row) => knownRoles.has(row.role_id) && PAGE_IDS.has(row.page_id),
);
insert(
  'PagePermission',
  ['roleId', 'page', 'allowed'],
  permissions.map((row) => [text(row.role_id), text(row.page_id), bool(row.allowed)]),
);

const users = rows('SELECT * FROM users');
const memberValues = users.map((user) => {
  const guest = user.id.startsWith('guest-');
  const file = user.avatar_file && join(avatarDir, user.avatar_file);
  const avatar = file && existsSync(file) ? readFileSync(file) : null;
  return [
    text(user.id),
    text(user.username),
    text(user.display_name),
    text(guest ? '' : (user.discord_avatar ?? '')),
    avatar ? `'\\x${avatar.toString('hex')}'::bytea` : 'NULL',
    text(avatar ? 'image/png' : null),
    text(avatar ? createHash('sha256').update(avatar).digest('hex').slice(0, 16) : null),
    bool(!guest && user.member === 1),
    seconds(user.created),
    seconds(user.last_login),
  ];
});
insert(
  'Member',
  [
    'id',
    'username',
    'displayName',
    'discordAvatar',
    'avatar',
    'avatarType',
    'avatarHash',
    'inGuild',
    'createdAt',
    'lastLoginAt',
  ],
  memberValues,
  `("id") DO UPDATE SET "displayName" = EXCLUDED."displayName", "avatar" = EXCLUDED."avatar",
  "avatarType" = EXCLUDED."avatarType", "avatarHash" = EXCLUDED."avatarHash",
  "createdAt" = LEAST("Member"."createdAt", EXCLUDED."createdAt")`,
);
count('membres', users.length);
insert(
  'MemberRole',
  ['memberId', 'roleId'],
  users.flatMap((user) =>
    JSON.parse(user.role_ids || '[]')
      .filter((id) => knownRoles.has(id))
      .map((id) => [text(user.id), text(id)]),
  ),
);
const accounts = rows('SELECT * FROM access_accounts');
insert(
  'AccessAccount',
  ['memberId', 'loginName', 'codeHash', 'pages', 'expiresAt', 'createdBy', 'updatedAt'],
  accounts.map((account) => [
    text(account.user_id),
    text(account.login_name.toLowerCase()),
    text(account.code_hash),
    textArray(JSON.parse(account.pages || '[]').filter((page) => PAGE_IDS.has(page))),
    seconds(account.expires_at),
    text(account.created_by),
    account.updated_at ? seconds(account.updated_at) : 'now()',
  ]),
);
count('accès par code', accounts.length);
insert(
  'AccessBlock',
  ['memberId', 'blockedAt', 'blockedBy'],
  rows('SELECT * FROM site_access_blocks').map((row) => [
    text(row.user_id),
    seconds(row.blocked_at),
    text(row.blocked_by),
  ]),
);

// --- Dossiers de blanchiment -------------------------------------------------------------
const sales = [...store.sales].sort(
  (a, b) => (a.created ?? 0) - (b.created ?? 0) || String(a.id).localeCompare(String(b.id)),
);
const saleIds = new Map(sales.map((sale, index) => [String(sale.id), index + 1]));
const history = store.companyHistory ?? null;
const tracking = history?.tracking?.entries ?? {};
const progress = readJson('sale_progress_weekly.json');
const notified = new Set(
  Object.entries(progress?.notifications ?? {})
    .filter(([, value]) => value?.complete)
    .map(([id]) => id),
);
insert(
  'Sale',
  [
    'id',
    'group',
    'giver',
    'amount',
    'receivedOn',
    'employee',
    'employeeId',
    'createdAt',
    'status',
    'manualStatus',
    'treated',
    'receiver',
    'receiverId',
    'returnedOn',
    'archive',
    'openingRef',
    'openingAmount',
    'discordMessageId',
    'completeNotified',
    'updatedAt',
  ],
  sales.map((sale) => {
    const entry = tracking[`sale:${sale.id}`];
    const covered = Boolean(history && entry?.covered);
    const treated =
      typeof sale.treated === 'number'
        ? sale.treated
        : sale.status === 'finished'
          ? sale.amount
          : (sale.baseTreated ?? 0);
    const message = sale.messageId ?? sale.messages?.messageId ?? null;
    return [
      int(saleIds.get(String(sale.id))),
      text(sale.group ?? ''),
      text(sale.giver ?? ''),
      int(sale.amount ?? 0),
      frenchDay(sale.receivedDate),
      text(sale.employee ?? ''),
      text(sale.employeeId ?? null),
      millis(sale.created),
      `'${['active', 'finished', 'cancelled'].includes(sale.status) ? sale.status : 'active'}'`,
      `'${sale.manualStatus === 'progress' ? 'progress' : 'waiting'}'`,
      int(Math.max(0, treated ?? 0)),
      text(sale.receiver || null),
      text(sale.receiverId ?? null),
      frenchDay(sale.returnedDate),
      text(sale.archive ?? null),
      text(covered ? history.id : null),
      covered ? (entry.originalCancelled ? '0' : int(entry.originalAmount)) : 'NULL',
      text(snowflake(message)),
      bool(message && notified.has(message)),
      'now()',
    ];
  }),
);
count('dossiers', sales.length);

const archiveYear = (name) => {
  const years = sales
    .filter((sale) => sale.archive === name)
    .map((sale) => new Date(sale.created).getUTCFullYear());
  return years.length ? Math.max(...years) : null;
};
insert(
  'SalesArchive',
  ['name', 'year', 'week', 'sequence', 'mode'],
  (store.salesWeek?.archives ?? []).map((archive) => {
    const week = /^s(\d{1,2})$/i.exec(archive.name)?.[1];
    return [
      text(archive.name),
      int(archiveYear(archive.name)),
      int(week ?? null),
      '1',
      text('legacy'),
    ];
  }),
);

// Cohorte de progression du bot : mêmes dossiers, pour garder les pourcentages en cours.
const cohort = progress?.cohort;
if (cohort?.first_open_at) {
  const value = {
    start: new Date(cohort.first_open_at).toISOString(),
    createdFrom: new Date(cohort.first_open_message_at ?? cohort.first_open_at).toISOString(),
    memberIds: (cohort.message_ids ?? [])
      .map((id) => sales.find((sale) => (sale.messageId ?? sale.id) === id))
      .filter(Boolean)
      .map((sale) => saleIds.get(String(sale.id))),
  };
  insert(
    'Setting',
    ['key', 'value', 'updatedAt'],
    [[text('salesProgressCohort'), json(value), 'now()']],
    '("key") DO UPDATE SET "value" = EXCLUDED."value"',
  );
}

// --- Total de l'entreprise -----------------------------------------------------------------
if (history) {
  const reference = rows('SELECT * FROM company_history_references').find(
    (row) => row.id === history.id,
  );
  insert(
    'CompanyHistory',
    [
      'id',
      'gross',
      'company',
      'group',
      'operations',
      'asOf',
      'recordedAt',
      'recordedBy',
      'operationKey',
    ],
    [
      [
        text(history.id),
        int(history.gross),
        int(history.company),
        int(history.group),
        int(history.operations),
        isoDay(history.asOf),
        millis(history.recordedAt),
        text(history.recordedBy),
        text(reference?.operation_key ?? `import-${history.id}`),
      ],
    ],
  );
}

// --- Machines --------------------------------------------------------------------------------
const machines = [...store.machines].sort(
  (a, b) => (a.start ?? 0) - (b.start ?? 0) || String(a.id).localeCompare(String(b.id)),
);
insert(
  'Machine',
  [
    'id',
    'amount',
    'launchedBy',
    'actorId',
    'startedAt',
    'recovered',
    'recoveredBy',
    'recoveredAt',
    'cancelled',
    'machineCount',
    'unitAmount',
    'lotLabel',
    'lotYear',
    'historical',
    'discordMessageId',
    'updatedAt',
  ],
  machines.map((machine, index) => [
    int(index + 1),
    int(machine.amount ?? 0),
    text(machine.launchedBy ?? ''),
    text(machine.actorId ?? null),
    millis(machine.start),
    bool(machine.recovered),
    text(machine.recoveredBy ?? null),
    millis(machine.recoveredAt),
    bool(machine.cancelled),
    int(machine.machineCount ?? 5),
    int(machine.nominalUnitAmount ?? 200000),
    text(machine.lotLabel ?? null),
    text(
      machine.lotYear === undefined || machine.lotYear === null ? null : String(machine.lotYear),
    ),
    bool(machine.historical),
    text(snowflake(machine.messages?.launchMessageId)),
    'now()',
  ]),
);
count('lots de machines', machines.length);

const weekly = readJson('machine_weekly_stats.json');
const weekRows = [];
for (const week of [...Object.values(weekly?.history ?? {}), weekly].filter(Boolean)) {
  for (const [memberKey, user] of Object.entries(week.users ?? {})) {
    if (user?.count > 0)
      weekRows.push([
        isoDay(week.week_start),
        text(memberKey),
        text(user.name ?? ''),
        int(user.count),
      ]);
  }
}
insert('MachineWeekCount', ['weekStart', 'memberKey', 'name', 'count'], weekRows);

// --- Tombola et catalogue ----------------------------------------------------------------
const raffles = store.tombolaRecords.filter((record) => !record.deleted);
insert(
  'TombolaRecord',
  ['id', 'week', 'createdAt', 'discordMessageId'],
  raffles.map((record) => [
    text(record.id),
    isoDay(record.start),
    record.created ? millis(record.created) : `${isoDay(record.start)}::timestamp`,
    text(snowflake(record.messages?.messageId)),
  ]),
);
insert(
  'TombolaVehicle',
  ['recordId', 'position', 'name', 'type', 'price', 'bought', 'paid'],
  raffles.flatMap((record) =>
    record.vehicles.map((vehicle, position) => [
      text(record.id),
      int(position),
      text(vehicle.name ?? ''),
      text(vehicle.type === 'moto' ? 'moto' : 'voiture'),
      int(vehicle.price ?? null),
      bool(vehicle.bought),
      bool(vehicle.paid),
    ]),
  ),
);
count('fiches de tombola', raffles.length);
insert(
  'CatalogVehicle',
  ['kind', 'name'],
  ['voitures', 'motos'].flatMap((kind) =>
    [...new Set(store.catalog?.[kind] ?? [])].map((name) => [text(kind), text(name)]),
  ),
);

// --- Historique, archives Google Sheets, réglages ----------------------------------------
insert(
  'DomainEvent',
  ['id', 'createdAt', 'page', 'title', 'detail', 'author'],
  (store.events ?? []).map((event) => [
    text(event.id),
    millis(event.created),
    text(event.page),
    text(event.title),
    text(event.detail),
    text(event.author ?? ''),
  ]),
);
const sheets = store.weeklyHistory?.worksheets ?? [];
insert(
  'ArchiveSheet',
  ['sheetId', 'name'],
  sheets.map((sheet) => [int(sheet.sheetId), text(sheet.name)]),
);
insert(
  'ArchiveRow',
  [
    'sheetId',
    'row',
    'amount',
    'amountText',
    'receivedDate',
    'returnedDate',
    'group',
    'employee',
    'giver',
    'receiver',
    'status',
  ],
  sheets.flatMap((sheet) =>
    sheet.rows.map((row) => [
      int(sheet.sheetId),
      int(row.row),
      int(typeof row.amount === 'number' ? row.amount : null),
      text(row.amountText ?? ''),
      text(row.receivedDate ?? ''),
      text(row.returnedDate ?? ''),
      text(row.group ?? ''),
      text(row.employee ?? ''),
      text(row.giver ?? ''),
      text(row.receiver ?? ''),
      text(row.status ?? ''),
    ]),
  ),
);
count('feuilles d’archives', sheets.length);
const navigation = rows("SELECT value FROM metadata WHERE key = 'navigation_order'")[0];
if (navigation) {
  insert(
    'Setting',
    ['key', 'value', 'updatedAt'],
    [[text('navigationOrder'), json(JSON.parse(navigation.value)), 'now()']],
    '("key") DO UPDATE SET "value" = EXCLUDED."value"',
  );
}

// --- Coffre ----------------------------------------------------------------------------------
const logs = rows('SELECT * FROM coffre_logs');
insert(
  'CoffreLog',
  [
    'sourceId',
    'messageId',
    'eventAt',
    'action',
    'itemId',
    'amount',
    'playerName',
    'playerDiscord',
    'sourceUrl',
    'receivedAt',
  ],
  logs.map((row) => [
    text(row.source_id),
    text(row.message_id),
    seconds(row.event_at),
    text(row.action),
    text(row.item_id),
    int(row.amount),
    text(row.player_name),
    text(row.player_discord),
    text(row.source_url),
    seconds(row.received_at),
  ]),
);
count('logs du coffre', logs.length);
insert(
  'CoffreExclusion',
  ['messageId', 'reason', 'relatedSaleId'],
  rows('SELECT * FROM coffre_log_exclusions').map((row) => [
    text(row.message_id),
    text(row.reason),
    int(saleIds.get(String(row.related_sale_id)) ?? null),
  ]),
);
insert(
  'CoffreCheck',
  ['saleId', 'startedAt', 'baselineTreated', 'baselineAmount'],
  rows('SELECT * FROM coffre_checks')
    .filter((row) => saleIds.has(String(row.sale_id)))
    .map((row) => [
      int(saleIds.get(String(row.sale_id))),
      seconds(row.started_at),
      int(row.baseline_treated),
      int(row.baseline_amount),
    ]),
);

// --- Journal permanent -------------------------------------------------------------------
// Les anciennes lignes prennent des numéros négatifs : elles restent avant les nouvelles dans le
// journal (classé par numéro). Le bruit technique (requêtes, battements du bot, lectures) reste
// seulement dans la sauvegarde.
const NOISE = ['request_completed', 'bot_connection_event', 'data_read', 'page_view'];
const audit = db
  .prepare(`SELECT * FROM audit WHERE kind NOT IN (${NOISE.map(() => '?').join(',')}) ORDER BY id`)
  .all(...NOISE);
const OFFSET = 1_000_000_000_000n;
insert(
  'AuditEntry',
  ['id', 'at', 'actorId', 'kind', 'page', 'result', 'detail'],
  audit.map((row) => {
    let detail;
    try {
      detail = JSON.parse(row.detail || '{}');
    } catch {
      detail = { raw: String(row.detail) };
    }
    if (!detail || typeof detail !== 'object' || Array.isArray(detail)) detail = { value: detail };
    return [
      String(BigInt(row.id) - OFFSET),
      seconds(row.at),
      text(row.actor ?? null),
      text(row.kind),
      text(typeof detail.page === 'string' ? detail.page.slice(0, 40) : null),
      text(typeof detail.result === 'string' ? detail.result.slice(0, 40) : null),
      json({ ...detail, importedFrom: 'site-actuel' }),
    ];
  }),
);
count('lignes du journal', audit.length);

writeFileSync(
  outPath,
  `-- Transfert du site actuel. Données réelles : ne pas publier.\nBEGIN;\n${out.join('\n')}\nCOMMIT;\n`,
);
console.log('Fichier écrit :', outPath);
for (const [name, value] of Object.entries(counts)) console.log(`  ${name} : ${value}`);
