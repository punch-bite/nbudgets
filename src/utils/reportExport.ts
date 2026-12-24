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
  incomeTotal?: number;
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
    incomeTotal = 0,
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
      <section class="block block-avoid">
        <h2>Ventilation mensuelle</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mois</th>
                <th style="width:130px;">Proportion</th>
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
                  <td class="strong">${escapeHtml(r.label)}</td>
                  <td>
                    <div class="bar-track">
                      <div class="bar-fill" style="width:${Math.min(100, r.share).toFixed(1)}%;"></div>
                    </div>
                  </td>
                  <td class="num mono muted">${r.count}</td>
                  <td class="num mono muted">${r.share.toFixed(1).replace('.', ',')}%</td>
                  <td class="num mono strong nowrap">${escapeHtml(formatCurrency(r.amount, currency))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>`
      : '';

  const detailSection =
    includeDetails && expenses.length > 0
      ? `
      <section class="block">
        <h2>Détail des opérations (${expenses.length})</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:13%;">Date</th>
                <th style="width:40%;">Libellé</th>
                <th style="width:17%;">Catégorie</th>
                <th style="width:14%;">Paiement</th>
                <th class="num" style="width:16%;">Montant</th>
              </tr>
            </thead>
            <tbody>
              ${expenses
                .map(
                  (item) => `
                <tr>
                  <td class="mono muted nowrap">${escapeHtml(formatDateCompact(item.date))}</td>
                  <td class="wrap-cell"><span class="strong">${escapeHtml(item.label)}</span>${item.note ? `<div class="note">${escapeHtml(item.note)}</div>` : ''}</td>
                  <td class="muted nowrap">${escapeHtml(getCategoryMeta(item.category, customCategories).shortLabel)}</td>
                  <td class="muted nowrap">${escapeHtml(PAYMENT_METHOD_MAP[item.paymentMethod]?.label || item.paymentMethod)}</td>
                  <td class="num mono strong nowrap">${escapeHtml(formatCurrency(item.amount, currency))}</td>
                </tr>`
                )
                .join('')}
              <tr class="total-row">
                <td colspan="4">Total général (${escapeHtml(periodLabel)})</td>
                <td class="num mono nowrap">${escapeHtml(formatCurrency(totalAmount, currency))}</td>
              </tr>
            </tbody>
          </table>
        </div>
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
      font-variant-numeric: tabular-nums;
      -webkit-font-smoothing: antialiased;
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
      padding-bottom: 18px;
      border-bottom: 1px solid #ECECF1;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand-name { font-size: 19px; font-weight: 700; letter-spacing: -0.03em; }
    .brand-name span { color: #6E6E77; font-weight: 500; }
    .brand-sub { font-size: 11.5px; color: #6E6E77; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 16.5px; font-weight: 700; letter-spacing: -0.02em; }
    .doc-period { font-size: 12.5px; color: #059669; font-weight: 600; margin-top: 2px; }
    .doc-ref { font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-size: 11px; color: #6E6E77; margin-top: 5px; }
    .owner-band {
      margin-top: 16px;
      padding: 12px 14px;
      background: #F7F7FA;
      border: 1px solid #ECECF2;
      border-radius: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      font-size: 12px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-top: 18px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .kpi {
      background: #F7F7FA;
      border: 1px solid #E5E5ED;
      border-radius: 6px;
      padding: 13px;
    }
    .kpi.dark { background: #111113; color: #FFFFFF; border-color: #111113; }
    .kpi.green { background: #E7F4ED; border-color: #CFE6D9; }
    .kpi.amber { background: #F6EFE6; border-color: #E7DAC8; }
    .kpi-label { font-size: 10px; color: #6E6E77; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi.dark .kpi-label { color: rgba(255,255,255,0.64); }
    .kpi.green .kpi-label { color: #1E563B; }
    .kpi.amber .kpi-label { color: #6E491E; }
    .kpi-value { margin-top: 5px; font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-size: 15.5px; font-weight: 700; }
    .kpi.green .kpi-value { color: #0D2E1E; }
    .kpi.amber .kpi-value { color: #2F1E0A; font-family: inherit; font-size: 13.5px; }
    .kpi-sub { margin-top: 2px; font-size: 10.5px; color: #6E6E77; }
    .kpi.dark .kpi-sub { color: rgba(255,255,255,0.58); }
    .kpi.green .kpi-sub { color: #1E563B; opacity: 0.85; }
    .kpi.amber .kpi-sub { color: #6E491E; }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-top: 22px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .block { margin-top: 22px; }
    .block-avoid { break-inside: avoid; page-break-inside: avoid; }
    h2 {
      font-size: 12.5px;
      font-weight: 700;
      margin: 0 0 8px;
      letter-spacing: -0.01em;
      color: #111113;
      break-after: avoid;
      page-break-after: avoid;
    }
    .table-wrap {
      border: 1px solid #ECECF2;
      border-radius: 6px;
      background: #FFFFFF;
    }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      text-align: left;
      padding: 8px 10px;
      background: #F2F2F5;
      color: #6E6E77;
      font-size: 10.5px;
      font-weight: 600;
      border-bottom: 1px solid #DCDCE4;
    }
    td { padding: 7.5px 10px; border-bottom: 1px solid #F0F0F5; vertical-align: top; }
    tbody tr:nth-child(odd) td { background: #FAFAFC; }
    tbody tr:nth-child(even) td { background: #FFFFFF; }
    tr.total-row td {
      background: #111113 !important;
      color: #FFFFFF !important;
      font-weight: 700;
      border-bottom: none;
      padding: 9.5px 10px;
    }
    .bar-track {
      width: 100%;
      height: 6px;
      border-radius: 999px;
      background: #E5E5EB;
      overflow: hidden;
      margin-top: 5px;
    }
    .bar-fill {
      height: 100%;
      border-radius: 999px;
      background: #111113;
    }
    .cat-dot {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 999px;
      margin-right: 6px;
      vertical-align: middle;
    }
    .num { text-align: right; }
    .mono { font-family: "IBM Plex Mono", ui-monospace, Menlo, monospace; font-variant-numeric: tabular-nums; }
    .strong { font-weight: 600; }
    .muted { color: #6E6E77; }
    .nowrap { white-space: nowrap; }
    .wrap-cell { word-break: break-word; }
    .note { font-size: 10.5px; color: #6E6E77; margin-top: 2px; }
    .footer {
      margin-top: 24px;
      padding: 12px 14px;
      background: #F7F7FA;
      border: 1px solid #ECECF2;
      border-radius: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      font-size: 10.5px;
      color: #6E6E77;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    @media print {
      @page {
        size: A4 portrait;
        margin: 12mm 13mm 14mm 13mm;

        @bottom-left {
          content: "N Budget · Noir Budget";
          font-family: "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
          font-size: 7.5pt;
          color: #6E6E77;
        }

        @bottom-right {
          content: "Page " counter(page) " / " counter(pages);
          font-family: "IBM Plex Mono", ui-monospace, monospace;
          font-size: 7.5pt;
          color: #6E6E77;
        }
      }

      *, *::before, *::after {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      body {
        background: #FFFFFF;
        padding: 0;
        font-size: 9.5pt;
        line-height: 1.42;
      }
      .sheet {
        box-shadow: none;
        padding: 0;
        max-width: none;
        border-radius: 0;
      }
      .kpis { grid-template-columns: repeat(4, 1fr) !important; gap: 3mm !important; }
      .grid-2 { grid-template-columns: 1fr 1fr !important; gap: 5mm !important; }
      .header { flex-direction: row !important; }
      .doc-meta { text-align: right !important; }
      p, td, th { orphans: 3; widows: 3; }
    }
    @media screen and (max-width: 640px) {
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
        <svg width="40" height="40" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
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
        <div class="doc-ref">Réf. ${escapeHtml(invoiceRef)} · Émis le ${escapeHtml(issueDate)} · ${escapeHtml(currency)}</div>
      </div>
    </header>

    ${
      ownerName || ownerContact
        ? `<div class="owner-band">
            <div>
              <div style="font-size:10px;color:#6E6E77;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;">Titulaire</div>
              <div style="font-weight:600;margin-top:2px;">${escapeHtml(ownerName || '—')}</div>
            </div>
            ${
              ownerContact
                ? `<div style="text-align:right;">
                    <div style="font-size:10px;color:#6E6E77;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;">Contact / Adresse</div>
                    <div style="margin-top:2px;">${escapeHtml(ownerContact)}</div>
                  </div>`
                : ''
            }
          </div>`
        : ''
    }

    <div class="kpis">
      <div class="kpi dark">
        <div class="kpi-label">Total dépensé</div>
        <div class="kpi-value">${escapeHtml(formatCurrency(totalAmount, currency))}</div>
        <div class="kpi-sub">${escapeHtml(periodLabel)}</div>
      </div>
      <div class="kpi green">
        <div class="kpi-label">${incomeTotal > 0 ? 'Revenus' : 'Opérations'}</div>
        <div class="kpi-value">${
          incomeTotal > 0 ? `+${escapeHtml(formatCurrency(incomeTotal, currency))}` : expenses.length
        }</div>
        <div class="kpi-sub">${
          incomeTotal > 0
            ? `Solde : ${escapeHtml(formatCurrency(incomeTotal - totalAmount, currency, true))}`
            : 'enregistrées'
        }</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(averageLabel)}</div>
        <div class="kpi-value">${escapeHtml(formatCurrency(averageAmount, currency))}</div>
        <div class="kpi-sub">moyenne période</div>
      </div>
      <div class="kpi amber">
        <div class="kpi-label">Poste principal</div>
        <div class="kpi-value">${escapeHtml(topCategoryLabel)}</div>
        <div class="kpi-sub mono">${escapeHtml(formatCurrency(topCategoryAmount, currency))}</div>
      </div>
    </div>

    ${monthlySection}

    <div class="grid-2">
      <section>
        <h2>Par catégorie</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Catégorie</th><th class="num">Part</th><th class="num">Montant</th></tr></thead>
            <tbody>
              ${categoryRows
                .map(
                  (r) => `
                <tr>
                  <td><span class="cat-dot" style="background:${escapeHtml(r.color)};"></span>${escapeHtml(r.label)}</td>
                  <td class="num mono muted nowrap">${r.share.toFixed(1).replace('.', ',')}%</td>
                  <td class="num mono strong nowrap">${escapeHtml(formatCurrency(r.amount, currency))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>Par mode de paiement</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Mode</th><th class="num">Part</th><th class="num">Montant</th></tr></thead>
            <tbody>
              ${paymentRows
                .map(
                  (r) => `
                <tr>
                  <td>${escapeHtml(r.label)}</td>
                  <td class="num mono muted nowrap">${r.share.toFixed(1).replace('.', ',')}%</td>
                  <td class="num mono strong nowrap">${escapeHtml(formatCurrency(r.amount, currency))}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>

    ${detailSection}

    <footer class="footer">
      <div>${escapeHtml(footerNote || 'Document généré localement hors ligne par N Budget — Noir Budget.')}</div>
      <div class="mono nowrap">${escapeHtml(invoiceRef)} · ${escapeHtml(issueDate)}</div>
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
