import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  LayoutTemplate,
  Pencil,
  Printer,
  X,
  XCircle,
} from 'lucide-react';
import {
  StockCompanyProfile,
  StockInvoice,
  StockInvoiceStatus,
} from '../../services/stockClient';
import { CurrencyCode } from '../../types/expense';
import { formatCurrency } from '../../utils/format';
import { BottomSheetModal } from '../BottomSheetModal';
import {
  INVOICE_ACCENT_OPTIONS,
  INVOICE_DOC_HEADER_LABELS,
  INVOICE_STATUS_LABELS,
  INVOICE_TEMPLATES,
  InvoicePrintPreferences,
  InvoiceTemplateId,
  buildStandaloneInvoiceHtml,
  computeInvoiceAmounts,
  formatInvoiceDateFr,
  loadInvoicePrintPreferences,
  saveInvoicePrintPreferences,
} from './invoiceTemplates';

interface StockInvoicePrintModalProps {
  invoice: StockInvoice | null;
  company: StockCompanyProfile | null;
  currency: CurrencyCode;
  sourceInvoiceNumber?: string;
  onClose: () => void;
  onEdit?: (invoice: StockInvoice) => void;
  onDuplicate?: (invoice: StockInvoice) => void;
  onStatusChange?: (id: string, status: StockInvoiceStatus) => Promise<void>;
}

