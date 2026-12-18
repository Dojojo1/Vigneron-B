'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import { performDomainAction } from '@/app/app/domain-actions';

import { useShell } from '../shell-context';

/**
 * Envoie une opération métier : une clé unique par envoi (un double clic ou une reprise ne
 * l'appliquent qu'une fois), message d'erreur clair, puis relecture de la page.
 */
export function useDomainAction() {
  const router = useRouter();
  const { toast } = useShell();
  return useCallback(
    async (
      page: string,
      action: string,
      id: string | null,
      values: Record<string, unknown> = {},
    ) => {
      try {
        const result = await performDomainAction(page, action, id, values, crypto.randomUUID());
        if (!result.ok) {
          toast(result.error);
          return false;
        }
        router.refresh();
        return true;
      } catch {
        toast(
          'L’enregistrement n’a pas pu être confirmé : vérifie l’historique avant de refaire l’action.',
        );
        return false;
      }
    },
    [router, toast],
  );
}
