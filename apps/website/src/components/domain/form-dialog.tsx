'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { useShell } from '../shell-context';

/**
 * Fenêtre de saisie du site actuel (`#form-dialog` de static/index.html) : titre, champs, bouton
 * « Enregistrer ». Elle reste ouverte et garde la saisie si l'envoi échoue.
 */
export function FormDialog({
  title,
  raffle = false,
  className,
  readOnly = false,
  submitLabel,
  eyebrow = 'LE DOMAINE · NOUVELLE OPÉRATION',
  note = 'Les opérations sont enregistrées sur le site, puis Discord est mis à jour par le bot.',
  onSubmit,
  onClose,
  onInput,
  children,
}: {
  title: string;
  raffle?: boolean;
  /** Classe en plus sur la fenêtre (largeur…). */
  className?: string;
  readOnly?: boolean;
  submitLabel?: ReactNode;
  /** Surtitre de la fenêtre. */
  eyebrow?: string;
  /** Note sous les champs ; null : aucune. */
  note?: ReactNode;
  /** Valeurs du formulaire ; renvoie vrai si l'opération est enregistrée. */
  onSubmit(values: Record<string, string>): Promise<boolean>;
  onClose(): void;
  onInput?(form: HTMLFormElement): void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useShell();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      toast('L’opération précédente est encore en cours d’enregistrement.');
      return;
    }
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(
      [...new FormData(form).entries()].map(([key, value]) => [key, String(value)]),
    );
    setSubmitting(true);
    try {
      if (await onSubmit(values)) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      id="form-dialog"
      ref={dialog}
      className={[raffle ? 'raffle-dialog' : '', className ?? ''].join(' ').trim() || undefined}
      aria-labelledby="dialog-title"
      onClose={onClose}
      onClick={(event) => {
        // Clic sur le fond (en dehors du cadre) : fermeture, comme le site actuel.
        if (event.target !== dialog.current) return;
        const rect = dialog.current.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          dialog.current.close();
        }
      }}
    >
      <form
        id="entry-form"
        noValidate={false}
        onSubmit={submit}
        onInput={(event) => onInput?.(event.currentTarget)}
        data-submitting={submitting || undefined}
      >
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id="dialog-title">{title}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            id="close-dialog"
            aria-label="Fermer"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <fieldset
          id="form-fields"
          disabled={readOnly}
          style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
        >
          {children}
        </fieldset>
        {note ? <p className="form-note">{note}</p> : null}
        {readOnly ? null : (
          <button
            className="button primary submit"
            type="submit"
            disabled={submitting}
            aria-busy={submitting || undefined}
          >
            {submitting
              ? 'Enregistrement…'
              : (submitLabel ?? (
                  <>
                    Enregistrer <span>↗</span>
                  </>
                ))}
          </button>
        )}
      </form>
    </dialog>
  );
}

export function Field({
  label,
  name,
  defaultValue = '',
  ...attributes
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      {label}
      <input name={name} defaultValue={defaultValue} {...attributes} />
    </label>
  );
}

/** Auteur de l'opération (static/app.js, `operationActor`). */
export function OperationActor({
  creator,
}: {
  creator?: { name: string; mine: boolean } | undefined;
}) {
  const { viewer } = useShell();
  const name = creator?.name ?? viewer.name ?? 'Votre profil';
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toLocaleUpperCase('fr');
  const avatar = (!creator || creator.mine) && viewer.avatarUrl;
  return (
    <div className="operation-actor" role="group" aria-label="Auteur de l’opération">
      <span className="operation-actor-avatar" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- photo de profil */}
        {avatar ? <img src={avatar} alt="" /> : initials}
      </span>
      <div>
        <small>{creator ? 'Dossier créé par' : 'Opération effectuée par'}</small>
        <strong>{name}</strong>
        <span>
          {creator
            ? 'L’auteur du dossier reste conservé.'
            : 'Votre profil · attribution automatique'}
        </span>
      </div>
    </div>
  );
}
