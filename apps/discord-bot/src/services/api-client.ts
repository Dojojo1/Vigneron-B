import type {
  BotActionRequest,
  BotActionResponse,
  BotLinkRequest,
  BotOkResponse,
  BotPollRequest,
  BotPollResponse,
  BotViewRequest,
  BotViewResponse,
  CoffreLogsRequest,
  DiscordMember,
  DiscordMembersSyncResponse,
  DiscordRole,
  DiscordRolesSyncResponse,
} from '@heritage/contracts';
import {
  apiErrorResponseSchema,
  botActionResponseSchema,
  botOkResponseSchema,
  botPollResponseSchema,
  botViewResponseSchema,
  discordMembersSyncResponseSchema,
  discordRolesSyncResponseSchema,
} from '@heritage/contracts';
import type { z } from 'zod';

type ApiClientErrorCode =
  | 'INVALID_RESPONSE'
  | 'REQUEST_FAILED'
  | 'REQUEST_TIMEOUT'
  | 'REQUEST_ABORTED'
  | 'MISSING_CREDENTIAL';

export class ApiClientError extends Error {
  readonly code: ApiClientErrorCode;
  readonly status: number | undefined;

  constructor(code: ApiClientErrorCode, status?: number) {
    // Ne jamais propager URL, clé, texte réseau ou corps de réponse.
    super(code);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Panne passagère du site (injoignable, trop lent, en redémarrage ou en erreur 5xx) : la même
 * requête peut réussir plus tard. Un refus (4xx) ne se répare pas en réessayant.
 */
export function isTemporaryApiError(error: unknown): boolean {
  if (!(error instanceof ApiClientError)) return false;
  if (error.code === 'REQUEST_TIMEOUT') return true;
  if (error.code !== 'REQUEST_FAILED' && error.code !== 'INVALID_RESPONSE') return false;
  return error.status === undefined || error.status >= 500;
}

interface ApiClientOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
  /** Clé partagée avec le site, exigée par toutes les routes du bot. */
  serviceCredential?: string | undefined;
}

/** Seul accès du bot aux données : les routes `/api/bot/*` du site (ADR 0005). */
export interface ApiClient {
  /** Remplace la liste des rôles du serveur connue du site. */
  putDiscordRoles(roles: DiscordRole[], signal?: AbortSignal): Promise<DiscordRolesSyncResponse>;
  /** Envoie tous les membres du serveur et leurs rôles : grades et accès du site. */
  putDiscordMembers(
    members: DiscordMember[],
    signal?: AbortSignal,
  ): Promise<DiscordMembersSyncResponse>;
  /** Confirme les demandes faites et reçoit les nouvelles, les rappels dus et les réglages. */
  poll(request: BotPollRequest): Promise<BotPollResponse>;
  /** Opération lancée depuis Discord, au nom du membre qui a cliqué. */
  action(request: BotActionRequest): Promise<BotActionResponse>;
  /** Fiche à afficher, par numéro ou par message Discord. */
  view(request: BotViewRequest): Promise<BotViewResponse>;
  /** Enregistre un message publié pour une fiche. */
  link(request: BotLinkRequest): Promise<BotOkResponse>;
  /** Journaux du coffre relayés. */
  coffre(request: CoffreLogsRequest): Promise<BotOkResponse>;
}

/** Transport technique : aucune politique de nouvel essai implicite. */
export function createApiClient(options: ApiClientOptions): ApiClient {
  let baseUrl: URL;
  try {
    baseUrl = new URL(options.baseUrl);
  } catch {
    throw new Error('API base URL must be a valid HTTP(S) origin.');
  }
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
    throw new Error('API base URL must be HTTP(S), without embedded credentials.');
  }
  if (baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
    throw new Error('API base URL must be an origin, without path, query or fragment.');
  }
  const timeoutMs = options.timeoutMs ?? 3_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000) {
    throw new Error('API timeout must be between 1 and 30000 ms.');
  }
  const fetchRequest = options.fetch ?? globalThis.fetch;

  /** Toutes les routes du bot : clé de service, corps JSON, réponse vérifiée par son contrat. */
  async function send<T>(
    schema: z.ZodType<T>,
    method: 'PUT' | 'POST',
    path: string,
    body: unknown,
    signal: AbortSignal | undefined,
  ): Promise<T> {
    if (signal?.aborted) throw new ApiClientError('REQUEST_ABORTED');
    if (!options.serviceCredential) throw new ApiClientError('MISSING_CREDENTIAL');
    const headers = {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${options.serviceCredential}`,
    };
    const timeout = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const response = await fetchRequest(new URL(path, baseUrl), {
        method,
        headers,
        body: JSON.stringify(body),
        signal: combinedSignal,
        redirect: 'error',
      });
      const payload: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        // Vérifier le contrat sans laisser un message serveur arbitraire traverser la frontière.
        if (!apiErrorResponseSchema.safeParse(payload).success) {
          throw new ApiClientError('INVALID_RESPONSE', response.status);
        }
        throw new ApiClientError('REQUEST_FAILED', response.status);
      }
      const result = schema.safeParse(payload);
      if (!result.success) throw new ApiClientError('INVALID_RESPONSE');
      return result.data;
    } catch (error) {
      if (error instanceof ApiClientError) throw error;
      if (signal?.aborted) throw new ApiClientError('REQUEST_ABORTED');
      if (timeout.aborted) throw new ApiClientError('REQUEST_TIMEOUT');
      throw new ApiClientError('REQUEST_FAILED');
    }
  }

  return {
    putDiscordRoles: (roles, signal) =>
      send(discordRolesSyncResponseSchema, 'PUT', '/api/bot/roles', { roles }, signal),
    putDiscordMembers: (members, signal) =>
      send(discordMembersSyncResponseSchema, 'PUT', '/api/bot/members', { members }, signal),
    poll: (request) => send(botPollResponseSchema, 'POST', '/api/bot/poll', request, undefined),
    action: (request) =>
      send(botActionResponseSchema, 'POST', '/api/bot/action', request, undefined),
    view: (request) => send(botViewResponseSchema, 'POST', '/api/bot/view', request, undefined),
    link: (request) => send(botOkResponseSchema, 'POST', '/api/bot/link', request, undefined),
    coffre: (request) => send(botOkResponseSchema, 'POST', '/api/bot/coffre', request, undefined),
  };
}
