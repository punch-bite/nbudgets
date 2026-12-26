import { FormEvent, useMemo, useState } from 'react';
import { Download, FileText, Mail, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import {
  INVOICE_TYPE_LABELS,
  StockClient,
  StockInvoice,
  createStockClient,
  deleteStockClient,
  exportClientsToCsv,
  updateStockClient,
} from '../../services/stockClient';
import { CurrencyCode } from '../../types/expense';
import { formatCurrency } from '../../utils/format';
import { PickedContact } from '../../utils/contactsPicker';
import { BottomSheetModal } from '../BottomSheetModal';
import { ContactImportButton } from './ContactImportButton';

interface StockClientsPanelProps {
  clients: StockClient[];
  invoices: StockInvoice[];
  currency: CurrencyCode;
  onChanged: () => Promise<void>;
  onNotify?: (message: string) => void;
}

export function StockClientsPanel({
  clients,
  invoices,
  currency,
  onChanged,
  onNotify,
}: StockClientsPanelProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StockClient | null>(null);
  const [historyTarget, setHistoryTarget] = useState<StockClient | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockClient | null>(null);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [taxId, setTaxId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const clientStats = useMemo(() => {
    const map = new Map<string, { docs: StockInvoice[]; totalBilled: number; count: number }>();
    for (const c of clients) {
      const cName = c.name.trim().toLowerCase();
      const docs = invoices.filter(
        (inv) =>
          inv.invoiceType !== 'purchase' &&
          (inv.clientId === c.id || (cName && inv.partyName.trim().toLowerCase() === cName))
      );
      const totalBilled = docs.reduce((sum, inv) => {
        if (inv.status === 'annulee' || inv.invoiceType === 'quote') return sum;
        return sum + (inv.invoiceType === 'credit_note' ? -inv.total : inv.total);
      }, 0);
      map.set(c.id, { docs, totalBilled: Math.round(totalBilled * 100) / 100, count: docs.length });
    }
    return map;
  }, [clients, invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
    );
  }, [clients, search]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCompanyName('');
    setEmail('');
    setPhone('');
    setAddress('');
    setCity('');
    setTaxId('');
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (client: StockClient) => {
    setEditing(client);
    setName(client.name);
    setCompanyName(client.companyName);
    setEmail(client.email);
    setPhone(client.phone);
    setAddress(client.address);
    setCity(client.city);
    setTaxId(client.taxId);
    setNotes(client.notes);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Le nom du client est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        companyName: companyName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        taxId: taxId.trim(),
        notes: notes.trim(),
      };
      if (editing) {
        await updateStockClient(editing.id, payload);
        onNotify?.('Client mis à jour.');
      } else {
        await createStockClient(payload);
        onNotify?.('Client ajouté.');
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteStockClient(deleteTarget.id);
    setDeleteTarget(null);
    onNotify?.('Client supprimé.');
    await onChanged();
  };

  const handleBulkImportContacts = async (picked: PickedContact[]) => {
    const existingKeys = new Set(
      clients.map((c) => `${c.name.trim().toLowerCase()}|${c.phone.trim()}`)
    );
    let added = 0;
    for (const contact of picked) {
      const cleanName = (contact.name || contact.companyName || contact.phone || contact.email).trim();
      if (!cleanName) continue;
      const key = `${cleanName.toLowerCase()}|${contact.phone.trim()}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      await createStockClient({
        name: cleanName,
        companyName: contact.companyName.trim(),
        email: contact.email.trim().toLowerCase(),
        phone: contact.phone.trim(),
        address: contact.address.trim(),
        city: contact.city.trim(),
        taxId: '',
        notes: contact.notes.trim(),
      });
      added += 1;
    }
    if (added > 0) {
      await onChanged();
      onNotify?.(`${added} client${added > 1 ? 's' : ''} importé${added > 1 ? 's' : ''} depuis le répertoire.`);
    } else {
      onNotify?.('Ces contacts existent déjà dans votre répertoire clients.');
    }
  };

  const handleApplyContactToForm = (contact: PickedContact) => {
    if (contact.name) setName(contact.name);
    if (contact.companyName) setCompanyName(contact.companyName);
    if (contact.email) setEmail(contact.email);
    if (contact.phone) setPhone(contact.phone);
    if (contact.address) setAddress(contact.address);
    if (contact.city) setCity(contact.city);
    if (contact.notes) setNotes(contact.notes);
    setError('');
    onNotify?.('Coordonnées ajoutées depuis vos contacts.');
  };

  const historyDocs = historyTarget ? clientStats.get(historyTarget.id)?.docs || [] : [];

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E96]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un client…"
            className="h-9 w-full rounded-md border border-black/[0.06] bg-white pl-8 pr-3 text-[12px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#B45309] dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] dark:focus:ring-[#F59E0B]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <ContactImportButton
            label="Contacts"
            multiple
            onPicked={(contacts) => void handleBulkImportContacts(contacts)}
            onError={(msg) => onNotify?.(msg)}
          />
          <button
            type="button"
            disabled={clients.length === 0}
            onClick={() => {
              exportClientsToCsv(clients);
              onNotify?.('Export clients généré.');
            }}
            aria-label="Exporter en tableur"
            title="Tableur"
            className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-md border border-black/[0.06] bg-white text-[11.5px] font-medium text-[#111113] hover:bg-[#FAFAFC] disabled:opacity-45 dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] sm:w-auto sm:px-2.5"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tableur</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            aria-label="Nouveau client"
            title="Nouveau client"
            className="nb-btn-accent inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-md text-[11.5px] font-semibold sm:w-auto sm:px-3"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Nouveau client</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#1E1E26] dark:text-[#A1A1AA]">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {clients.length === 0 ? 'Pas encore de client' : 'Aucun client ne correspond'}
            </h3>
            <p className="mt-1 max-w-sm text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {clients.length === 0
                ? 'Enregistrez vos clients pour préparer vos devis et factures plus vite.'
                : 'Essayez une autre recherche.'}
            </p>
            {clients.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="nb-btn-accent mt-4 inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter un client</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile compact tactile cards */}
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
              {filtered.map((c) => {
                const st = clientStats.get(c.id) || { docs: [], totalBilled: 0, count: 0 };
                return (
                  <div key={c.id} className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {c.name}
                        </div>
                        {(c.companyName || c.city) && (
                          <div className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            {[c.companyName, c.city].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-[13px] font-bold tabular-nums text-[#047857] dark:text-[#34D399]">
                          {formatCurrency(st.totalBilled, currency)}
                        </div>
                        <div className="text-[10.5px] text-[#8E8E96]">
                          {st.count} doc{st.count > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>

                    {(c.phone || c.email) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {c.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {c.phone}
                          </span>
                        )}
                        {c.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {c.email}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setHistoryTarget(c)}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded bg-[#F2F2F5] px-2.5 text-[11px] font-medium text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Historique
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        aria-label="Modifier"
                        className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#52525B] dark:bg-[#22222A] dark:text-[#A1A1AA]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        aria-label="Supprimer"
                        className="flex h-8 w-8 items-center justify-center rounded bg-[#FFF1F2] text-[#DC2626] dark:bg-[#4C0519]/40 dark:text-[#FB7185]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[740px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#FAFAFC] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.06] dark:bg-[#19191E] dark:text-[#A1A1AA]">
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2">Coordonnées</th>
                    <th className="px-3 py-2">Ville</th>
                    <th className="px-3 py-2 text-right">Documents</th>
                    <th className="px-3 py-2 text-right">CA facturé net</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filtered.map((c) => {
                    const st = clientStats.get(c.id) || { docs: [], totalBilled: 0, count: 0 };
                    return (
                      <tr
                        key={c.id}
                        className="transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1A1A20]"
                      >
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#111113] dark:text-[#F4F4F5]">
                            {c.name}
                          </div>
                          {c.companyName && (
                            <div className="mt-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              {c.companyName}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#52525B] dark:text-[#D4D4D8]">
                            {c.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" />
                                {c.phone}
                              </span>
                            )}
                            {c.email && (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="h-3 w-3" />
                                {c.email}
                              </span>
                            )}
                            {!c.phone && !c.email && '-'}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                          {c.city || '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          {st.count}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#047857] dark:text-[#34D399]">
                          {formatCurrency(st.totalBilled, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(c)}
                              title="Historique client"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#111113] hover:bg-[#F2F2F5] dark:text-[#F4F4F5] dark:hover:bg-[#22222A]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Modifier"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              title="Supprimer"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#DC2626] hover:bg-[#FFF1F2] dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Client Modal */}
      <BottomSheetModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le client' : 'Nouveau client'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5" noValidate>
          <div className="flex items-center justify-between gap-2 rounded-md bg-[#FAFAFC] px-3 py-2 dark:bg-[#1B1B22]">
            <span className="text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              Préremplir depuis votre téléphone ou un fichier .vcf
            </span>
            <ContactImportButton
              compact
              label="Répertoire"
              onPicked={(contacts) => {
                if (contacts[0]) handleApplyContactToForm(contacts[0]);
              }}
              onError={(msg) => setError(msg)}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Nom complet *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Marie Kouamé"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Société / Enseigne
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Ex. Société Nova"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@exemple.com"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Téléphone
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+225 07 00 00 00 00"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Adresse
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rue, quartier…"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Ville
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex. Abidjan"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              N° Fiscal / NCC / SIRET
            </label>
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="Optionnel"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[12px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Notes internes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Préférences de livraison, conditions particulières…"
              className="w-full rounded-md bg-[#F2F2F5] px-3 py-2 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>

          {error && (
            <p className="rounded-md bg-[#FFF1F2] px-3 py-2 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving ? 'Enregistrement…' : editing ? 'Mettre à jour' : 'Ajouter'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Client History Modal */}
      <BottomSheetModal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `Historique · ${historyTarget.name}` : 'Historique'}
      >
        {historyTarget && (
          <div className="space-y-3">
            {historyDocs.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Aucun devis, bon de livraison ou facture enregistré pour ce client.
              </p>
            ) : (
              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {historyDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-black/[0.06] bg-[#FAFAFC] px-3 py-2.5 dark:border-white/[0.07] dark:bg-[#1E1E24]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {doc.invoiceNumber}
                        </span>
                        <span className="text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {INVOICE_TYPE_LABELS[doc.invoiceType]}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#8E8E96]">
                        {doc.issueDate} · {doc.status}
                      </div>
                    </div>
                    <div
                      className={`shrink-0 font-mono text-[12.5px] font-bold tabular-nums ${
                        doc.invoiceType === 'credit_note'
                          ? 'text-[#DC2626] dark:text-[#FB7185]'
                          : 'text-[#111113] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {doc.invoiceType === 'credit_note' ? '−' : ''}
                      {formatCurrency(doc.total, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </BottomSheetModal>

      <BottomSheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Supprimer ce client ?"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Le client{' '}
              <strong className="text-[#111113] dark:text-[#F4F4F5]">{deleteTarget.name}</strong>{' '}
              sera supprimé de votre répertoire. Ses documents existants sont conservés.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="h-10 rounded-md bg-[#E11D48] px-4 text-[12px] font-semibold text-white hover:bg-[#BE123C]"
              >
                Supprimer
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
}
