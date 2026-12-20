import { canOpen } from '@/server/access';
import { getDatabase } from '@/server/database';
import { optionalSession } from '@/server/session';
import { readCapture } from '@/server/staff/capture-store';

export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Capture du relevé (page Déclaration, ADR 0013), pour qui peut ouvrir la Déclaration. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await optionalSession();
  if (!session) return new Response(null, { status: 401 });
  if (!canOpen(session.access, 'declaration')) return new Response(null, { status: 403 });
  const { id } = await params;
  const db = getDatabase()?.prisma;
  const capture = UUID.test(id) && db ? await readCapture(db, id) : null;
  if (!capture) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(capture.data), {
    headers: {
      'content-type': capture.type,
      // Une capture ne change jamais : son adresse est son identifiant.
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
