import { listen } from '@/server/live';
import { optionalSession } from '@/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Canal en direct (ADR 0003) : annonce chaque changement aux onglets ouverts, qui relisent alors leur
 * page. Aucune donnée ne passe ici, seulement le sujet du changement.
 */
export async function GET(request: Request) {
  if (!(await optionalSession())) return new Response(null, { status: 401 });
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      // Reconnexion après 3 s si le canal tombe ; un commentaire régulier garde la connexion.
      send('retry: 3000\n\n');
      const unsubscribe = listen((topics) => send(`data: ${JSON.stringify(topics)}\n\n`));
      const keepAlive = setInterval(() => send(': ping\n\n'), 25_000);
      stop = () => {
        clearInterval(keepAlive);
        unsubscribe();
      };
      request.signal.addEventListener('abort', () => {
        stop();
        try {
          controller.close();
        } catch {
          // Déjà fermé.
        }
      });
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}
