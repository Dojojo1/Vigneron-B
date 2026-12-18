import { z } from 'zod';

/**
 * Envoi d'une sauvegarde dans le dépôt GitHub privé du domaine (ADR 0007), en un seul commit.
 * Les fichiers déjà présents (images) ne sont pas renvoyés.
 */

const configSchema = z.object({
  BACKUP_GITHUB_REPO: z
    .string()
    .trim()
    .regex(/^[\w.-]+\/[\w.-]+$/),
  BACKUP_GITHUB_TOKEN: z
    .string()
    .trim()
    .min(20)
    .regex(/^[\w-]+$/),
});

export interface BackupConfig {
  repo: string;
  token: string;
}

/** null : variable manquante ou invalide, sauvegarde désactivée. */
export function readBackupConfig(env: Record<string, string | undefined>): BackupConfig | null {
  const parsed = configSchema.safeParse(env);
  return parsed.success
    ? { repo: parsed.data.BACKUP_GITHUB_REPO, token: parsed.data.BACKUP_GITHUB_TOKEN }
    : null;
}

/** Erreur lisible dans le Conseil des Accès ; ne contient jamais le jeton. */
export class BackupError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

const REASONS: Record<number, string> = {
  401: 'jeton GitHub refusé (expiré ou faux)',
  403: "jeton GitHub sans droit d'écriture sur ce dépôt",
  404: 'dépôt introuvable, ou jeton sans accès à ce dépôt',
};

function client({ repo, token }: BackupConfig) {
  return async <T>(method: string, path: string, body?: object): Promise<T> => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'heritage-backup',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      const reason = REASONS[response.status] ?? `GitHub a répondu ${response.status}`;
      throw new BackupError(reason, response.status);
    }
    return (await response.json()) as T;
  };
}

const base64 = (data: Uint8Array) => Buffer.from(data).toString('base64');

export async function pushBackup(
  config: BackupConfig,
  files: { path: string; read: () => Promise<Uint8Array> }[],
  message: string,
) {
  const gh = client(config);
  const { default_branch: branch } = await gh<{ default_branch: string }>('GET', '');
  const head = async () =>
    (await gh<{ object: { sha: string } }>('GET', `/git/ref/heads/${branch}`)).object.sha;

  let parent: string;
  try {
    parent = await head();
  } catch (error) {
    // dépôt tout neuf, sans aucun commit : l'API Git refuse de travailler dessus, on le démarre
    if (!(error instanceof BackupError && [404, 409].includes(error.status))) throw error;
    await gh('PUT', '/contents/README.md', {
      message: 'Dépôt des sauvegardes',
      content: base64(
        new TextEncoder().encode(
          '# Sauvegardes de L’Héritage\n\nÉcrit par le site (ADR 0007). Dépôt à garder privé.\n',
        ),
      ),
    });
    parent = await head();
  }

  const commit = await gh<{ tree: { sha: string } }>('GET', `/git/commits/${parent}`);
  const tree = await gh<{ tree: { path: string }[]; truncated: boolean }>(
    'GET',
    `/git/trees/${commit.tree.sha}?recursive=1`,
  );
  const present = new Set(tree.truncated ? [] : tree.tree.map((entry) => entry.path));

  const entries = [];
  for (const file of files) {
    if (present.has(file.path)) continue;
    const blob = await gh<{ sha: string }>('POST', '/git/blobs', {
      content: base64(await file.read()),
      encoding: 'base64',
    });
    entries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const next = await gh<{ sha: string }>('POST', '/git/trees', {
    base_tree: commit.tree.sha,
    tree: entries,
  });
  const created = await gh<{ sha: string }>('POST', '/git/commits', {
    message,
    tree: next.sha,
    parents: [parent],
  });
  await gh('PATCH', `/git/refs/heads/${branch}`, { sha: created.sha });
  return { sent: entries.length };
}
