import { canOpen } from '@/server/access';
import { getDatabase } from '@/server/database';
import { optionalSession } from '@/server/session';

export const runtime = 'nodejs';

/** Photo choisie dans « Mon Registre » : la sienne, ou celle d'un membre pour qui voit l'Équipe. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await optionalSession();
  const { id } = await params;
  if (!session) return new Response(null, { status: 401 });
  if (session.member.id !== id && !canOpen(session.access, 'team')) {
    return new Response(null, { status: 403 });
  }
  const member = await getDatabase()?.prisma.member.findUnique({
    where: { id },
    select: { avatar: true, avatarType: true },
  });
  if (!member?.avatar || !member.avatarType) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(member.avatar), {
    headers: {
      'content-type': member.avatarType,
      // L'adresse change avec la photo (paramètre v) : le navigateur peut la garder.
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
