'use client';

import { useState } from 'react';

import type { MachineView } from '@/server/domain/views';

import { useShell } from '../shell-context';
import { brusselsTime, lotName } from './format';
import { Field, FormDialog, OperationActor } from './form-dialog';
import type { MachineCardActions } from './machine-card';
import { useDomainAction } from './use-domain-action';

type MachineForm =
  { mode: 'add-machine' } | { mode: 'edit-machine-time'; machine: MachineView } | null;

/**
 * Actions sur les lots, partagées par le tableau de bord et la page Machines : lancer, corriger
 * l'heure, récupérer, annuler (avec les mêmes confirmations que le site actuel).
 */
export function useMachineActions(batch: MachineView | null) {
  const run = useDomainAction();
  const { toast } = useShell();
  const [form, setForm] = useState<MachineForm>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const perform = async (action: string, machine: MachineView) => {
    if (
      action === 'cancel-machine' &&
      !confirm('Annuler ce lot ? Le bot arrêtera ses rappels et conservera son historique.')
    ) {
      return;
    }
    setBusy(`${action}:${machine.id}`);
    try {
      await run('machines', action, machine.id);
    } finally {
      setBusy(null);
    }
  };

  const cardActions: MachineCardActions = {
    busy,
    editTime: (machine) => setForm({ mode: 'edit-machine-time', machine }),
    run: (action, machine) => void perform(action, machine),
  };

  const launch = () => {
    if (batch) {
      toast('Récupère le lot précédent avant de lancer un nouveau lot.');
      return;
    }
    setForm({ mode: 'add-machine' });
  };

  const dialog =
    form?.mode === 'add-machine' ? (
      <FormDialog
        title="Lancer les 5 machines."
        onClose={() => setForm(null)}
        onSubmit={(values) => run('machines', 'add-machine', null, values)}
      >
        <OperationActor />
        <Field
          label="Montant TOTAL du lot ($)"
          name="amount"
          inputMode="numeric"
          maxLength={20}
          placeholder="Vide = 1 000 000 $"
        />
        <p className="demo-notice">
          5 machines × 200 000 $ = 1 000 000 $ habituellement. Vide = 1 000 000 $ au total, jamais
          par machine. Un seul compteur de 4 h 45. Corrige le montant total si nécessaire, dans la
          limite de 1 000 000 $.
        </p>
      </FormDialog>
    ) : form?.mode === 'edit-machine-time' ? (
      <FormDialog
        title={`Heure de ${lotName(form.machine)}`}
        onClose={() => setForm(null)}
        onSubmit={(values) => run('machines', 'edit-machine-time', form.machine.id, values)}
      >
        <Field
          label="Heure de lancement · France (jour ajusté par le bot)"
          name="launchTime"
          defaultValue={brusselsTime(form.machine.start)}
          placeholder="HH:MM"
          required
          maxLength={5}
        />
      </FormDialog>
    ) : null;

  return { cardActions, launch, dialog, busy, perform, editTime: cardActions.editTime };
}
