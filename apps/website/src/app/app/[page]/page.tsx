import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { CouncilPage } from '@/components/domain/council-page';
import { DeclarationPage } from '@/components/domain/declaration-page';
import { declarationPage } from '@/server/staff/declaration';
import { editStatementLine, saveStatement } from '../declaration-actions';
import { Hero } from '@/components/domain/hero';
import { canOpen } from '@/server/access';
import { councilData } from '@/server/council';
import { HistoryPage } from '@/components/domain/history-page';
import { JournalPage } from '@/components/domain/journal-page';
import { LogsPage } from '@/components/domain/logs-page';
import { MachinesPage } from '@/components/domain/machines-page';
import { OverviewPage } from '@/components/domain/overview-page';
import { ProfilePage } from '@/components/domain/profile-page';
import { RankingsPage } from '@/components/domain/rankings-page';
import { SalesPage } from '@/components/domain/sales-page';
import { StatsPage } from '@/components/domain/stats-page';
import { TeamPage } from '@/components/domain/team-page';
import { TombolaPage } from '@/components/domain/tombola-page';
import { AccountingPage } from '@/components/domain/accounting-page';
import { QuotasPage } from '@/components/domain/quotas-page';
import { GradesPage, RecruitmentPage, StaffPage } from '@/components/domain/staff-pages';
import {
  accountingPage,
  gradesPage,
  quotasPage,
  recruitmentPage,
  staffListPage,
} from '@/server/staff/views';
import {
  cancelPromotion,
  promoteAll,
  promoteEmployee,
  saveAccountingSheet,
  editAccountingSheet,
  savePayFix,
  setSheetPaid,
  saveDotWeek,
  saveEmployee,
  archiveTicket,
  sweepTickets,
  saveStaffRules,
} from '../staff-actions';
import { listSiteMembers } from '@/server/auth-store';
import { memberAvatarUrl } from '@/server/avatars';
import { memberName } from '@/server/identity';
import { readAccessRules } from '@/server/site-config';
import { coffreLogs } from '@/server/domain/coffre-logs';
import { queryJournal, readJournalFilters } from '@/server/journal';
import { PAGES } from '@/server/pages';
import {
  botConnection,
  historyEvents,
  machinesPage,
  overviewPage,
  paginate,
  rankingsPage,
  readOffset,
  salesPage,
  statsPage,
  tombolaPage,
} from '@/server/domain/views';

import {
  exportHistoryCsv,
  loadJournalEntry,
  loadMachineSheets,
  loadVehicleCatalog,
  saveCompanyHistory,
} from '../page-actions';
import {
  createCouncilAccount,
  deleteCouncilAccount,
  hideCouncilMember,
  rotateCouncilCode,
  saveCouncilAccess,
  setCouncilSiteAccess,
  updateCouncilAccount,
  backupCouncilNow,
} from '../council-actions';
import { resetProfile, saveProfile } from '../profile-actions';
import { findPage, isPageId, type PageId } from '@/server/pages';
import { requireDatabase, requireMember } from '@/server/session';

