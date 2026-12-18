'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';

import { signOut } from '@/app/auth-actions';

import { useShell } from '../shell-context';
import { when } from './format';

export interface ProfileData {
  id: string;
  displayName: string;
  accountName: string;
  roleLabel: string;
  avatarUrl: string;
  code: boolean;
  createdAt: number;
  lastLoginAt: number;
}

type Result = { ok: true } | { ok: false; error: string };

/** Mon Registre (static/secure.js, `profilePage`). */
export function ProfilePage({
  profile,
  save,
  reset,
}: {
  profile: ProfileData;
  save: (form: FormData) => Promise<Result>;
  reset: () => Promise<Result>;
}) {
  const { toast } = useShell();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const nameLocked = !profile.code;

  const finish = async (work: () => Promise<Result>, success?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) {
        toast(result.error);
        return;
      }
      const photo = form.current?.querySelector<HTMLInputElement>('[name=photo]');
      if (photo) photo.value = '';
      router.refresh();
      if (success) toast(success);
    } catch {
      toast('L’enregistrement a échoué. Réessaie dans un instant.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const photo = data.get('photo');
    if (photo instanceof File && photo.size > 10 * 1024 * 1024) {
      toast('Choisis une photo de 10 Mo maximum.');
      return;
    }
    if (nameLocked) data.delete('displayName');
    void finish(() => save(data), 'Ton profil est enregistré.');
  };

  return (
    <section className="panel register-panel">
      <div className="register-heading">
        {/* eslint-disable-next-line @next/next/no-img-element -- photo de profil */}
        <img
          className="register-avatar"
          src={profile.avatarUrl}
          alt={`Avatar de ${profile.displayName}`}
        />
        <div>
          <p className="eyebrow">MON REGISTRE</p>
          <h2>{profile.displayName}</h2>
          <p>{profile.roleLabel}</p>
        </div>
      </div>
      <dl className="register-details">
        <div>
          <dt>{profile.code ? 'Compte du site' : 'Compte Discord'}</dt>
          <dd>{profile.accountName}</dd>
        </div>
        <div>
          <dt>Identifiant permanent</dt>
          <dd>{profile.id}</dd>
        </div>
        <div>
          <dt>Entrée au registre</dt>
          <dd>{when(profile.createdAt)}</dd>
        </div>
        <div>
          <dt>Dernière connexion</dt>
          <dd>{when(profile.lastLoginAt)}</dd>
        </div>
      </dl>
      <form
        id="secure-profile-form"
        ref={form}
        onSubmit={submit}
        data-submitting={busy || undefined}
      >
        <label className="field">
          {nameLocked ? 'Surnom sur le serveur Discord' : 'Pseudo sur L’Héritage'}
          <input
            name="displayName"
            key={profile.displayName}
            defaultValue={profile.displayName}
            {...(nameLocked
              ? { readOnly: true, 'aria-describedby': 'discord-name-note' }
              : { required: true, maxLength: 60 })}
          />
        </label>
        {nameLocked ? (
          <p className="form-note" id="discord-name-note">
            Ce pseudo suit automatiquement ton surnom sur le serveur. Tu peux le modifier dans
            Discord.
          </p>
        ) : null}
        <label className="field">
          Photo sur L’Héritage
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
        </label>
        <p className="form-note">
          JPG, PNG ou WebP · 10 Mo maximum. Ces changements concernent uniquement L’Héritage.
        </p>
        <div className="register-actions">
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer mon profil →'}
          </button>
          <button
            className="button glass"
            type="button"
            id="restore-discord-profile"
            disabled={busy}
            onClick={() => void finish(reset)}
          >
            {profile.code ? 'Rétablir le profil d’origine' : 'Rétablir mon profil Discord'}
          </button>
          <button
            className="button glass"
            type="button"
            id="register-logout"
            onClick={() => void signOut()}
          >
            Se déconnecter
          </button>
        </div>
      </form>
    </section>
  );
}
