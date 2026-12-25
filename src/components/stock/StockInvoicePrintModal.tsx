import { Printer, X } from 'lucide-react';
import { StockCompanyProfile, StockInvoice } from '../../services/stockClient';
import { CurrencyCode } from '../../types/expense';
import { formatCurrency } from '../../utils/format';

interface StockInvoicePrintModalProps {
  invoice: StockInvoice | null;
  company: StockCompanyProfile | null;
  currency: CurrencyCode;
  sourceInvoiceNumber?: string;
  onClose: () => void;
}

const STATUS_LABELS: Record<StockInvoice['status'], string> = {
  brouillon: 'Brouillon',
  envoyee: 'En attente',
  payee: 'Payée',
  annulee: 'Annulée',
};

const DOC_HEADER_LABELS: Record<StockInvoice['invoiceType'], string> = {
  sale: 'Facture de vente',
  purchase: 'Facture d’achat',
  quote: 'Devis',
  delivery: 'Bon de livraison',
  credit_note: 'Avoir',
};

export function StockInvoicePrintModal({
  invoice,
  company,
  currency,
  sourceInvoiceNumber,
  onClose,
}: StockInvoicePrintModalProps) {
  if (!invoice) return null;

  const discountAmount = Math.round(invoice.subtotal * (invoice.discountRate / 100) * 100) / 100;
  const taxableAmount = Math.max(0, invoice.subtotal - discountAmount);
  const taxAmount = Math.round(taxableAmount * (invoice.taxRate / 100) * 100) / 100;
  const initials = (company?.companyName || 'NB')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/55 backdrop-blur-sm print:static print:bg-white print:backdrop-blur-none">
      {/* Toolbar hidden on print */}
      <div className="no-print flex items-center justify-between border-b border-white/10 bg-[#111113] px-4 py-3 text-white sm:px-6">
        <div className="min-w-0">
          <div className="truncate text-[13.5px] font-semibold">
            {DOC_HEADER_LABELS[invoice.invoiceType]} · {invoice.invoiceNumber}
          </div>
          <div className="text-[11px] text-[#A1A1AA]">
            Aperçu imprimable format A4 / PDF
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-white px-3.5 text-[12px] font-semibold text-[#111113] hover:bg-[#F2F2F5]"
          >
            <Printer className="h-4 w-4" />
            <span>Imprimer / PDF</span>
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

      {/* Scrollable preview container */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 print:overflow-visible print:p-0">
        <article className="mx-auto w-full max-w-[210mm] rounded-lg bg-white p-7 text-[#111113] shadow-xl sm:p-11 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
          {/* Header */}
          <div className="flex flex-col justify-between gap-6 border-b-2 border-[#111113] pb-6 sm:flex-row sm:items-start">
            <div className="flex items-start gap-3.5">
              {company?.logoDataUrl ? (
                <img
                  src={company.logoDataUrl}
                  alt="Logo"
                  className="h-14 w-14 shrink-0 rounded-md border border-black/10 object-contain p-1"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-[#111113] text-[16px] font-bold text-white">
                  {initials || 'NB'}
                </div>
              )}
              <div>
                <h1 className="text-[18px] font-bold tracking-tight">
                  {company?.companyName || 'N Budget · Stock'}
                </h1>
                {company?.legalForm && (
                  <p className="text-[11px] font-medium text-[#52525B]">{company.legalForm}</p>
                )}
                {(company?.address || company?.city || company?.country) && (
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    {[company.address, [company.city, company.country].filter(Boolean).join(', ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {(company?.phone || company?.email || company?.website) && (
                  <p className="mt-0.5 text-[11px] text-[#52525B]">
                    {[company.phone, company.email, company.website].filter(Boolean).join(' · ')}
                  </p>
                )}
                {(company?.registrationNumber || company?.taxId) && (
                  <p className="mt-1 font-mono text-[10px] text-[#6E6E77]">
                    {[
                      company.registrationNumber ? `RCCM/SIRET : ${company.registrationNumber}` : '',
                      company.taxId ? `NIF/TVA : ${company.taxId}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <div className="sm:text-right">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6E77]">
                {DOC_HEADER_LABELS[invoice.invoiceType]}
              </div>
              <div className="mt-0.5 font-mono text-[20px] font-bold tracking-tight">
                {invoice.invoiceNumber}
              </div>
              {sourceInvoiceNumber && (
                <div className="mt-0.5 font-mono text-[11px] text-[#6E6E77]">
                  Réf. origine : <strong className="text-[#111113]">{sourceInvoiceNumber}</strong>
                </div>
              )}
              <div className="mt-1.5 text-[11.5px] text-[#52525B]">
                Émis le : <strong className="text-[#111113]">{invoice.issueDate}</strong>
              </div>
              {invoice.dueDate && (
                <div className="text-[11.5px] text-[#52525B]">
                  {invoice.invoiceType === 'quote' ? 'Valable jusqu’au :' : 'Échéance :'}{' '}
                  <strong className="text-[#111113]">{invoice.dueDate}</strong>
                </div>
              )}
              <div className="mt-2 inline-block rounded bg-[#F2F2F5] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#111113]">
                {STATUS_LABELS[invoice.status]}
              </div>
            </div>
          </div>

          {/* Counterparty */}
          <div className="mt-6 grid grid-cols-1 gap-4 rounded-md bg-[#F7F7FA] p-4 sm:grid-cols-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#6E6E77]">
                {invoice.invoiceType === 'purchase'
                  ? 'Fournisseur'
                  : invoice.invoiceType === 'delivery'
                    ? 'Livré à'
                    : invoice.invoiceType === 'credit_note'
                      ? 'Bénéficiaire de l’avoir'
                      : 'Client'}
              </div>
              <div className="mt-1 text-[14px] font-bold">{invoice.partyName}</div>
              {invoice.partyAddress && (
                <div className="mt-0.5 text-[11.5px] text-[#52525B]">{invoice.partyAddress}</div>
              )}
              {(invoice.partyPhone || invoice.partyEmail) && (
                <div className="mt-0.5 text-[11.5px] text-[#52525B]">
                  {[invoice.partyPhone, invoice.partyEmail].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
            <div className="sm:text-right">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#6E6E77]">
                Récapitulatif
              </div>
              <div className="mt-1 text-[11.5px] text-[#52525B]">
                {invoice.items.length} ligne{invoice.items.length > 1 ? 's' : ''}
              </div>
              {invoice.stockApplied && (
                <div className="mt-0.5 text-[11px] font-medium text-[#047857]">
                  Stock mis à jour
                </div>
              )}
              {invoice.financeSynced && (
                <div className="mt-0.5 text-[11px] font-medium text-[#2563EB]">
                  Comptabilisé dans vos finances
                </div>
              )}
            </div>
          </div>

          {/* Lines table */}
          <table className="mt-6 w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#111113] text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#52525B]">
                <th className="py-2.5 pr-3">Désignation</th>
                <th className="px-2 py-2.5">Réf.</th>
                <th className="px-2 py-2.5 text-right">Qté</th>
                <th className="px-2 py-2.5 text-right">Prix unit. HT</th>
                <th className="py-2.5 pl-3 text-right">Total HT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.08]">
              {invoice.items.map((line, idx) => (
                <tr key={`${line.itemId || line.name}-${idx}`}>
                  <td className="py-2.5 pr-3 font-medium">{line.name}</td>
                  <td className="px-2 py-2.5 font-mono text-[11px] text-[#6E6E77]">
                    {line.sku || '-'}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                    {line.quantity} {line.unit}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                    {formatCurrency(line.unitPrice, currency)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono font-semibold tabular-nums">
                    {formatCurrency(line.lineTotal, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="mt-6 flex justify-end">
            <div className="w-full max-w-[290px] space-y-1.5 text-[12.5px]">
              <div className="flex justify-between text-[#52525B]">
                <span>Sous-total HT</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(invoice.subtotal, currency)}
                </span>
              </div>
              {invoice.discountRate > 0 && (
                <div className="flex justify-between text-[#52525B]">
                  <span>Remise ({invoice.discountRate} %)</span>
                  <span className="font-mono tabular-nums">
                    −{formatCurrency(discountAmount, currency)}
                  </span>
                </div>
              )}
              {invoice.taxRate > 0 && (
                <div className="flex justify-between text-[#52525B]">
                  <span>TVA ({invoice.taxRate} %)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(taxAmount, currency)}
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-baseline justify-between border-t-2 border-[#111113] pt-2.5 text-[15px] font-bold">
                <span>Total TTC</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(invoice.total, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Notes & Legal Footer */}
          {(invoice.notes || company?.paymentTerms || company?.legalNotes) && (
            <div className="mt-8 space-y-2 border-t border-black/[0.1] pt-4 text-[11px] leading-relaxed text-[#52525B]">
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
    </div>
  );
}
