import { FormEvent, useMemo, useState } from 'react';
import { Download, Mail, Pencil, Phone, Plus, Search, Trash2, Truck } from 'lucide-react';
import {
  StockInvoice,
  StockItem,
  StockSupplier,
  createStockSupplier,
  deleteStockSupplier,
  exportSuppliersToCsv,
  updateStockSupplier,
} from '../../services/stockClient';
import { CurrencyCode } from '../../types/expense';
import { formatCurrency } from '../../utils/format';
import { PickedContact } from '../../utils/contactsPicker';
import { BottomSheetModal } from '../BottomSheetModal';
import { ContactImportButton } from './ContactImportButton';

interface StockSuppliersPanelProps {
  suppliers: StockSupplier[];
  items: StockItem[];
  invoices: StockInvoice[];
  currency: CurrencyCode;
  onChanged: () => Promise<void>;
  onNotify?: (message: string) => void;
}

export function StockSuppliersPanel({
  suppliers,
  items,
  invoices,
  currency,
  onChanged,
  onNotify,
}: StockSuppliersPanelProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StockSupplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockSupplier | null>(null);

  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('');
  const [leadTime, setLeadTime] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const supplierStats = useMemo(() => {
    const map = new Map<string, { itemsCount: number; totalPurchased: number }>();
    for (const s of suppliers) {
      const sName = s.name.trim().toLowerCase();
      const itemsCount = items.filter((i) => i.supplier.trim().toLowerCase() === sName).length;
      const totalPurchased = invoices
        .filter(
          (inv) =>
            inv.invoiceType === 'purchase' &&
            inv.status !== 'annulee' &&
            (inv.supplierId === s.id || inv.partyName.trim().toLowerCase() === sName)
        )
        .reduce((sum, inv) => sum + inv.total, 0);
      map.set(s.id, { itemsCount, totalPurchased });
    }
    return map;
  }, [suppliers, items, invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contactName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setContactName('');
    setEmail('');
    setPhone('');
    setAddress('');
    setCity('');
    setCategory('');
    setLeadTime('');
    setPaymentTerms('');
    setNotes('');
    setStatus('active');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (supplier: StockSupplier) => {
    setEditing(supplier);
    setName(supplier.name);
    setContactName(supplier.contactName);
    setEmail(supplier.email);
    setPhone(supplier.phone);
    setAddress(supplier.address);
    setCity(supplier.city);
    setCategory(supplier.category);
    setLeadTime(supplier.leadTime);
    setPaymentTerms(supplier.paymentTerms);
    setNotes(supplier.notes);
    setStatus(supplier.status);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Le nom du fournisseur est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: name.trim(),
        contactName: contactName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        category: category.trim(),
        leadTime: leadTime.trim(),
        paymentTerms: paymentTerms.trim(),
        notes: notes.trim(),
        status,
      };
      if (editing) {
        await updateStockSupplier(editing.id, payload);
        onNotify?.('Fournisseur mis à jour.');
      } else {
        await createStockSupplier(payload);
        onNotify?.('Fournisseur ajouté.');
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
    await deleteStockSupplier(deleteTarget.id);
    setDeleteTarget(null);
    onNotify?.('Fournisseur supprimé.');
    await onChanged();
  };

  const handleBulkImportSuppliers = async (picked: PickedContact[]) => {
    const existingKeys = new Set(
      suppliers.map((s) => `${s.name.trim().toLowerCase()}|${s.phone.trim()}`)
    );
    let added = 0;
    for (const contact of picked) {
      const cleanName = (contact.companyName || contact.name || contact.phone || contact.email).trim();
      if (!cleanName) continue;
      const key = `${cleanName.toLowerCase()}|${contact.phone.trim()}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      await createStockSupplier({
        name: cleanName,
        contactName: contact.companyName && contact.name !== contact.companyName ? contact.name.trim() : '',
        email: contact.email.trim().toLowerCase(),
        phone: contact.phone.trim(),
        address: contact.address.trim(),
        city: contact.city.trim(),
        category: '',
        leadTime: '',
        paymentTerms: '',
        notes: contact.notes.trim(),
        status: 'active',
      });
      added += 1;
    }
    if (added > 0) {
      await onChanged();
      onNotify?.(`${added} fournisseur${added > 1 ? 's' : ''} importé${added > 1 ? 's' : ''} depuis le répertoire.`);
    } else {
      onNotify?.('Ces contacts existent déjà dans vos fournisseurs.');
    }
  };

  const handleApplyContactToForm = (contact: PickedContact) => {
    if (contact.companyName) {
      setName(contact.companyName);
      if (contact.name && contact.name !== contact.companyName) setContactName(contact.name);
    } else if (contact.name) {
      setName(contact.name);
    }
    if (contact.email) setEmail(contact.email);
    if (contact.phone) setPhone(contact.phone);
    if (contact.address) setAddress(contact.address);
    if (contact.city) setCity(contact.city);
    if (contact.notes) setNotes(contact.notes);
    setError('');
    onNotify?.('Coordonnées ajoutées depuis vos contacts.');
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E96]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un fournisseur…"
            className="h-9 w-full rounded-md border border-black/[0.06] bg-white pl-8 pr-3 text-[12px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#B45309] dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] dark:focus:ring-[#F59E0B]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <ContactImportButton
            label="Contacts"
            multiple
            onPicked={(contacts) => void handleBulkImportSuppliers(contacts)}
            onError={(msg) => onNotify?.(msg)}
          />
          <button
            type="button"
            disabled={suppliers.length === 0}
            onClick={() => {
              exportSuppliersToCsv(suppliers);
              onNotify?.('Export fournisseurs généré.');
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
            aria-label="Nouveau fournisseur"
            title="Nouveau fournisseur"
            className="nb-btn-accent inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-md text-[11.5px] font-semibold sm:w-auto sm:px-3"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">Nouveau fournisseur</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#1E1E26] dark:text-[#A1A1AA]">
              <Truck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {suppliers.length === 0
                ? 'Pas encore de fournisseur'
                : 'Aucun fournisseur ne correspond'}
            </h3>
            <p className="mt-1 max-w-sm text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {suppliers.length === 0
                ? 'Notez vos fournisseurs, leurs coordonnées et leurs délais de livraison.'
                : 'Essayez une autre recherche.'}
            </p>
            {suppliers.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="nb-btn-accent mt-4 inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter un fournisseur</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile compact tactile cards */}
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] sm:hidden">
              {filtered.map((s) => {
                const st = supplierStats.get(s.id) || { itemsCount: 0, totalPurchased: 0 };
                return (
                  <div key={s.id} className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                          {s.name}
                        </div>
                        <div className="truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {[s.category, s.city].filter(Boolean).join(' · ') || '-'}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-[13.5px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {formatCurrency(st.totalPurchased, currency)}
                        </div>
                        <div className="text-[10.5px] text-[#8E8E96]">
                          {st.itemsCount} art. ·{' '}
                          <span
                            className={
                              s.status === 'active'
                                ? 'font-semibold text-[#047857] dark:text-[#34D399]'
                                : 'text-[#8E8E96]'
                            }
                          >
                            {s.status === 'active' ? 'Actif' : 'Inactif'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {(s.contactName || s.phone || s.email || s.leadTime) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {s.contactName && <span>{s.contactName}</span>}
                        {s.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {s.phone}
                          </span>
                        )}
                        {s.leadTime && <span>Délai : {s.leadTime}</span>}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEdit(s)}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded bg-[#F2F2F5] px-2.5 text-[11.5px] font-medium text-[#111113] dark:bg-[#22222A] dark:text-[#F4F4F5]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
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
              <table className="w-full min-w-[760px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#FAFAFC] text-[11px] font-semibold text-[#6E6E77] dark:border-white/[0.06] dark:bg-[#19191E] dark:text-[#A1A1AA]">
                    <th className="px-3 py-2">Fournisseur</th>
                    <th className="px-3 py-2">Contact</th>
                    <th className="px-3 py-2">Délai / Conditions</th>
                    <th className="px-3 py-2 text-right">Articles liés</th>
                    <th className="px-3 py-2 text-right">Achats facturés</th>
                    <th className="px-3 py-2">Statut</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filtered.map((s) => {
                    const st = supplierStats.get(s.id) || { itemsCount: 0, totalPurchased: 0 };
                    return (
                      <tr
                        key={s.id}
                        className="transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#1A1A20]"
                      >
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#111113] dark:text-[#F4F4F5]">
                            {s.name}
                          </div>
                          <div className="mt-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            {[s.category, s.city].filter(Boolean).join(' · ') || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-[11.5px] text-[#111113] dark:text-[#F4F4F5]">
                            {s.contactName || '-'}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            {s.phone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" />
                                {s.phone}
                              </span>
                            )}
                            {s.email && (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="h-3 w-3" />
                                {s.email}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-[#52525B] dark:text-[#D4D4D8]">
                          <div>{s.leadTime || '-'}</div>
                          {s.paymentTerms && (
                            <div className="text-[10.5px] text-[#8E8E96]">{s.paymentTerms}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          {st.itemsCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {formatCurrency(st.totalPurchased, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-[11px] font-semibold ${
                              s.status === 'active'
                                ? 'text-[#047857] dark:text-[#34D399]'
                                : 'text-[#8E8E96]'
                            }`}
                          >
                            {s.status === 'active' ? 'Actif' : 'Inactif'}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              title="Modifier"
                              className="flex h-7 w-7 items-center justify-center rounded text-[#52525B] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#22222A]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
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

      {/* Supplier Create / Edit Modal */}
      <BottomSheetModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}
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
                Nom du fournisseur *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Distribution Express"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Interlocuteur principal
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Nom du contact"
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
                placeholder="commandes@fournisseur.com"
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
                placeholder="+225 01 02 03 04 05"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Adresse
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Zone industrielle, rue…"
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Catégorie
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Ex. Emballages"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Délai livraison
              </label>
              <input
                type="text"
                value={leadTime}
                onChange={(e) => setLeadTime(e.target.value)}
                placeholder="Ex. 48 h"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Statut
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value === 'inactive' ? 'inactive' : 'active')}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
              >
                <option value="active">Actif</option>
                <option value="inactive">Inactif</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Conditions de paiement
            </label>
            <input
              type="text"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              placeholder="Ex. Comptant, 30 jours fin de mois"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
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
              placeholder="Remises négociées, références habituelles…"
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
              className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24]"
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

      <BottomSheetModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Supprimer ce fournisseur ?"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Le fournisseur{' '}
              <strong className="text-[#111113] dark:text-[#F4F4F5]">{deleteTarget.name}</strong>{' '}
              sera supprimé de votre répertoire. Les articles et factures existants sont conservés.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-md px-3.5 text-[12px] font-medium text-[#6E6E77] hover:bg-[#F2F2F5] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E24]"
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
