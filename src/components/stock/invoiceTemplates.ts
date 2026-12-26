import {
  StockCompanyProfile,
  StockInvoice,
  StockInvoiceStatus,
} from '../../services/stockClient';
import { CurrencyCode } from '../../types/expense';
import { formatCurrency } from '../../utils/format';

export type InvoiceTemplateId =
  | 'classique'
  | 'moderne'
  | 'minimal'
  | 'bordereau'
  | 'executif'
  | 'emerald_corp'
  | 'ocean_teal'
  | 'vibrant_purple';

export interface InvoiceTemplateDefinition {
  id: InvoiceTemplateId;
  label: string;
  description: string;
  badge: string;
  previewBg: string;
}

export const INVOICE_TEMPLATES: InvoiceTemplateDefinition[] = [
  {
    id: 'classique',
    label: 'Classique',
    description: 'En-tête structuré, filets nets et total encadré',
    badge: 'Standard',
    previewBg: '#111113',
  },
  {
    id: 'moderne',
    label: 'Moderne',
    description: 'Bandeau sombre contrasté et accent couleur',
    badge: 'Tendance',
    previewBg: '#18181B',
  },
  {
    id: 'executif',
    label: 'Exécutif Gold',
    description: 'Inspiré des factures haut de gamme noir & ambre',
    badge: 'Prestige',
    previewBg: '#1C1917',
  },
  {
    id: 'emerald_corp',
    label: 'Émeraude Corp',
    description: 'Design corporatif frais avec en-tête vert émeraude',
    badge: 'Pro',
    previewBg: '#047857',
  },
  {
    id: 'ocean_teal',
    label: 'Bleu Océan',
    description: 'Style teal épuré, idéal pour les services et conseils',
    badge: 'Élégant',
    previewBg: '#0E7490',
  },
  {
    id: 'vibrant_purple',
    label: 'Pourpre Exécutif',
    description: 'Bandeau violet profond et tableaux alternés',
    badge: 'Créatif',
    previewBg: '#6D28D9',
  },
  {
    id: 'minimal',
    label: 'Épuré Suisse',
    description: 'Grille typographique aérée, économe à l’impression',
    badge: 'Minimal',
    previewBg: '#52525B',
  },
  {
    id: 'bordereau',
    label: 'Bordereau Cadré',
    description: 'Tableau commercial grillagé et cases formalisées',
    badge: 'Technique',
    previewBg: '#334155',
  },
];

export interface InvoiceAccentOption {
  id: string;
  label: string;
  hex: string;
}

export const INVOICE_ACCENT_OPTIONS: InvoiceAccentOption[] = [
  { id: 'noir', label: 'Noir encre', hex: '#111113' },
  { id: 'emerald', label: 'Émeraude', hex: '#047857' },
  { id: 'navy', label: 'Bleu nuit', hex: '#1D4ED8' },
  { id: 'amber', label: 'Ambre', hex: '#B45309' },
  { id: 'crimson', label: 'Bordeaux', hex: '#9F1239' },
  { id: 'purple', label: 'Pourpre', hex: '#7C3AED' },
];

export interface InvoicePrintPreferences {
  templateId: InvoiceTemplateId;
  accentHex: string;
  showSignatureBox: boolean;
  showSkuColumn: boolean;
}

const PREFS_STORAGE_KEY = 'nbudget_stock_invoice_print_prefs_v2';

export function getDefaultPrintPreferences(): InvoicePrintPreferences {
  return {
    templateId: 'classique',
    accentHex: '#111113',
    showSignatureBox: true,
    showSkuColumn: true,
  };
}

export function loadInvoicePrintPreferences(): InvoicePrintPreferences {
  const defaults = getDefaultPrintPreferences();
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<InvoicePrintPreferences>;
    const validTemplate = INVOICE_TEMPLATES.some((t) => t.id === parsed.templateId)
      ? (parsed.templateId as InvoiceTemplateId)
      : defaults.templateId;
    const validAccent =
      typeof parsed.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentHex)
        ? parsed.accentHex
        : defaults.accentHex;
    return {
      templateId: validTemplate,
      accentHex: validAccent,
      showSignatureBox:
        typeof parsed.showSignatureBox === 'boolean'
          ? parsed.showSignatureBox
          : defaults.showSignatureBox,
      showSkuColumn:
        typeof parsed.showSkuColumn === 'boolean'
          ? parsed.showSkuColumn
          : defaults.showSkuColumn,
    };
  } catch {
    return defaults;
  }
}

