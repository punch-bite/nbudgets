import {
  CurrencyCode,
  CustomCategory,
  Expense,
  PAYMENT_METHOD_MAP,
  getCategoryMeta,
} from '../types/expense';
import {
  MONTH_NAMES_FR,
  formatCurrency,
  formatDateCompact,
  getTodayKey,
  parseDateKey,
} from './format';

export interface ReportCategoryRow {
  id: string;
  label: string;
  color: string;
  count: number;
  amount: number;
  share: number;
}

export interface ReportPaymentRow {
  id: string;
  label: string;
  count: number;
  amount: number;
  share: number;
}

export interface ReportMonthRow {
  monthIndex: number;
  label: string;
  count: number;
  amount: number;
  share: number;
}

export interface ReportDataPayload {
  title: string;
  periodLabel: string;
  invoiceRef: string;
  issueDate: string;
  ownerName: string;
  ownerContact: string;
  footerNote: string;
  currency: CurrencyCode;
  expenses: Expense[];
  totalAmount: number;
  averageLabel: string;
  averageAmount: number;
  topCategoryLabel: string;
  topCategoryAmount: number;
  monthlyRows: ReportMonthRow[];
  categoryRows: ReportCategoryRow[];
  paymentRows: ReportPaymentRow[];
  includeDetails: boolean;
  customCategories?: CustomCategory[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyFilename(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function downloadReportHtml(payload: ReportDataPayload): void {
  const {
    title,
    periodLabel,
    invoiceRef,
    issueDate,
    ownerName,
    ownerContact,
    footerNote,
    currency,
    expenses,
    totalAmount,
    averageLabel,
    averageAmount,
    topCategoryLabel,
    topCategoryAmount,
    monthlyRows,
    categoryRows,
    paymentRows,
    includeDetails,
    customCategories = [],
  } = payload;

  const monthlySection =
    monthlyRows.length > 0
      ? `
      <section class="block">
        <h2>Ventilation mensuelle</h2>
        <table>
          <thead>
            <tr>
              <th>Mois</th>
              <th class="num">Opér.</th>
              <th class="num">Part</th>
              <th class="num">Montant</th>
            </tr>
          </thead>
          <tbody>
            ${monthlyRows
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(r.label)}</td>
                <td class="num muted">${r.count}</td>
                <td class="num muted">${r.share.toFixed(1).replace('.', ',')}%</td>
                <td class="num mono strong">${escapeHtml(formatCurrency(r.amount, currency))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : '';

  const detailSection =
    includeDetails && expenses.length > 0
      ? `
      <section class="block">
        <h2>Détail des opérations (${expenses.length})</h2>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Libellé</th>
              <th>Catégorie</th>
              <th>Paiement</th>
              <th class="num">Montant</th>
            </tr>
          </thead>
          <tbody>
            ${expenses
              .map(
                (item) => `
              <tr>
                <td class="mono muted nowrap">${escapeHtml(formatDateCompact(item.date))}</td>
                <td>${escapeHtml(item.label)}${item.note ? `<div class="note">${escapeHtml(item.note)}</div>` : ''}</td>
                <td class="muted">${escapeHtml(getCategoryMeta(item.category, customCategories).shortLabel)}</td>
                <td class="muted">${escapeHtml(PAYMENT_METHOD_MAP[item.paymentMethod]?.label || item.paymentMethod)}</td>
                <td class="num mono strong nowrap">${escapeHtml(formatCurrency(item.amount, currency))}</td>
              </tr>`
              )
              .join('')}
            <tr class="total-row">
              <td colspan="4">Total général</td>
              <td class="num mono nowrap">${escapeHtml(formatCurrency(totalAmount, currency))}</td>
            </tr>
          </tbody>
        </table>
      </section>`
      : '';

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — ${escapeHtml(periodLabel)} (${escapeHtml(invoiceRef)})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 18px;
      font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      color: #111113;
      background: #F2F2F5;
      line-height: 1.45;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 36px;
      border-radius: 8px;
      box-shadow: 0 12px 36px -18px rgba(17,17,19,0.22);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      padding-bottom: 22px;
      border-bottom: 1px solid #ECECF1;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand-name { font-size: 20px; font-weight: 700; letter-spacing: -0.03em; }
    .brand-name span { color: #6E6E77; font-weight: 500; }
    .brand-sub { font-size: 12px; color: #6E6E77; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
    .doc-period { font-size: 13px; color: #059669; font-weight: 600; margin-top: 2px; }
    .doc-ref { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: #6E6E77; margin-top: 6px; }
    .owner-band {
      margin-top: 18px;
      padding: 14px 16px;
      background: #F7F7FA;
      border-radius: 6px;
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 13px;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-top: 20px;
    }
    .kpi {
      background: #F7F7FA;
      border-radius: 6px;
      padding: 14px;
    }
    .kpi.dark { background: #111113; color: #FFFFFF; }
    .kpi-label { font-size: 11px; color: #6E6E77; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi.dark .kpi-label { color: rgba(255,255,255,0.62); }
    .kpi-value { margin-top: 6px; font-family: ui-monospace, Menlo, monospace; font-size: 16px; font-weight: 700; }
    .kpi-sub { margin-top: 2px; font-size: 11px; color: #6E6E77; }
    .kpi.dark .kpi-sub { color: rgba(255,255,255,0.58); }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 24px; }
    .block { margin-top: 24px; break-inside: avoid; }
    h2 { font-size: 13px; font-weight: 700; margin: 0 0 10px; letter-spacing: -0.01em; color: #111113; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th {
      text-align: left;
      padding: 8px 10px;
      background: #F7F7FA;
      color: #6E6E77;
      font-size: 11px;
      font-weight: 600;
    }
    td { padding: 8px 10px; border-bottom: 1px solid #F1F1F4; vertical-align: top; }
    tr.total-row td {
      background: #111113;
      color: #FFFFFF;
      font-weight: 700;
      border-bottom: none;
    }
    .num { text-align: right; }
    .mono { font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 600; }
    .muted { color: #6E6E77; }
    .nowrap { white-space: nowrap; }
    .note { font-size: 11px; color: #8E8E96; margin-top: 2px; }
    .footer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid #ECECF1;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      font-size: 11.5px;
      color: #6E6E77;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .sheet { box-shadow: none; padding: 0; max-width: none; }
    }
    @media (max-width: 640px) {
      .sheet { padding: 20px; }
      .header { flex-direction: column; }
      .doc-meta { text-align: left; }
      .kpis { grid-template-columns: repeat(2, 1fr); }
      .grid-2 { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header class="header">
      <div class="brand">
        <svg width="42" height="42" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
          <rect width="48" height="48" rx="8" fill="#111113"/>
          <path d="M9 9H16.2V39H9V9Z" fill="#fff" fill-opacity=".42"/>
          <path d="M31.8 13.2L39 20.4V39H31.8V13.2Z" fill="#fff" fill-opacity=".42"/>
          <path d="M9 9H16.8L39 39H31.2L9 9Z" fill="#fff"/>
          <path d="M31.8 9H39V16.2L31.8 9Z" fill="#34D399"/>
        </svg>
        <div>
          <div class="brand-name">N <span>Budget</span></div>
          <div class="brand-sub">Noir Budget · Rapport local hors ligne</div>
        </div>
      </div>
      <div class="doc-meta">
        <div class="doc-title">${escapeHtml(title)}</div>
        <div class="doc-period">${escapeHtml(periodLabel)}</div>
        <div class="doc-ref">Réf. ${escapeHtml(invoiceRef)} · Émis le ${escapeHtml(issueDate)}</div>
      </div>
    </header>

    ${
      ownerName || ownerContact
        ? `<div class="owner-band">
            <div>
              <div style="font-size:11px;color:#6E6E77;font-weight:600;text-transform:uppercase;">Titulaire</div>
              <div style="font-weight:600;margin-top:2px;">${escapeHtml(ownerName || '—')}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px;color:#6E6E77;font-weight:600;text-transform:uppercase;">Contact / Adresse</div>
              <div style="margin-top:2px;">${escapeHtml(ownerContact || '—')}</div>
            </div>
          </div>`
        : ''
    }

    <div class="kpis">
      <div class="kpi dark">
        <div class="kpi-label">Total dépensé</div>
        <div class="kpi-value">${escapeHtml(formatCurrency(totalAmount, currency))}</div>
        <div class="kpi-sub">${escapeHtml(periodLabel)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Opérations</div>
        <div class="kpi-value">${expenses.length}</div>
        <div class="kpi-sub">enregistrées</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(averageLabel)}</div>
        <div class="kpi-value">${escapeHtml(formatCurrency(averageAmount, currency))}</div>
        <div class="kpi-sub">estimation</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Poste principal</div>
        <div class="kpi-value" style="font-family:inherit;font-size:14px;">${escapeHtml(topCategoryLabel)}</div>
        <div class="kpi-sub mono">${escapeHtml(formatCurrency(topCategoryAmount, currency))}</div>
      </div>
    </div>

    ${monthlySection}

    <div class="grid-2">
      <section>
        <h2>Par catégorie</h2>
        <table>
          <thead><tr><th>Catégorie</th><th class="num">Part</th><th class="num">Montant</th></tr></thead>
          <tbody>
            ${categoryRows
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(r.label)}</td>
                <td class="num muted">${r.share.toFixed(1).replace('.', ',')}%</td>
                <td class="num mono strong nowrap">${escapeHtml(formatCurrency(r.amount, currency))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>
      <section>
        <h2>Par paiement</h2>
        <table>
          <thead><tr><th>Mode</th><th class="num">Part</th><th class="num">Montant</th></tr></thead>
          <tbody>
            ${paymentRows
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(r.label)}</td>
                <td class="num muted">${r.share.toFixed(1).replace('.', ',')}%</td>
                <td class="num mono strong nowrap">${escapeHtml(formatCurrency(r.amount, currency))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>
    </div>

    ${detailSection}

    <footer class="footer">
      <div>${escapeHtml(footerNote || 'Relevé récapitulatif généré localement sur votre appareil, sans cloud.')}</div>
      <div class="mono nowrap">N Budget · ${escapeHtml(getTodayKey())}</div>
    </footer>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `n-budget-${slugifyFilename(periodLabel) || getTodayKey()}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildMonthlyBreakdown(
  expenses: Expense[],
  months: number[],
  totalAmount: number
): ReportMonthRow[] {
  const byMonth = new Map<number, { count: number; amount: number }>();
  for (const e of expenses) {
    const m = parseDateKey(e.date).getMonth();
    const cur = byMonth.get(m) || { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += e.amount;
    byMonth.set(m, cur);
  }
  return months.map((monthIndex) => {
    const entry = byMonth.get(monthIndex) || { count: 0, amount: 0 };
    return {
      monthIndex,
      label: MONTH_NAMES_FR[monthIndex],
      count: entry.count,
      amount: entry.amount,
      share: totalAmount > 0 ? (entry.amount / totalAmount) * 100 : 0,
    };
  });
}
