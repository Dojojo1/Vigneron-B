import { redirect } from 'next/navigation';

import { landingPage } from '@/server/access';
import { requireMember } from '@/server/session';

export const dynamic = 'force-dynamic';

/** Entrée du domaine : le tableau de bord si permis, sinon « Mon Registre ». */
export default async function DomainEntry() {
  const { access } = await requireMember();
  redirect(`/app/${landingPage(access)}`);
}
