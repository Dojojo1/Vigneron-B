'use client';

import { useState } from 'react';

import { frenchDay, money } from './format';
import { Field, FormDialog } from './form-dialog';
import { useDomainAction } from './use-domain-action';
import { useQueryUpdate } from './use-query';
import { VehicleMark, VehiclePicker } from './vehicle-picker';

interface Vehicle {
  position: number;
  name: string;
  type: 'voiture' | 'moto';
  price: number | null;
  bought: boolean;
  paid: boolean;
}

interface TombolaRecord {
  id: string;
  week: string;
  vehicles: Vehicle[];
}

export interface TombolaPageData {
  weeks: string[];
  week: string;
  records: TombolaRecord[];
}

type Catalog = { voitures: string[]; motos: string[] };

type DraftVehicle = { key: number; name: string; type: 'voiture' | 'moto'; price: string };

function parsePrice(text: string) {
  const digits = text.replace(/[\s.,]/g, '');
  if (!/^\d+$/.test(digits)) throw new Error('invalid');
  return Number(digits);
}

/** Fiche de tombola : création ou modification, de 2 à 50 véhicules (static/app.js). */
function RaffleForm({
  record,
  week,
  catalog,
  onClose,
  onSubmit,
}: {
  record: TombolaRecord | null;
  week: string;
  catalog: Catalog;
  onClose(): void;
  onSubmit(values: Record<string, string>): Promise<boolean>;
}) {
  const [vehicles, setVehicles] = useState<DraftVehicle[]>(() =>
    (record?.vehicles ?? [null, null]).map((vehicle, key) => ({
      key,
      name: vehicle?.name ?? '',
      type: vehicle?.type ?? 'voiture',
      price: vehicle?.price === null || vehicle?.price === undefined ? '' : String(vehicle.price),
    })),
  );
  const change = (key: number, patch: Partial<DraftVehicle>) =>
    setVehicles((items) => items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  let total = 0;
  let pending = 0;
  let invalid = 0;
  for (const vehicle of vehicles) {
    if (!vehicle.price.trim()) pending++;
    else {
      try {
        total += parsePrice(vehicle.price);
      } catch {
        invalid++;
      }
    }
  }
  return (
    <FormDialog
      title={record ? 'Modifier la fiche Tombola' : 'Préparer la tombola.'}
      raffle
      submitLabel={
        <>
          Enregistrer la fiche <span>↗</span>
        </>
      }
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <div className="raffle-week-row">
        <div>
          <p className="eyebrow">LA SÉLECTION DU DOMAINE</p>
          <p>Les belles mécaniques font les belles soirées.</p>
        </div>
        <Field
          label="Semaine de la tombola"
          name="weekDate"
          defaultValue={frenchDay(record?.week ?? week)}
          placeholder="JJ/MM ou JJ/MM/AAAA"
          maxLength={10}
        />
        <small>Une date suffit. Laisse vide pour cette semaine.</small>
      </div>
      <div className="raffle-vehicle-grid" id="raffle-vehicle-grid">
        {vehicles.map((vehicle, index) => (
          <fieldset
            className="vehicle-fields raffle-vehicle"
            data-vehicle-index={index}
            key={vehicle.key}
          >
            <legend className="vehicle-legend">Véhicule {index + 1}</legend>
            <div className="raffle-vehicle-heading">
              <span className="raffle-vehicle-mark">
                <VehicleMark type={vehicle.type} />
              </span>
              <div>
                <p className="eyebrow">VÉHICULE {String(index + 1).padStart(2, '0')}</p>
                <h3 className="raffle-vehicle-title">{vehicle.name.trim() || 'À sélectionner'}</h3>
              </div>
              <span className="raffle-vehicle-number" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
            </div>
            <div
              className="vehicle-type-picker"
              role="group"
              aria-label={`Type du véhicule ${index + 1}`}
            >
              {(['voiture', 'moto'] as const).map((kind) => (
                <label key={kind}>
                  <input
                    type="radio"
                    name={`type${index}`}
                    value={kind}
                    checked={vehicle.type === kind}
                    onChange={() => change(vehicle.key, { type: kind })}
                  />
                  <span>{kind === 'moto' ? 'Moto' : 'Voiture'}</span>
                </label>
              ))}
            </div>
            <VehiclePicker
              name={`vehicle${index}`}
              type={vehicle.type}
              catalog={catalog}
              defaultValue={vehicle.name}
              onChange={(name) => change(vehicle.key, { name })}
            />
            <label className="field vehicle-price-field">
              Prix d’achat
              <span className="vehicle-price-input">
                <input
                  name={`price${index}`}
                  value={vehicle.price}
                  onChange={(event) => change(vehicle.key, { price: event.target.value })}
                  inputMode="numeric"
                  placeholder="En attente de prix"
                  maxLength={15}
                />
                <span aria-hidden="true">$</span>
              </span>
            </label>
            <p className="vehicle-price-help">Le prix peut être renseigné plus tard.</p>
          </fieldset>
        ))}
      </div>
      <button
        className="raffle-add-vehicle"
        type="button"
        data-action="extra-vehicle"
        disabled={vehicles.length >= 50}
        onClick={() =>
          setVehicles((items) => [
            ...items,
            {
              key: Math.max(...items.map((item) => item.key)) + 1,
              name: '',
              type: 'voiture',
              price: '',
            },
          ])
        }
      >
        <span aria-hidden="true">＋</span> Ajouter un véhicule{' '}
        <span className="raffle-add-limit">50 au maximum</span>
      </button>
      <div className="raffle-form-summary" aria-live="polite">
        <div>
          <span>SÉLECTION</span>
          <strong id="raffle-vehicle-count">{vehicles.length} véhicules</strong>
        </div>
        <div>
          <span>MONTANT RENSEIGNÉ</span>
          <strong id="raffle-known-total">{money(total)}</strong>
        </div>
        <p id="raffle-price-note">
          {invalid
            ? 'Un prix est à vérifier.'
            : pending
              ? `${pending} prix en attente · tu peux enregistrer la fiche.`
              : 'Tous les prix sont renseignés.'}
        </p>
      </div>
    </FormDialog>
  );
}

function AddVehicleForm({
  record,
  catalog,
  onClose,
  onSubmit,
}: {
  record: TombolaRecord;
  catalog: Catalog;
  onClose(): void;
  onSubmit(values: Record<string, string>): Promise<boolean>;
}) {
  const [type, setType] = useState<'voiture' | 'moto'>('voiture');
  const count = record.vehicles.length;
  return (
    <FormDialog title="Ajouter un véhicule" onClose={onClose} onSubmit={onSubmit}>
      <p className="form-note">
        Semaine du {frenchDay(record.week)} · {count} véhicule{count > 1 ? 's' : ''} déjà inscrit
        {count > 1 ? 's' : ''}.
      </p>
      <label className="field">
        Type de véhicule
        <select
          name="vehicleType"
          value={type}
          onChange={(event) => setType(event.target.value === 'moto' ? 'moto' : 'voiture')}
        >
          <option value="voiture">Voiture</option>
          <option value="moto">Moto</option>
        </select>
      </label>
      <VehiclePicker name="vehicleName" type={type} catalog={catalog} />
      <Field
        label="Prix d’achat ($) · facultatif"
        name="vehiclePrice"
        inputMode="numeric"
        maxLength={15}
        placeholder="En attente de prix"
      />
    </FormDialog>
  );
}

type TombolaForm =
  | { mode: 'raffle-record'; record: TombolaRecord | null }
  | { mode: 'add-vehicle'; record: TombolaRecord }
  | null;

/** Véhicule tombola (static/app.js, `tombolaPage`). */
export function TombolaPage({
  data,
  loadCatalog,
}: {
  data: TombolaPageData;
  loadCatalog: () => Promise<Catalog>;
}) {
  const run = useDomainAction();
  const update = useQueryUpdate();
  const [form, setForm] = useState<TombolaForm>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const records = data.records;
  const available = records.find((record) => record.vehicles.length < 50);
  const vehicles = records.flatMap((record) =>
    record.vehicles.map((vehicle) => ({ vehicle, record })),
  );
  const total = vehicles.reduce((sum, { vehicle }) => sum + (vehicle.price ?? 0), 0);
  const paid = vehicles.reduce(
    (sum, { vehicle }) => sum + (vehicle.paid ? (vehicle.price ?? 0) : 0),
    0,
  );
  const unknown = vehicles.some(({ vehicle }) => vehicle.price === null);

  const openForm = async (next: NonNullable<TombolaForm>) => {
    setBusy('form');
    try {
      if (!catalog) setCatalog(await loadCatalog());
      setForm(next);
    } finally {
      setBusy(null);
    }
  };

  const act = async (action: string, id: string, question?: string) => {
    if (question && !confirm(question)) return;
    setBusy(`${action}:${id}`);
    try {
      await run('tombola', action, id);
    } finally {
      setBusy(null);
    }
  };
  const label = (action: string, id: string, text: string) =>
    busy === `${action}:${id}` ? 'Envoi…' : text;

  return (
    <>
      <div className="toolbar tombola-toolbar">
        <label className="field">
          Semaine
          <select
            id="tombola-week"
            value={data.week}
            onChange={(event) => update({ week: event.target.value })}
          >
            {data.weeks.map((week) => (
              <option key={week} value={week}>
                Semaine du {frenchDay(week)}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button primary"
          type="button"
          data-action={available ? 'add-vehicle' : 'raffle-record'}
          disabled={(records.length > 0 && !available) || Boolean(busy)}
          onClick={() =>
            void openForm(
              available
                ? { mode: 'add-vehicle', record: available }
                : { mode: 'raffle-record', record: null },
            )
          }
        >
          {records.length ? '＋ Ajouter un véhicule' : '＋ Créer la semaine'}
        </button>
        <button
          className="button glass danger"
          type="button"
          data-action="delete-tombola-week"
          disabled={!records.length || Boolean(busy)}
          onClick={() =>
            void act(
              'delete-tombola-week',
              data.week,
              'Supprimer tous les véhicules de cette semaine et retirer leurs annonces Discord ?',
            )
          }
        >
          {label('delete-tombola-week', data.week, 'Supprimer la semaine')}
        </button>
      </div>
      <div className="raffle-grid">
        {records.length ? (
          <article className="raffle tombola-week-card">
            <header className="tombola-week-heading">
              <div>
                <span className="tombola-week-date">Semaine du {frenchDay(data.week)}</span>
                <h3>Véhicules de la tombola</h3>
                <p>
                  {vehicles.length} véhicule{vehicles.length > 1 ? 's' : ''} · {records.length}{' '}
                  fiche
                  {records.length > 1 ? 's' : ''} Discord
                </p>
              </div>
              <strong>{money(total)}</strong>
            </header>
            <div className="tombola-vehicle-list">
              {vehicles.map(({ vehicle, record }, position) => {
                const id = `${record.id}|${vehicle.position}`;
                return (
                  <section className="vehicle-summary" key={id}>
                    <div className="tombola-vehicle-identity">
                      <span className="tombola-vehicle-number">
                        {String(position + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <h4>{vehicle.name}</h4>
                        <span>{vehicle.type}</span>
                      </div>
                    </div>
                    <strong className="tombola-vehicle-price">
                      {vehicle.price === null ? 'Prix en attente' : money(vehicle.price)}
                    </strong>
                    <div className="record-actions">
                      <button
                        type="button"
                        data-action="vehicle-buy"
                        disabled={Boolean(busy)}
                        onClick={() => void act('vehicle-buy', id)}
                      >
                        {label('vehicle-buy', id, vehicle.bought ? 'Acheté ✓' : 'À acheter')}
                      </button>
                      <button
                        type="button"
                        data-action="vehicle-pay"
                        disabled={Boolean(busy)}
                        onClick={() => void act('vehicle-pay', id)}
                      >
                        {label('vehicle-pay', id, vehicle.paid ? 'Payé ✓' : 'Paiement en attente')}
                      </button>
                      <button
                        type="button"
                        className="danger"
                        data-action="delete-vehicle"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void act(
                            'delete-vehicle',
                            id,
                            'Supprimer ce véhicule de la tombola et mettre à jour les annonces Discord ?',
                          )
                        }
                      >
                        {label('delete-vehicle', id, 'Retirer')}
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
            <footer className="tombola-week-footer">
              <div>
                <span>
                  Déjà payé <strong>{money(paid)}</strong>
                </span>
                <span>
                  Reste à payer <strong>{money(total - paid)}</strong>
                </span>
                {unknown ? <span>Certains prix restent à renseigner.</span> : null}
              </div>
              <details>
                <summary>Actions sur les fiches Discord</summary>
                <div className="record-actions">
                  {records.map((record, index) => (
                    <div key={record.id}>
                      <span>Fiche {index + 1}</span>
                      <button
                        type="button"
                        data-action="pay-all"
                        disabled={Boolean(busy)}
                        onClick={() => void act('pay-all', record.id)}
                      >
                        {label('pay-all', record.id, 'Tout payer')}
                      </button>
                      <button
                        type="button"
                        data-action="reset-payments"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void act('reset-payments', record.id, 'Confirmer cette modification ?')
                        }
                      >
                        {label('reset-payments', record.id, 'Remettre en attente')}
                      </button>
                      <button
                        type="button"
                        data-action="raffle-record"
                        disabled={Boolean(busy)}
                        onClick={() => void openForm({ mode: 'raffle-record', record })}
                      >
                        Modifier
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            </footer>
          </article>
        ) : (
          <p className="empty">
            Aucun véhicule pour cette semaine. Crée la semaine avec au moins deux véhicules.
          </p>
        )}
      </div>
      {form?.mode === 'raffle-record' && catalog ? (
        <RaffleForm
          record={form.record}
          week={data.week}
          catalog={catalog}
          onClose={() => setForm(null)}
          onSubmit={(values) => run('tombola', 'raffle-record', form.record?.id ?? null, values)}
        />
      ) : null}
      {form?.mode === 'add-vehicle' && catalog ? (
        <AddVehicleForm
          record={form.record}
          catalog={catalog}
          onClose={() => setForm(null)}
          onSubmit={(values) => run('tombola', 'add-vehicle', form.record.id, values)}
        />
      ) : null}
    </>
  );
}
