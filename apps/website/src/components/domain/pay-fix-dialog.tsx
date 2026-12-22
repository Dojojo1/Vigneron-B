'use client';

import type { StaffResult } from '@/app/app/staff-actions';
import type { AccountingView } from '@/server/staff/views';

import { Field, FormDialog } from './form-dialog';
import { money, useSubmit } from './staff-common';

type Line = AccountingView['sheet']['lines'][number];
type Part = 'salary' | 'prime';

const WORDS: Record<Part, { label: string; saved: string; reset: string }> = {
  salary: {
    label: 'Salaire',
    saved: 'Salaire enregistré.',
    reset: 'Salaire rendu au calcul.',
  },
  prime: {
    label: 'Prime',
    saved: 'Prime enregistrée.',
    reset: 'Prime rendue au calcul.',
  },
};

/** Fenêtre « salaire ou prime fixés à la main » d'une ligne de la Fiche de compta. */
export function PayFixDialog({
  week,
  line,
  part,
  onClose,
  save,
}: {
  week: AccountingView['week'];
  line: Line;
  part: Part;
  onClose: () => void;
  save: (input: {
    part: Part;
    week: string;
    key: string;
    amount: string;
    note: string;
    dropCarry?: boolean;
  }) => Promise<StaffResult>;
}) {
  const submit = useSubmit();
  const words = WORDS[part];
  const computed = part === 'salary' ? line.salaryComputed : line.prime + line.adjustment;
  const fixed = part === 'salary' ? line.salaryFixed : line.primeFixed;
  const dropped = line.carryDropped[part];
  const received = line.carryIn[part] + dropped;
  return (
    <FormDialog
      title={`${words.label} de ${line.name}`}
      eyebrow={`LA FICHE DE COMPTA · ${words.label.toUpperCase()}`}
      note={null}
      submitLabel={`Enregistrer ${part === 'salary' ? 'le salaire' : 'la prime'}`}
      onClose={onClose}
      onSubmit={(values) =>
        submit(
          () =>
            save({
              part,
              week: week.key,
              key: line.key,
              amount: values.amount ?? '',
              note: values.note ?? '',
              dropCarry: values.dropCarry === 'on',
            }),
          values.amount?.trim() || values.dropCarry ? words.saved : words.reset,
        )
      }
    >
      <p className="form-note">
        {words.label} calculé{part === 'prime' ? 'e' : ''} cette semaine : {money(computed)}. Le
        montant tapé le remplace pour la semaine {week.number} seulement ; 0 met{' '}
        {part === 'salary' ? 'le salaire' : 'la prime'} à zéro. Le plafond du barème et le report de
        la semaine passée s’appliquent toujours. Laisse vide pour revenir au calcul.
      </p>
      <Field
        label={`${words.label} de la semaine ($)`}
        name="amount"
        inputMode="numeric"
        defaultValue={fixed ?? ''}
      />
      {received ? (
        <label className="checkbox-field">
          <input type="checkbox" name="dropCarry" defaultChecked={dropped > 0} />
          Annuler le report reçu de la semaine passée ({money(received)}) : il ne sera ni versé ni
          reporté à la semaine suivante.
        </label>
      ) : null}
      <Field label="Raison" name="note" maxLength={200} />
    </FormDialog>
  );
}
