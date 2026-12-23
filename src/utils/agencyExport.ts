import { AgencyDriveFolder } from './googleDriveAgency';
import { CURRENCY_MAP, CurrencyCode, getCategoryMeta, CustomCategory } from '../types/expense';

function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'agence'
  );
}

export function exportAgencyReportCsv(
  agency: AgencyDriveFolder,
  fallbackCurrency: CurrencyCode,
  customCategories: CustomCategory[] = []
): void {
  const m = agency.manifest;
  const currency: CurrencyCode = m.budgets?.currency || fallbackCurrency;
  const decimals = CURRENCY_MAP[currency]?.decimals ?? 2;
  const fmt = (val: number) => val.toFixed(decimals).replace('.', ',');

  const lines: string[] = [];
  lines.push(['Section', 'Nom / Libellé', 'Détail / Catégorie', 'Membre', 'Date', 'Statut', `Montant (${currency})`].join(';'));

  // Projects
  const projSpent = new Map<string, number>();
  const poolSpent = new Map<string, number>();
  for (const exp of m.expenses || []) {
    if (exp.projectId) {
      projSpent.set(exp.projectId, (projSpent.get(exp.projectId) || 0) + exp.amount);
    }
    if (exp.pooledBudgetId) {
      poolSpent.set(exp.pooledBudgetId, (poolSpent.get(exp.pooledBudgetId) || 0) + exp.amount);
    }
  }

  for (const p of m.projects || []) {
    lines.push(
      [
        'Projet (plafond)',
        escapeCsvCell(p.name),
        escapeCsvCell(p.description || ''),
        escapeCsvCell(p.ownerEmail || ''),
        p.deadline || '',
        p.status,
        fmt(p.budgetLimit),
      ].join(';')
    );
    lines.push(
      [
        'Projet (dépensé)',
        escapeCsvCell(p.name),
        escapeCsvCell(`${p.tasks.filter((t) => t.done).length}/${p.tasks.length} tâches`),
        escapeCsvCell(p.ownerEmail || ''),
        p.deadline || '',
        p.status,
        fmt(projSpent.get(p.id) || 0),
      ].join(';')
    );
  }

  // Pooled budgets
  for (const pb of m.pooledBudgets || []) {
    const collected = pb.contributions.reduce((acc, c) => acc + c.amount, 0);
    const spent = poolSpent.get(pb.id) || 0;
    lines.push(
      [
        'Budget groupé (objectif)',
        escapeCsvCell(pb.name),
        escapeCsvCell(pb.period),
        escapeCsvCell(`${pb.contributions.length} contributions`),
        pb.deadline || '',
        `${fmt(collected)} collecté / ${fmt(spent)} dépensé`,
        fmt(pb.targetAmount),
      ].join(';')
    );
    for (const c of pb.contributions) {
      lines.push(
        [
          'Contribution',
          escapeCsvCell(pb.name),
          escapeCsvCell(c.note || ''),
          escapeCsvCell(c.memberEmail),
          c.date,
          'versé',
          fmt(c.amount),
        ].join(';')
      );
    }
  }

  // Shared agency expenses
  const projectMap = new Map((m.projects || []).map((p) => [p.id, p.name]));
  const poolMap = new Map((m.pooledBudgets || []).map((pb) => [pb.id, pb.name]));
  for (const e of m.expenses || []) {
    const catLabel = getCategoryMeta(e.category, customCategories).label;
    const scope = e.projectId
      ? `Projet: ${projectMap.get(e.projectId) || e.projectId}`
      : e.pooledBudgetId
        ? `Budget groupé: ${poolMap.get(e.pooledBudgetId) || e.pooledBudgetId}`
        : 'Général';
    lines.push(
      [
        'Dépense agence',
        escapeCsvCell(e.label),
        escapeCsvCell(`${catLabel} · ${scope}`),
        escapeCsvCell(e.paidByEmail || ''),
        e.date,
        escapeCsvCell(e.note || ''),
        fmt(e.amount),
      ].join(';')
    );
  }

  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `n-budget-agence-${slugify(m.name)}-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