export const dynamic = 'force-dynamic';

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const page = findPage((await params).page);
  return { title: `${page?.label ?? 'Le domaine'} — L’Héritage` };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function content(
  id: PageId,
  search: SearchParams,
  session: Awaited<ReturnType<typeof requireMember>>,
) {
  const db = requireDatabase();
  switch (id) {
    case 'overview': {
      const data = await overviewPage(db);
      return <OverviewPage metrics={data.metrics} batch={data.batch} />;
    }
    case 'sales': {
      const data = await salesPage(db, {
        scope: one(search.scope) || 'current',
        query: one(search.q) ?? '',
        offset: readOffset(one(search.offset)),
      });
      return <SalesPage data={data} now={Date.now()} />;
    }
    case 'machines': {
      const data = await machinesPage(db, {
        status: one(search.status) || 'all',
        query: one(search.q) ?? '',
        offset: readOffset(one(search.offset)),
      });
      return <MachinesPage data={data} loadSheets={loadMachineSheets} />;
    }
    case 'tombola':
      return (
        <TombolaPage
          data={await tombolaPage(db, one(search.week))}
          loadCatalog={loadVehicleCatalog}
        />
      );
    case 'history':
      return (
        <HistoryPage
          data={await historyEvents(db, { offset: readOffset(one(search.offset)) })}
          exportCsv={exportHistoryCsv}
        />
      );
    case 'stats':
      return <StatsPage data={await statsPage(db)} saveHistory={saveCompanyHistory} />;
    case 'rankings':
      return <RankingsPage data={await rankingsPage(db)} selected={one(search.report)} />;
    case 'team': {
      const members = (await listSiteMembers(db, readAccessRules())).map(({ member }) => ({
        id: member.id,
        displayName: memberName(member),
        discordName: member.username,
        avatarUrl: memberAvatarUrl(member),
      }));
      const page = paginate(members, readOffset(one(search.offset)), 50);
      return <TeamPage members={page.rows} pagination={page.pagination} />;
    }
    case 'profile': {
      const { member, access } = session;
      return (
        <ProfilePage
          profile={{
            id: member.id,
            displayName: memberName(member),
            accountName: member.loginName ?? member.username,
            roleLabel:
              access.kind === 'owner' ? 'Administrateur Suprême' : (access.role?.name ?? 'Employé'),
            avatarUrl: memberAvatarUrl(member),
            code: member.loginName !== null,
            createdAt: member.createdAt.getTime(),
            lastLoginAt: member.lastLoginAt.getTime(),
          }}
          save={saveProfile}
          reset={resetProfile}
        />
      );
    }
    case 'journal': {
      const filters = readJournalFilters(
        Object.fromEntries(Object.entries(search).map(([key, value]) => [key, one(value)])),
      );
      const data = await queryJournal(db, filters);
      return (
        <JournalPage
          data={{
            ...data,
            filters: {
              q: filters.q,
              actor: filters.actor,
              page: filters.page,
              result: filters.result,
              from: filters.from,
              to: filters.to,
              limit: filters.limit,
            },
            pages: PAGES.filter((page) => page.id !== 'profile').map(({ id, label }) => ({
              id,
              label,
            })),
          }}
          loadEntry={loadJournalEntry}
        />
      );
    }
    case 'staff':
      return (
        <StaffPage
          data={await staffListPage(db)}
          save={saveEmployee}
          archive={archiveTicket}
          sweep={sweepTickets}
        />
      );
    case 'quotas':
      return (
        <QuotasPage
          data={await quotasPage(db, one(search.week))}
          promote={promoteEmployee}
          promoteAll={promoteAll}
          cancelPromotion={cancelPromotion}
          canPromote={session.access.kind === 'owner' || canOpen(session.access, 'promote')}
        />
      );
    case 'grades':
      return <GradesPage data={await gradesPage(db)} save={saveStaffRules} />;
    case 'recruitment':
      return <RecruitmentPage data={await recruitmentPage(db, one(search.week))} />;
    case 'accounting': {
      // La Déclaration est dans la Comptabilité, pour qui a aussi le droit de l'ouvrir.
      const [data, declaration] = await Promise.all([
        accountingPage(db, one(search.week)),
        canOpen(session.access, 'declaration') ? declarationPage(db, one(search.week)) : null,
      ]);
      return (
        <AccountingPage
          data={data}
          declaration={
            declaration ? { data: declaration, saveStatement, editLine: editStatementLine } : null
          }
          saveSheet={saveAccountingSheet}
          editSheet={editAccountingSheet}
          fixPay={savePayFix}
          setPaid={setSheetPaid}
          saveDotWeek={saveDotWeek}
        />
      );
    }
    case 'declaration': {
      const week = one(search.week);
      if (canOpen(session.access, 'accounting')) {
        redirect(`/app/accounting?tab=income${week ? `&week=${encodeURIComponent(week)}` : ''}`);
      }
      return (
        <DeclarationPage
          data={await declarationPage(db, one(search.week))}
          saveStatement={saveStatement}
          editLine={editStatementLine}
        />
      );
    }
    case 'logs':
      return <LogsPage data={await coffreLogs(db, readOffset(one(search.offset)))} />;
    case 'council':
      return (
        <CouncilPage
          data={await councilData(db, readAccessRules().ownerId)}
          actions={{
            saveAccess: saveCouncilAccess,
            createAccount: createCouncilAccount,
            updateAccount: updateCouncilAccount,
            rotateCode: rotateCouncilCode,
            deleteAccount: deleteCouncilAccount,
            hideMember: hideCouncilMember,
            setSiteAccess: setCouncilSiteAccess,
            backupNow: backupCouncilNow,
          }}
        />
      );
    default:
      return (
        <section className="panel">
          <p className="empty">Cette page arrive bientôt dans la nouvelle version du site.</p>
        </section>
      );
  }
}

/** Une page du domaine : bandeau du haut (static/index.html, `.hero`) puis contenu. */
export default async function DomainPage({
  params,
  searchParams,
}: {
  params: Promise<{ page: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const id = (await params).page;
  if (!isPageId(id)) notFound();
  const session = await requireMember(id);
  const page = findPage(id)!;
  const [body, bot] = await Promise.all([
    content(id, await searchParams, session) as Promise<ReactNode>,
    botConnection(requireDatabase()),
  ]);
  return (
    <>
      <Hero page={page} bot={bot} />
      <div id="page-announcement" className="visually-hidden" role="status" aria-live="polite">
        Page ouverte : {page.label}
      </div>
      <section id="content" className="content">
        {body}
      </section>
    </>
  );
}