export function saveInvoicePrintPreferences(prefs: InvoicePrintPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export const INVOICE_STATUS_LABELS: Record<StockInvoiceStatus, string> = {
  brouillon: 'Brouillon',
  envoyee: 'En attente',
  payee: 'Payée',
  annulee: 'Annulée',
};

export const INVOICE_DOC_HEADER_LABELS: Record<StockInvoice['invoiceType'], string> = {
  sale: 'Facture de vente',
  purchase: 'Facture d’achat',
  quote: 'Devis commercial',
  delivery: 'Bon de livraison',
  credit_note: 'Facture d’avoir',
};

export function formatInvoiceDateFr(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function escapeHtml(value: string | number | undefined): string {
  const s = String(value ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeInvoiceAmounts(invoice: StockInvoice) {
  const discountAmount = Math.round(invoice.subtotal * (invoice.discountRate / 100) * 100) / 100;
  const netHt = Math.max(0, Math.round((invoice.subtotal - discountAmount) * 100) / 100);
  const taxAmount = Math.round(netHt * (invoice.taxRate / 100) * 100) / 100;
  return { discountAmount, netHt, taxAmount };
}

export function buildStandaloneInvoiceHtml(
  invoice: StockInvoice,
  company: StockCompanyProfile | null,
  currency: CurrencyCode,
  prefs: InvoicePrintPreferences,
  sourceInvoiceNumber?: string
): string {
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

  const title = `${INVOICE_DOC_HEADER_LABELS[invoice.invoiceType]} ${invoice.invoiceNumber}`;
  const companyName = company?.companyName || 'N Budget · Stock';
  const partyLabel =
    invoice.invoiceType === 'purchase'
      ? 'Fournisseur'
      : invoice.invoiceType === 'delivery'
        ? 'Livré à'
        : invoice.invoiceType === 'credit_note'
          ? 'Bénéficiaire de l’avoir'
          : 'Facturé à';

  const companyAddr = [
    company?.address,
    [company?.city, company?.country].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(' · ');

  const companyContacts = [company?.phone, company?.email, company?.website]
    .filter(Boolean)
    .join(' · ');

  const companyIds = [
    company?.registrationNumber ? `RCCM / SIRET : ${company.registrationNumber}` : '',
    company?.taxId ? `NIF / TVA : ${company.taxId}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const isModern = prefs.templateId === 'moderne' || prefs.templateId === 'executif';
  const isMinimal = prefs.templateId === 'minimal';
  const isBordereau = prefs.templateId === 'bordereau';
  const isColoredHeader =
    prefs.templateId === 'emerald_corp' ||
    prefs.templateId === 'ocean_teal' ||
    prefs.templateId === 'vibrant_purple';

  const rowsHtml = invoice.items
    .map(
      (line, idx) => `
      <tr class="${idx % 2 === 1 && !isMinimal ? 'alt' : ''}">
        <td class="num">${idx + 1}</td>
        <td>
          <div class="item-name">${escapeHtml(line.name)}</div>
          ${prefs.showSkuColumn && line.sku ? `<div class="item-sku">Réf. ${escapeHtml(line.sku)}</div>` : ''}
        </td>
        <td class="right mono">${escapeHtml(line.quantity)} ${escapeHtml(line.unit || 'u')}</td>
        <td class="right mono">${escapeHtml(formatCurrency(line.unitPrice, currency))}</td>
        <td class="right mono strong">${escapeHtml(formatCurrency(line.lineTotal, currency))}</td>
      </tr>`
    )
    .join('');

  const headerClass = isColoredHeader
    ? 'header colored'
    : isModern
      ? 'header modern'
      : isMinimal
        ? 'header minimal'
        : 'header';

  const tableClass = isBordereau ? 'table bordered' : isMinimal ? 'table minimal' : 'table';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111113; background: #fff; font-size: 13px; line-height: 1.45; }
    .sheet { max-width: 210mm; margin: 0 auto; padding: 28px 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 20px; }
    .header.modern { background: #141418; color: #ffffff; padding: 22px 24px; border-radius: 6px; border-bottom: 4px solid ${escapeHtml(accent)}; }
    .header.colored { background: ${escapeHtml(accent)}; color: #ffffff; padding: 22px 24px; border-radius: 6px; border-bottom: 4px solid rgba(0,0,0,0.15); }
    .header.modern .muted, .header.colored .muted { color: #E4E4E7; }
    .header.modern .doc-type, .header.colored .doc-type { color: #E4E4E7; }
    .header.modern .status, .header.colored .status { border-color: rgba(255,255,255,0.3); color: #ffffff; background: rgba(255,255,255,0.12); }
    .header.minimal { border-bottom: 1px solid #E4E4E7; padding-bottom: 18px; }
    .brand { display: flex; gap: 14px; align-items: flex-start; }
    .logo { width: 52px; height: 52px; border-radius: 6px; border: 1px solid rgba(0,0,0,0.1); object-fit: contain; padding: 3px; background: #fff; }
    .monogram { width: 52px; height: 52px; border-radius: 6px; background: ${escapeHtml(accent)}; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 16px; }
    h1 { margin: 0; font-size: 18px; letter-spacing: -0.02em; }
    .muted { color: #52525B; font-size: 11.5px; margin-top: 3px; }
    .doc-meta { text-align: right; }
    .doc-type { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: ${escapeHtml(accent)}; }
    .doc-num { font-family: ui-monospace, monospace; font-size: 20px; font-weight: 700; margin-top: 3px; }
    .status { display: inline-block; margin-top: 8px; padding: 3px 9px; border: 1px solid ${escapeHtml(accent)}; border-radius: 4px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: ${escapeHtml(accent)}; }
    .grid-2 { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; margin-top: 20px; border: 1px solid #E4E4E7; border-radius: 6px; padding: 14px 16px; background: ${isMinimal ? '#ffffff' : '#FAFAFC'}; }
    .label { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #71717A; }
    .party-name { font-size: 14.5px; font-weight: 700; margin-top: 4px; }
    .table { width: 100%; border-collapse: collapse; margin-top: 22px; }
    .table th { border-bottom: 1.5px solid ${escapeHtml(accent)}; padding: 8px 6px; text-align: left; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #52525B; }
    .table td { border-bottom: 1px solid #ECECEF; padding: 9px 6px; vertical-align: top; }
    .table tr.alt td { background: #FAFAFC; }
    .table.bordered th, .table.bordered td { border: 1px solid #D4D4D8; padding: 8px 9px; }
    .table.bordered th { background: #F4F4F6; border-bottom: 2px solid ${escapeHtml(accent)}; }
    .num { width: 28px; color: #71717A; font-family: ui-monospace, monospace; font-size: 11px; }
    .right { text-align: right; }
    .mono { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 700; }
    .item-name { font-weight: 600; }
    .item-sku { font-family: ui-monospace, monospace; font-size: 10.5px; color: #71717A; margin-top: 2px; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-top: 20px; }
    .totals { width: 300px; border: 1px solid #E4E4E7; border-radius: 6px; padding: 12px 14px; background: ${isMinimal ? '#ffffff' : '#FAFAFC'}; }
    .tot-row { display: flex; justify-content: space-between; font-size: 12.5px; color: #52525B; padding: 3px 0; }
    .tot-final { display: flex; justify-content: space-between; border-top: 2px solid ${escapeHtml(accent)}; margin-top: 8px; padding-top: 9px; font-size: 15px; font-weight: 700; color: ${escapeHtml(accent)}; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; }
    .sig-box { border: 1px dashed #D4D4D8; border-radius: 6px; padding: 12px 14px; min-height: 76px; font-size: 11px; color: #52525B; }
    .footer { margin-top: 24px; border-top: 1px solid #E4E4E7; padding-top: 14px; font-size: 11.5px; color: #52525B; }
    @media print { .sheet { padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="${headerClass}">
      <div class="brand">
        ${
          company?.logoDataUrl
            ? `<img class="logo" src="${escapeHtml(company.logoDataUrl)}" alt="Logo" />`
            : `<div class="monogram">${escapeHtml(companyName.slice(0, 2).toUpperCase())}</div>`
        }
        <div>
          <h1>${escapeHtml(companyName)}</h1>
          ${company?.legalForm ? `<div class="muted">${escapeHtml(company.legalForm)}</div>` : ''}
          ${companyAddr ? `<div class="muted">${escapeHtml(companyAddr)}</div>` : ''}
          ${companyContacts ? `<div class="muted">${escapeHtml(companyContacts)}</div>` : ''}
          ${companyIds ? `<div class="muted mono">${escapeHtml(companyIds)}</div>` : ''}
        </div>
      </div>
      <div class="doc-meta">
        <div class="doc-type">${escapeHtml(INVOICE_DOC_HEADER_LABELS[invoice.invoiceType])}</div>
        <div class="doc-num">${escapeHtml(invoice.invoiceNumber)}</div>
        ${sourceInvoiceNumber ? `<div class="muted mono">Réf. origine : ${escapeHtml(sourceInvoiceNumber)}</div>` : ''}
        <div class="muted">Émis le : <strong>${escapeHtml(formatInvoiceDateFr(invoice.issueDate))}</strong></div>
        ${
          invoice.dueDate
            ? `<div class="muted">${invoice.invoiceType === 'quote' ? 'Valable jusqu’au' : 'Échéance'} : <strong>${escapeHtml(formatInvoiceDateFr(invoice.dueDate))}</strong></div>`
            : ''
        }
        <div class="status">${escapeHtml(INVOICE_STATUS_LABELS[invoice.status])}</div>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <div class="label">${escapeHtml(partyLabel)}</div>
        <div class="party-name">${escapeHtml(invoice.partyName)}</div>
        ${invoice.partyAddress ? `<div class="muted">${escapeHtml(invoice.partyAddress)}</div>` : ''}
        ${
          invoice.partyPhone || invoice.partyEmail
            ? `<div class="muted">${escapeHtml([invoice.partyPhone, invoice.partyEmail].filter(Boolean).join(' · '))}</div>`
            : ''
        }
      </div>
      <div class="right">
        <div class="label">Informations document</div>
        <div class="muted">${invoice.items.length} article${invoice.items.length > 1 ? 's' : ''} · Devise ${escapeHtml(currency)}</div>
        ${invoice.stockApplied ? `<div class="muted">Mouvement de stock validé</div>` : ''}
        ${invoice.financeSynced ? `<div class="muted">Comptabilisé en finances</div>` : ''}
      </div>
    </div>

    <table class="${tableClass}">
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Désignation</th>
          <th class="right">Qté</th>
          <th class="right">PU HT</th>
          <th class="right">Total HT</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div class="totals-wrap">
      <div class="totals">
        <div class="tot-row"><span>Sous-total HT</span><span class="mono">${escapeHtml(formatCurrency(invoice.subtotal, currency))}</span></div>
        ${
          invoice.discountRate > 0
            ? `<div class="tot-row"><span>Remise (${escapeHtml(invoice.discountRate)} %)</span><span class="mono">−${escapeHtml(formatCurrency(discountAmount, currency))}</span></div>
               <div class="tot-row"><span>Net HT</span><span class="mono">${escapeHtml(formatCurrency(netHt, currency))}</span></div>`
            : ''
        }
        ${
          invoice.taxRate > 0
            ? `<div class="tot-row"><span>TVA (${escapeHtml(invoice.taxRate)} %)</span><span class="mono">${escapeHtml(formatCurrency(taxAmount, currency))}</span></div>`
            : ''
        }
        <div class="tot-final">
          <span>${invoice.invoiceType === 'credit_note' ? 'Net à déduire' : 'Total TTC'}</span>
          <span class="mono">${invoice.invoiceType === 'credit_note' ? '−' : ''}${escapeHtml(formatCurrency(invoice.total, currency))}</span>
        </div>
      </div>
    </div>

    ${
      prefs.showSignatureBox || invoice.invoiceType === 'quote' || invoice.invoiceType === 'delivery'
        ? `<div class="sig-grid">
            <div class="sig-box"><strong>Cachet émetteur</strong><div style="margin-top:26px;font-size:10px;color:#71717A">Date & signature</div></div>
            <div class="sig-box"><strong>${invoice.invoiceType === 'quote' ? 'Bon pour accord — Client' : invoice.invoiceType === 'delivery' ? 'Reçu conforme — Destinataire' : 'Signature / Réception'}</strong><div style="margin-top:26px;font-size:10px;color:#71717A">Date, nom lisible & signature</div></div>
          </div>`
        : ''
    }

    ${
      invoice.notes || company?.paymentTerms || company?.legalNotes
        ? `<div class="footer">
            ${invoice.notes ? `<div><strong>Note :</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
            ${company?.paymentTerms ? `<div><strong>Conditions de règlement :</strong> ${escapeHtml(company.paymentTerms)}</div>` : ''}
            ${company?.legalNotes ? `<div style="margin-top:6px;color:#71717A">${escapeHtml(company.legalNotes)}</div>` : ''}
          </div>`
        : ''
    }
  </div>
</body>
</html>`;
}