export function StockInvoicePrintModal({
  invoice,
  company,
  currency,
  sourceInvoiceNumber,
  onClose,
  onEdit,
  onDuplicate,
  onStatusChange,
}: StockInvoicePrintModalProps) {
  const [prefs, setPrefs] = useState<InvoicePrintPreferences>(() =>
    loadInvoicePrintPreferences()
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  const updatePrefs = (patch: Partial<InvoicePrintPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveInvoicePrintPreferences(next);
      return next;
    });
  };

  useEffect(() => {
    if (!invoice || typeof document === 'undefined') return;
    document.body.classList.add('nb-printing-invoice');
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.classList.remove('nb-printing-invoice');
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [invoice, onClose]);

  if (!invoice || typeof document === 'undefined') return null;

  const { discountAmount, netHt, taxAmount } = computeInvoiceAmounts(invoice);
  const accent =
    prefs.templateId === 'emerald_corp'
      ? '#047857'
      : prefs.templateId === 'ocean_teal'
        ? '#0E7490'
        : prefs.templateId === 'vibrant_purple'
          ? '#6D28D9'
          : prefs.templateId === 'executif'
            ? '#B45309'
            : prefs.accentHex || '#111113';

  const isModern = prefs.templateId === 'moderne' || prefs.templateId === 'executif';
  const isMinimal = prefs.templateId === 'minimal';
  const isBordereau = prefs.templateId === 'bordereau';
  const isColoredHeader =
    prefs.templateId === 'emerald_corp' ||
    prefs.templateId === 'ocean_teal' ||
    prefs.templateId === 'vibrant_purple';

  const initials = (company?.companyName || 'NB')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const todayKey = new Date().toISOString().slice(0, 10);
  const isOverdue = Boolean(
    invoice.dueDate && invoice.dueDate < todayKey && invoice.status === 'envoyee'
  );

  const handleDownloadHtml = () => {
    const html = buildStandaloneInvoiceHtml(
      invoice,
      company,
      currency,
      prefs,
      sourceInvoiceNumber
    );
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoice.invoiceNumber || 'facture'}-${prefs.templateId}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const statusToneClass = isModern
    ? 'border-white/30 bg-white/10 text-white'
    : invoice.status === 'payee'
      ? 'border-[#047857]/30 bg-[#E7F4ED] text-[#047857]'
      : invoice.status === 'annulee'
        ? 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#B91C1C]'
        : isOverdue
          ? 'border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]'
          : invoice.status === 'envoyee'
            ? 'border-black/20 bg-[#F4F4F6] text-[#111113]'
            : 'border-black/15 bg-[#FAFAFC] text-[#52525B]';

  const showSignatureSection =
    prefs.showSignatureBox ||
    invoice.invoiceType === 'quote' ||
    invoice.invoiceType === 'delivery';

  return createPortal(
    <div className="nb-print-portal fixed inset-0 z-50 flex flex-col bg-black/65 backdrop-blur-sm">
      {/* Top Toolbar (hidden on print) */}
      <div className="no-print border-b border-white/10 bg-[#111113] text-white">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[13.5px] font-semibold">
                {INVOICE_DOC_HEADER_LABELS[invoice.invoiceType]} · {invoice.invoiceNumber}
              </span>
              {isOverdue && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                  <AlertCircle className="h-3 w-3" />
                  En retard
                </span>
              )}
            </div>
            <div className="truncate text-[11px] text-[#A1A1AA]">
              {invoice.partyName} · {formatCurrency(invoice.total, currency)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onStatusChange && (
              <select
                value={invoice.status}
                aria-label="Changer le statut"
                onChange={(e) =>
                  void onStatusChange(invoice.id, e.target.value as StockInvoiceStatus)
                }
                className="h-9 rounded-md border border-white/15 bg-white/10 px-2.5 text-[11.5px] font-semibold text-white focus:outline-none"
              >
                <option value="brouillon" className="text-[#111113]">
                  Brouillon
                </option>
                <option value="envoyee" className="text-[#111113]">
                  En attente
                </option>
                <option value="payee" className="text-[#111113]">
                  Payée
                </option>
                <option value="annulee" className="text-[#111113]">
                  Annulée
                </option>
              </select>
            )}

            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(invoice);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 text-[12px] font-medium text-white hover:bg-white/20"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Modifier</span>
              </button>
            )}

            {onDuplicate && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDuplicate(invoice);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 text-[12px] font-medium text-white hover:bg-white/20"
              >
                <Copy className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dupliquer</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 text-[12px] font-medium text-white hover:bg-white/20"
              title="Choisir un modèle de facture"
            >
              <LayoutTemplate className="h-4 w-4" />
              <span className="hidden sm:inline">Modèles</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 text-[12px] font-medium text-white hover:bg-white/20"
              title="Télécharger la facture au format HTML autonome"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">HTML</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-white px-3.5 text-[12px] font-semibold text-[#111113] hover:bg-[#F2F2F5]"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Imprimer / </span>
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Reusable Print Templates Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.08] bg-[#18181D] px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-[11.5px] font-medium text-white/80">
            <LayoutTemplate className="h-3.5 w-3.5 text-white/60" />
            <span>Modèle actif : <strong className="text-white capitalize">{INVOICE_TEMPLATES.find(t => t.id === prefs.templateId)?.label || prefs.templateId}</strong></span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Accent Color Picker */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Couleur du modèle">
              <span className="hidden text-[11px] text-[#A1A1AA] md:inline">Couleur :</span>
              {INVOICE_ACCENT_OPTIONS.map((opt) => {
                const active = prefs.accentHex.toLowerCase() === opt.hex.toLowerCase();
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePrefs({ accentHex: opt.hex })}
                    title={opt.label}
                    aria-label={opt.label}
                    aria-pressed={active}
                    className={`h-5 w-5 rounded-full border transition-transform ${
                      active
                        ? 'scale-110 border-white ring-2 ring-white/35'
                        : 'border-white/25 opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: opt.hex }}
                  />
                );
              })}
            </div>

            <div className="h-4 w-px bg-white/10" aria-hidden="true" />

            {/* Print Options */}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#D4D4D8]">
              <input
                type="checkbox"
                checked={prefs.showSkuColumn}
                onChange={(e) => updatePrefs({ showSkuColumn: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-white"
              />
              <span>Réf. SKU</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#D4D4D8]">
              <input
                type="checkbox"
                checked={prefs.showSignatureBox}
                onChange={(e) => updatePrefs({ showSignatureBox: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-white"
              />
              <span className="inline-flex items-center gap-1">
                <FileSpreadsheet className="h-3 w-3 opacity-60 sm:hidden" />
                Signature / Cachet
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Scrollable A4 Sheet Container */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-8 print:overflow-visible print:p-0">
        <article className="print-only-full mx-auto w-full max-w-[210mm] rounded-lg bg-white p-5 text-[#111113] shadow-2xl sm:p-11 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
          {/* Header according to selected template */}
          <div
            className={`print-header-row flex flex-col justify-between gap-6 sm:flex-row sm:items-start ${
              isColoredHeader
                ? 'rounded-md p-5 text-white sm:p-6'
                : isModern
                  ? 'rounded-md bg-[#141418] p-5 text-white sm:p-6'
                  : isMinimal
                    ? 'border-b border-[#E4E4E7] pb-5'
                    : 'pb-6'
            }`}
            style={{
              ...(isColoredHeader ? { backgroundColor: accent, borderBottom: '4px solid rgba(0,0,0,0.15)' } : {}),
              ...(isModern ? { borderBottom: `4px solid ${accent}` } : {}),
              ...(!isMinimal && !isColoredHeader ? { borderBottom: `2px solid ${accent}` } : {}),
            }}
          >
            <div className="flex items-start gap-3.5">
              {company?.logoDataUrl ? (
                <img
                  src={company.logoDataUrl}
                  alt="Logo"
                  className="h-14 w-14 shrink-0 rounded-md border border-black/10 bg-white object-contain p-1"
                />
              ) : (
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md text-[16px] font-bold text-white"
                  style={{ backgroundColor: accent }}
                >
                  {initials || 'NB'}
                </div>
              )}
              <div className="min-w-0">
                <h1
                  className={`text-[18px] font-bold tracking-tight ${
                    isModern ? 'text-white' : 'text-[#111113]'
                  }`}
                >
                  {company?.companyName || 'N Budget · Stock'}
                </h1>
                {company?.legalForm && (
                  <p
                    className={`text-[11px] font-medium ${
                      isModern ? 'text-[#D4D4D8]' : 'text-[#52525B]'
                    }`}
                  >
                    {company.legalForm}
                  </p>
                )}
                {(company?.address || company?.city || company?.country) && (
                  <p
                    className={`mt-1 text-[11px] ${
                      isModern ? 'text-[#D4D4D8]' : 'text-[#52525B]'
                    }`}
                  >
                    {[company.address, [company.city, company.country].filter(Boolean).join(', ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {(company?.phone || company?.email || company?.website) && (
                  <p
                    className={`mt-0.5 text-[11px] ${
                      isModern ? 'text-[#D4D4D8]' : 'text-[#52525B]'
                    }`}
                  >
                    {[company.phone, company.email, company.website].filter(Boolean).join(' · ')}
                  </p>
                )}
                {(company?.registrationNumber || company?.taxId) && (
                  <p
                    className={`mt-1 font-mono text-[10px] ${
                      isModern ? 'text-[#A1A1AA]' : 'text-[#6E6E77]'
                    }`}
                  >
                    {[
                      company.registrationNumber ? `RCCM / SIRET : ${company.registrationNumber}` : '',
                      company.taxId ? `NIF / TVA : ${company.taxId}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <div className="print-text-right sm:text-right">
              <div
                className="text-[11px] font-bold uppercase tracking-[0.08em]"
                style={{ color: isModern ? '#D4D4D8' : accent }}
              >
                {INVOICE_DOC_HEADER_LABELS[invoice.invoiceType]}
              </div>
              <div
                className={`mt-0.5 font-mono text-[21px] font-bold tracking-tight ${
                  isModern ? 'text-white' : 'text-[#111113]'
                }`}
              >
                {invoice.invoiceNumber}
              </div>
              {sourceInvoiceNumber && (
                <div
                  className={`mt-0.5 font-mono text-[11px] ${
                    isModern ? 'text-[#D4D4D8]' : 'text-[#6E6E77]'
                  }`}
                >
                  Réf. origine :{' '}
                  <strong className={isModern ? 'text-white' : 'text-[#111113]'}>
                    {sourceInvoiceNumber}
                  </strong>
                </div>
              )}
              <div
                className={`mt-1.5 text-[11.5px] ${
                  isModern ? 'text-[#D4D4D8]' : 'text-[#52525B]'
                }`}
              >
                Émis le :{' '}
                <strong className={isModern ? 'text-white' : 'text-[#111113]'}>
                  {formatInvoiceDateFr(invoice.issueDate)}
                </strong>
              </div>
              {invoice.dueDate && (
                <div
                  className={`text-[11.5px] ${
                    isModern ? 'text-[#D4D4D8]' : 'text-[#52525B]'
                  }`}
                >
                  {invoice.invoiceType === 'quote' ? 'Valable jusqu’au :' : 'Échéance :'}{' '}
                  <strong
                    className={
                      isOverdue
                        ? isModern
                          ? 'text-[#FCD34D]'
                          : 'text-[#B91C1C]'
                        : isModern
                          ? 'text-white'
                          : 'text-[#111113]'
                    }
                  >
                    {formatInvoiceDateFr(invoice.dueDate)}
                  </strong>
                </div>
              )}
              <div
                className={`mt-2.5 inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.04em] ${statusToneClass}`}
              >
                {invoice.status === 'payee' && <CheckCircle2 className="h-3 w-3" />}
                {invoice.status === 'annulee' && <XCircle className="h-3 w-3" />}
                {isOverdue && <AlertCircle className="h-3 w-3" />}
                {invoice.status === 'envoyee' && !isOverdue && <Clock className="h-3 w-3" />}
                <span>{isOverdue ? 'En retard' : INVOICE_STATUS_LABELS[invoice.status]}</span>
              </div>
            </div>
          </div>

          {/* Counterparty & Document Metadata */}
          <div
            className={`print-grid-2 mt-5 grid grid-cols-1 gap-4 rounded-md border p-4 sm:grid-cols-2 ${
              isMinimal
                ? 'border-[#E4E4E7] bg-white'
                : 'border-black/[0.08] bg-[#FAFAFC]'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.07em] text-[#71717A]">
                {invoice.invoiceType === 'purchase'
                  ? 'Fournisseur'
                  : invoice.invoiceType === 'delivery'
                    ? 'Livré à'
                    : invoice.invoiceType === 'credit_note'
                      ? 'Bénéficiaire de l’avoir'
                      : 'Facturé à'}
              </div>
              <div className="mt-1 text-[14.5px] font-bold text-[#111113]">
                {invoice.partyName}
              </div>
              {invoice.partyAddress && (
                <div className="mt-0.5 text-[11.5px] text-[#52525B]">{invoice.partyAddress}</div>
              )}
              {(invoice.partyPhone || invoice.partyEmail) && (
                <div className="mt-0.5 text-[11.5px] text-[#52525B]">
                  {[invoice.partyPhone, invoice.partyEmail].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>

            <div className="print-text-right sm:text-right">
              <div className="text-[10px] font-bold uppercase tracking-[0.07em] text-[#71717A]">
                Détails du document
              </div>
              <div className="mt-1 text-[11.5px] text-[#52525B]">
                {invoice.items.length} article{invoice.items.length > 1 ? 's' : ''} facturé
                {invoice.items.length > 1 ? 's' : ''}
              </div>
              <div className="mt-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-[#111113]">
                Devise : {currency}
              </div>
              {invoice.stockApplied && (
                <div className="mt-0.5 text-[11px] font-medium text-[#047857]">
                  Mouvements de stock validés
                </div>
              )}
              {invoice.financeSynced && (
                <div className="mt-0.5 text-[11px] font-medium text-[#2563EB]">
                  Comptabilisé dans vos finances
                </div>
              )}
            </div>
          </div>

          {/* Lines Table */}
          <div className="print-table-frame mt-6 overflow-x-auto">
            <table
              className={`w-full min-w-[520px] border-collapse text-left text-[12px] ${
                isBordereau ? 'border border-[#D4D4D8]' : ''
              }`}
            >
              <thead>
                <tr
                  className={`text-[10px] font-bold uppercase tracking-[0.05em] text-[#52525B] ${
                    isBordereau ? 'bg-[#F4F4F6]' : ''
                  }`}
                  style={{
                    borderBottom: isMinimal
                      ? '1px solid #D4D4D8'
                      : `2px solid ${accent}`,
                  }}
                >
                  <th
                    className={`w-8 py-2.5 ${
                      isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pr-2'
                    }`}
                  >
                    #
                  </th>
                  <th
                    className={`py-2.5 ${
                      isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pr-3'
                    }`}
                  >
                    Désignation
                  </th>
                  <th
                    className={`py-2.5 text-right ${
                      isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'px-2'
                    }`}
                  >
                    Qté
                  </th>
                  <th
                    className={`py-2.5 text-right ${
                      isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'px-2'
                    }`}
                  >
                    Prix unit. HT
                  </th>
                  <th
                    className={`py-2.5 text-right ${
                      isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pl-3'
                    }`}
                  >
                    Total HT
                  </th>
                </tr>
              </thead>
              <tbody className={isBordereau ? '' : 'divide-y divide-black/[0.08]'}>
                {invoice.items.map((line, idx) => (
                  <tr
                    key={`${line.itemId || line.name}-${idx}`}
                    className={
                      !isMinimal && idx % 2 === 1 ? 'bg-[#FAFAFC]/70' : ''
                    }
                  >
                    <td
                      className={`py-2.5 align-top font-mono text-[11px] text-[#8E8E96] tabular-nums ${
                        isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pr-2'
                      }`}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className={`py-2.5 align-top ${
                        isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pr-3'
                      }`}
                    >
                      <div className="font-semibold text-[#111113]">{line.name}</div>
                      {prefs.showSkuColumn && line.sku && (
                        <div className="mt-0.5 font-mono text-[10.5px] text-[#71717A]">
                          Réf. {line.sku}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 text-right align-top font-mono tabular-nums text-[#111113] ${
                        isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'px-2'
                      }`}
                    >
                      {line.quantity} {line.unit || 'u'}
                    </td>
                    <td
                      className={`py-2.5 text-right align-top font-mono tabular-nums text-[#52525B] ${
                        isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'px-2'
                      }`}
                    >
                      {formatCurrency(line.unitPrice, currency)}
                    </td>
                    <td
                      className={`py-2.5 text-right align-top font-mono font-semibold tabular-nums text-[#111113] ${
                        isBordereau ? 'border border-[#D4D4D8] px-2.5' : 'pl-3'
                      }`}
                    >
                      {formatCurrency(line.lineTotal, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals Box */}
          <div className="print-break-inside-avoid mt-6 flex justify-end">
            <div
              className={`w-full max-w-[300px] space-y-1.5 rounded-md border p-4 text-[12.5px] ${
                isMinimal
                  ? 'border-[#E4E4E7] bg-white'
                  : 'border-black/[0.08] bg-[#FAFAFC]'
              }`}
            >
              <div className="flex justify-between text-[#52525B]">
                <span>Sous-total HT</span>
                <span className="font-mono tabular-nums text-[#111113]">
                  {formatCurrency(invoice.subtotal, currency)}
                </span>
              </div>
              {invoice.discountRate > 0 && (
                <>
                  <div className="flex justify-between text-[#52525B]">
                    <span>Remise ({invoice.discountRate} %)</span>
                    <span className="font-mono tabular-nums text-[#B91C1C]">
                      −{formatCurrency(discountAmount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-black/[0.06] pt-1 text-[#111113]">
                    <span className="font-medium">Total Net HT</span>
                    <span className="font-mono font-medium tabular-nums">
                      {formatCurrency(netHt, currency)}
                    </span>
                  </div>
                </>
              )}
              {invoice.taxRate > 0 && (
                <div className="flex justify-between text-[#52525B]">
                  <span>TVA ({invoice.taxRate} %)</span>
                  <span className="font-mono tabular-nums text-[#111113]">
                    {formatCurrency(taxAmount, currency)}
                  </span>
                </div>
              )}
              <div
                className="mt-2 flex items-baseline justify-between pt-2.5 text-[15px] font-bold"
                style={{
                  borderTop: `2px solid ${accent}`,
                  color: accent,
                }}
              >
                <span>
                  {invoice.invoiceType === 'credit_note' ? 'Net à déduire' : 'Total TTC'}
                </span>
                <span className="font-mono tabular-nums">
                  {invoice.invoiceType === 'credit_note' ? '−' : ''}
                  {formatCurrency(invoice.total, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Signature boxes */}
          {showSignatureSection && (
            <div className="print-break-inside-avoid print-grid-2 mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-dashed border-black/20 p-3.5 text-[11px] text-[#52525B]">
                <div className="font-semibold text-[#111113]">Cachet émetteur</div>
                <div className="mt-8 text-[10px] text-[#8E8E96]">Date & signature</div>
              </div>
              <div className="rounded-md border border-dashed border-black/20 p-3.5 text-[11px] text-[#52525B]">
                <div className="font-semibold text-[#111113]">
                  {invoice.invoiceType === 'quote'
                    ? 'Bon pour accord — Client'
                    : invoice.invoiceType === 'delivery'
                      ? 'Reçu conforme — Destinataire'
                      : 'Signature / Réception'}
                </div>
                <div className="mt-8 text-[10px] text-[#8E8E96]">
                  Date, nom lisible & signature
                </div>
              </div>
            </div>
          )}

          {/* Notes & Legal Footer */}
          {(invoice.notes || company?.paymentTerms || company?.legalNotes) && (
            <div className="print-break-inside-avoid mt-7 space-y-2 border-t border-black/[0.1] pt-4 text-[11px] leading-relaxed text-[#52525B]">
              {invoice.notes && (
                <p>
                  <strong className="text-[#111113]">Note :</strong> {invoice.notes}
                </p>
              )}
              {company?.paymentTerms && (
                <p>
                  <strong className="text-[#111113]">Conditions de règlement :</strong>{' '}
                  {company.paymentTerms}
                </p>
              )}
              {company?.legalNotes && <p className="text-[#6E6E77]">{company.legalNotes}</p>}
            </div>
          )}
        </article>
      </div>

      {/* Template Carousel Bottom Drawer */}
      <BottomSheetModal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={`Modèles de factures (${INVOICE_TEMPLATES.length} presets)`}
        size="xl"
      >
        <div className="space-y-4 py-2">
          <div className="flex items-center justify-between">
            <p className="text-[12px] text-[#52525B] dark:text-[#A1A1AA]">
              Sélectionnez un modèle pour styliser instantanément votre facture en temps réel.
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('nb-template-carousel-drawer');
                  if (el) el.scrollBy({ left: -220, behavior: 'smooth' });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-black/10 bg-[#F2F2F5] text-[#111113] transition-colors hover:bg-black/10 dark:border-white/15 dark:bg-white/10 dark:text-white"
                aria-label="Défiler vers la gauche"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('nb-template-carousel-drawer');
                  if (el) el.scrollBy({ left: 220, behavior: 'smooth' });
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-black/10 bg-[#F2F2F5] text-[#111113] transition-colors hover:bg-black/10 dark:border-white/15 dark:bg-white/10 dark:text-white"
                aria-label="Défiler vers la droite"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            id="nb-template-carousel-drawer"
            className="flex gap-3.5 overflow-x-auto pb-3 pt-1 px-1 scroll-smooth scrollbar-none"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            role="region"
            aria-label="Carrousel des modèles de factures"
          >
            {INVOICE_TEMPLATES.map((tpl) => {
              const active = prefs.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    updatePrefs({ templateId: tpl.id as InvoiceTemplateId });
                  }}
                  className={`group relative flex w-[185px] shrink-0 flex-col overflow-hidden rounded-xl border text-left transition-all duration-300 ease-out hover:-translate-y-1.5 hover:shadow-xl active:scale-[0.98] ${
                    active
                      ? 'border-[#111113] bg-[#111113] text-white shadow-lg ring-2 ring-[#111113]/40 dark:border-white dark:bg-[#1E1E28] dark:ring-white/50 scale-[1.02]'
                      : 'border-black/[0.08] bg-[#FAFAFC] hover:border-black/25 hover:bg-[#F2F2F5] dark:border-white/10 dark:bg-[#141418] dark:hover:border-white/30 dark:hover:bg-[#1A1A22]'
                  }`}
                >
                  {/* Miniature Top Banner */}
                  <div
                    className="h-11 w-full p-2.5 flex items-center justify-between text-white"
                    style={{ backgroundColor: tpl.previewBg }}
                  >
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-90">
                      {tpl.badge}
                    </span>
                    <div className="h-2 w-5 rounded-full bg-white/20 transition-all group-hover:w-7" />
                  </div>

                  {/* Body Content */}
                  <div className="flex flex-col justify-between p-3.5 flex-1">
                    <div>
                      <div className={`text-[13px] font-bold tracking-tight ${active ? 'text-white' : 'text-[#111113] dark:text-white'}`}>
                        {tpl.label}
                      </div>
                      <div className={`mt-1 line-clamp-2 text-[10.5px] leading-relaxed ${active ? 'text-[#D4D4D8]' : 'text-[#6E6E77] dark:text-[#A1A1AA]'}`}>
                        {tpl.description}
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between border-t border-black/10 pt-2 text-[10.5px] dark:border-white/10">
                      <span className={active ? 'font-semibold text-white' : 'text-[#52525B] dark:text-[#8E8E96]'}>
                        {active ? 'Modèle actif' : 'Appliquer'}
                      </span>
                      {active ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-bold text-[#111113] shadow">
                          ✓
                        </span>
                      ) : (
                        <span className="opacity-0 transition-opacity group-hover:opacity-100 text-xs text-[#111113] dark:text-white/60">
                          →
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="nb-btn-accent h-10 rounded-lg px-5 text-[12.5px] font-semibold"
            >
              Fermer le tiroir
            </button>
          </div>
        </div>
      </BottomSheetModal>
    </div>,
    document.body
  );
}
