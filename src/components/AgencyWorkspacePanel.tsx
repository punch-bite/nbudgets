import { FormEvent, ReactNode, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  FileSpreadsheet,
  HandCoins,
  Package,
  Pencil,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_COLOR_PALETTE,
  CURRENCIES,
  CurrencyCode,
  CustomCategory,
  getAllCategories,
  getCategoryMeta,
} from '../types/expense';
import {
  AgencyActivityItem,
  AgencyContribution,
  AgencyDriveFolder,
  AgencyExpense,
  AgencyManifest,
  AgencyMember,
  AgencyPooledBudget,
  AgencyPooledPeriod,
  AgencyProject,
  AgencyProjectStatus,
  AgencyProjectTask,
} from '../utils/googleDriveAgency';
import { formatCurrency, getTodayKey, parseAmountInput } from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { CategoryIcon } from './CategoryIcon';
import { SelectField } from './SelectField';

export type AgencySubTab = 'apercu' | 'projets' | 'budgets' | 'stock' | 'fichiers' | 'membres';

type ManifestPatch = Partial<
  Pick<AgencyManifest, 'projects' | 'pooledBudgets' | 'expenses' | 'budgets' | 'activity'>
>;

export interface AgencyStockQuickSummary {
  enabled: boolean;
  totalItems: number;
  totalValue: number;
  alertsCount: number;
  mode: 'read' | 'write';
}

interface AgencyWorkspacePanelProps {
  activeSubTab: AgencySubTab;
  agency: AgencyDriveFolder;
  members: AgencyMember[];
  currentUserEmail: string;
  currentUserName: string;
  fallbackCurrency: CurrencyCode;
  customCategories: CustomCategory[];
  canWrite: boolean;
  authExpired: boolean;
  onSaveManifestPatch: (patch: ManifestPatch, activityText: string) => Promise<boolean>;
  onExportCsv: () => void;
  onNavigateTab: (tab: AgencySubTab) => void;
  monthlyBudgetNode: ReactNode;
  stockNode: ReactNode;
  stockQuickSummary?: AgencyStockQuickSummary | null;
  filesNode: ReactNode;
  membersNode: ReactNode;
}

type DeleteTarget =
  | { kind: 'project'; project: AgencyProject }
  | { kind: 'pooled'; pooled: AgencyPooledBudget }
  | { kind: 'contribution'; pooled: AgencyPooledBudget; contribution: AgencyContribution }
  | { kind: 'expense'; expense: AgencyExpense };

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getStatusLabel(status: AgencyProjectStatus): string {
  if (status === 'termine') return 'Terminé';
  if (status === 'archive') return 'Archivé';
  return 'Actif';
}

function getStatusTextClass(status: AgencyProjectStatus): string {
  if (status === 'termine') return 'text-[#059669] dark:text-[#34D399]';
  if (status === 'archive') return 'text-[#71717A] dark:text-[#A1A1AA]';
  return 'nb-text-accent';
}

function getPeriodLabel(period: AgencyPooledPeriod): string {
  if (period === 'mensuel') return 'Mensuel';
  if (period === 'trimestriel') return 'Trimestriel';
  if (period === 'annuel') return 'Annuel';
  return 'Libre';
}

function formatDateFr(dateStr: string): string {
  if (!dateStr) return '';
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

function formatDateTimeFr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function shortActor(emailOrName: string): string {
  const at = emailOrName.indexOf('@');
  return at > 0 ? emailOrName.slice(0, at) : emailOrName;
}

export function AgencyWorkspacePanel({
  activeSubTab,
  agency,
  members,
  currentUserEmail,
  fallbackCurrency,
  customCategories,
  canWrite,
  authExpired,
  onSaveManifestPatch,
  onExportCsv,
  onNavigateTab,
  monthlyBudgetNode,
  stockNode,
  stockQuickSummary,
  filesNode,
  membersNode,
}: AgencyWorkspacePanelProps) {
  const agencyCurrency: CurrencyCode = agency.manifest.budgets?.currency || fallbackCurrency;
  const allCategories = useMemo(() => getAllCategories(customCategories), [customCategories]);

  const projects = useMemo(() => agency.manifest.projects || [], [agency.manifest.projects]);
  const pooledBudgets = useMemo(
    () => agency.manifest.pooledBudgets || [],
    [agency.manifest.pooledBudgets]
  );
  const agencyExpenses = useMemo(() => agency.manifest.expenses || [], [agency.manifest.expenses]);
  const activity = useMemo<AgencyActivityItem[]>(
    () => agency.manifest.activity || [],
    [agency.manifest.activity]
  );

  // Derived aggregates
  const spentByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of agencyExpenses) {
      if (exp.projectId) {
        map.set(exp.projectId, (map.get(exp.projectId) || 0) + exp.amount);
      }
    }
    return map;
  }, [agencyExpenses]);

  const spentByPool = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of agencyExpenses) {
      if (exp.pooledBudgetId) {
        map.set(exp.pooledBudgetId, (map.get(exp.pooledBudgetId) || 0) + exp.amount);
      }
    }
    return map;
  }, [agencyExpenses]);

  const projectNameMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects]
  );
  const poolNameMap = useMemo(
    () => new Map(pooledBudgets.map((pb) => [pb.id, pb.name])),
    [pooledBudgets]
  );

  const overviewStats = useMemo(() => {
    const activeProjects = projects.filter((p) => p.status === 'actif');
    const totalProjectBudget = activeProjects.reduce((acc, p) => acc + p.budgetLimit, 0);
    const totalPooledTarget = pooledBudgets.reduce((acc, pb) => acc + pb.targetAmount, 0);
    const totalPooledCollected = pooledBudgets.reduce(
      (acc, pb) => acc + pb.contributions.reduce((s, c) => s + c.amount, 0),
      0
    );
    const totalAgencySpent = agencyExpenses.reduce((acc, e) => acc + e.amount, 0);
    return {
      activeProjectsCount: activeProjects.length,
      totalProjectBudget,
      totalPooledTarget,
      totalPooledCollected,
      totalAgencySpent,
    };
  }, [projects, pooledBudgets, agencyExpenses]);

  // Filters & progressive disclosure toggles (collapsed by default for airy layout)
  const [projectFilter, setProjectFilter] = useState<'all' | AgencyProjectStatus>('all');
  const [expenseFilter, setExpenseFilter] = useState<'all' | 'project' | 'pooled' | 'general'>(
    'all'
  );
  const [expandedTasksProjectIds, setExpandedTasksProjectIds] = useState<Record<string, boolean>>(
    {}
  );
  const [taskDraftTitle, setTaskDraftTitle] = useState<Record<string, string>>({});
  const [taskDraftCost, setTaskDraftCost] = useState<Record<string, string>>({});
  const [expandedContributionsIds, setExpandedContributionsIds] = useState<
    Record<string, boolean>
  >({});

  // Project modal state
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<AgencyProject | null>(null);
  const [pName, setPName] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pBudgetLimit, setPBudgetLimit] = useState('');
  const [pStatus, setPStatus] = useState<AgencyProjectStatus>('actif');
  const [pColor, setPColor] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [pDeadline, setPDeadline] = useState('');
  const [pOwnerEmail, setPOwnerEmail] = useState('');
  const [pError, setPError] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);

  // Pooled budget modal state
  const [pooledModalOpen, setPooledModalOpen] = useState(false);
  const [editingPooled, setEditingPooled] = useState<AgencyPooledBudget | null>(null);
  const [pbName, setPbName] = useState('');
  const [pbDesc, setPbDesc] = useState('');
  const [pbTarget, setPbTarget] = useState('');
  const [pbCurrency, setPbCurrency] = useState<CurrencyCode>(agencyCurrency);
  const [pbPeriod, setPbPeriod] = useState<AgencyPooledPeriod>('mensuel');
  const [pbColor, setPbColor] = useState(CATEGORY_COLOR_PALETTE[2]);
  const [pbDeadline, setPbDeadline] = useState('');
  const [pbMembers, setPbMembers] = useState<string[]>([]);
  const [pbError, setPbError] = useState<string | null>(null);
  const [savingPooled, setSavingPooled] = useState(false);

  // Contribution modal state
  const [contributionPool, setContributionPool] = useState<AgencyPooledBudget | null>(null);
  const [cMemberEmail, setCMemberEmail] = useState('');
  const [cAmount, setCAmount] = useState('');
  const [cDate, setCDate] = useState(getTodayKey());
  const [cNote, setCNote] = useState('');
  const [cError, setCError] = useState<string | null>(null);
  const [savingContribution, setSavingContribution] = useState(false);

  // Agency expense modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<AgencyExpense | null>(null);
  const [eLabel, setELabel] = useState('');
  const [eAmount, setEAmount] = useState('');
  const [eCategory, setECategory] = useState<string>(allCategories[0]?.id || 'autre');
  const [eDate, setEDate] = useState(getTodayKey());
  const [ePaidBy, setEPaidBy] = useState('');
  const [eScope, setEScope] = useState<'general' | 'project' | 'pooled'>('general');
  const [eTargetId, setETargetId] = useState('');
  const [eNote, setENote] = useState('');
  const [eError, setEError] = useState<string | null>(null);
  const [savingExpense, setSavingExpense] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const memberEmailOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) set.add(m.email.toLowerCase());
    if (currentUserEmail) set.add(currentUserEmail.toLowerCase());
    return Array.from(set);
  }, [members, currentUserEmail]);

  const filteredProjects = useMemo(() => {
    const list =
      projectFilter === 'all' ? projects : projects.filter((p) => p.status === projectFilter);
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [projects, projectFilter]);

  const filteredExpenses = useMemo(() => {
    const list = agencyExpenses.filter((e) => {
      if (expenseFilter === 'project') return Boolean(e.projectId);
      if (expenseFilter === 'pooled') return Boolean(e.pooledBudgetId);
      if (expenseFilter === 'general') return !e.projectId && !e.pooledBudgetId;
      return true;
    });
    return [...list].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }, [agencyExpenses, expenseFilter]);

  const isDisabled = !canWrite || authExpired;

  // --- Modal Openers ---
  const openCreateProject = () => {
    setEditingProject(null);
    setPName('');
    setPDesc('');
    setPBudgetLimit('');
    setPStatus('actif');
    setPColor(CATEGORY_COLOR_PALETTE[projects.length % CATEGORY_COLOR_PALETTE.length]);
    setPDeadline('');
    setPOwnerEmail(currentUserEmail || members[0]?.email || '');
    setPError(null);
    setProjectModalOpen(true);
  };

  const openEditProject = (project: AgencyProject) => {
    setEditingProject(project);
    setPName(project.name);
    setPDesc(project.description || '');
    setPBudgetLimit(project.budgetLimit > 0 ? String(project.budgetLimit) : '');
    setPStatus(project.status);
    setPColor(project.color);
    setPDeadline(project.deadline || '');
    setPOwnerEmail(project.ownerEmail || '');
    setPError(null);
    setProjectModalOpen(true);
  };

  const openCreatePooled = () => {
    setEditingPooled(null);
    setPbName('');
    setPbDesc('');
    setPbTarget('');
    setPbCurrency(agencyCurrency);
    setPbPeriod('mensuel');
    setPbColor(CATEGORY_COLOR_PALETTE[(pooledBudgets.length + 2) % CATEGORY_COLOR_PALETTE.length]);
    setPbDeadline('');
    setPbMembers(memberEmailOptions);
    setPbError(null);
    setPooledModalOpen(true);
  };

  const openEditPooled = (pb: AgencyPooledBudget) => {
    setEditingPooled(pb);
    setPbName(pb.name);
    setPbDesc(pb.description || '');
    setPbTarget(pb.targetAmount > 0 ? String(pb.targetAmount) : '');
    setPbCurrency(pb.currency);
    setPbPeriod(pb.period);
    setPbColor(pb.color);
    setPbDeadline(pb.deadline || '');
    setPbMembers(pb.memberEmails);
    setPbError(null);
    setPooledModalOpen(true);
  };

  const openAddContribution = (pb: AgencyPooledBudget) => {
    setContributionPool(pb);
    setCMemberEmail(currentUserEmail || pb.memberEmails[0] || members[0]?.email || '');
    setCAmount('');
    setCDate(getTodayKey());
    setCNote('');
    setCError(null);
  };

  const openCreateExpense = (preset?: { projectId?: string; pooledBudgetId?: string }) => {
    setEditingExpense(null);
    setELabel('');
    setEAmount('');
    setECategory(allCategories[0]?.id || 'autre');
    setEDate(getTodayKey());
    setEPaidBy(currentUserEmail || members[0]?.email || '');
    if (preset?.projectId) {
      setEScope('project');
      setETargetId(preset.projectId);
    } else if (preset?.pooledBudgetId) {
      setEScope('pooled');
      setETargetId(preset.pooledBudgetId);
    } else {
      setEScope('general');
      setETargetId('');
    }
    setENote('');
    setEError(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: AgencyExpense) => {
    setEditingExpense(expense);
    setELabel(expense.label);
    setEAmount(String(expense.amount));
    setECategory(expense.category);
    setEDate(expense.date);
    setEPaidBy(expense.paidByEmail || '');
    if (expense.projectId) {
      setEScope('project');
      setETargetId(expense.projectId);
    } else if (expense.pooledBudgetId) {
      setEScope('pooled');
      setETargetId(expense.pooledBudgetId);
    } else {
      setEScope('general');
      setETargetId('');
    }
    setENote(expense.note || '');
    setEError(null);
    setExpenseModalOpen(true);
  };

  // --- Save Handlers ---
  const handleSaveProject = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = pName.trim();
    if (!cleanName) {
      setPError('Veuillez saisir un nom de projet.');
      return;
    }
    const parsedLimit = pBudgetLimit.trim() ? parseAmountInput(pBudgetLimit) : 0;
    if (Number.isNaN(parsedLimit) || parsedLimit < 0) {
      setPError('Plafond budgétaire invalide.');
      return;
    }
    setSavingProject(true);
    setPError(null);
    const nowIso = new Date().toISOString();
    let nextProjects: AgencyProject[];
    let activityMsg: string;
    if (editingProject) {
      nextProjects = projects.map((p) =>
        p.id === editingProject.id
          ? {
              ...p,
              name: cleanName,
              description: pDesc.trim() || undefined,
              budgetLimit: parsedLimit,
              status: pStatus,
              color: pColor,
              deadline: pDeadline || undefined,
              ownerEmail: pOwnerEmail || undefined,
              updatedAt: nowIso,
            }
          : p
      );
      activityMsg = `Projet « ${cleanName} » mis à jour`;
    } else {
      const created: AgencyProject = {
        id: makeId('proj'),
        name: cleanName,
        description: pDesc.trim() || undefined,
        budgetLimit: parsedLimit,
        status: pStatus,
        color: pColor,
        deadline: pDeadline || undefined,
        ownerEmail: pOwnerEmail || undefined,
        tasks: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextProjects = [created, ...projects];
      activityMsg = `Projet « ${cleanName} » créé`;
    }

    const ok = await onSaveManifestPatch({ projects: nextProjects }, activityMsg);
    setSavingProject(false);
    if (ok) {
      setProjectModalOpen(false);
      setEditingProject(null);
    }
  };

  const handleAddTask = async (project: AgencyProject) => {
    const title = (taskDraftTitle[project.id] || '').trim();
    if (!title) return;
    const rawCost = (taskDraftCost[project.id] || '').trim();
    const estimatedCost = rawCost ? parseAmountInput(rawCost) : undefined;
    if (estimatedCost !== undefined && (Number.isNaN(estimatedCost) || estimatedCost < 0)) {
      return;
    }
    const newTask: AgencyProjectTask = {
      id: makeId('task'),
      title,
      estimatedCost: estimatedCost && estimatedCost > 0 ? estimatedCost : undefined,
      done: false,
    };
    const nextProjects = projects.map((p) =>
      p.id === project.id
        ? { ...p, tasks: [...p.tasks, newTask], updatedAt: new Date().toISOString() }
        : p
    );
    const ok = await onSaveManifestPatch(
      { projects: nextProjects },
      `Tâche ajoutée à « ${project.name} »`
    );
    if (ok) {
      setTaskDraftTitle((prev) => ({ ...prev, [project.id]: '' }));
      setTaskDraftCost((prev) => ({ ...prev, [project.id]: '' }));
    }
  };

  const handleToggleTask = async (project: AgencyProject, taskId: string) => {
    const nextProjects = projects.map((p) =>
      p.id === project.id
        ? {
            ...p,
            tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
            updatedAt: new Date().toISOString(),
          }
        : p
    );
    await onSaveManifestPatch(
      { projects: nextProjects },
      `Avancement mis à jour sur « ${project.name} »`
    );
  };

  const handleDeleteTask = async (project: AgencyProject, taskId: string) => {
    const nextProjects = projects.map((p) =>
      p.id === project.id
        ? {
            ...p,
            tasks: p.tasks.filter((t) => t.id !== taskId),
            updatedAt: new Date().toISOString(),
          }
        : p
    );
    await onSaveManifestPatch(
      { projects: nextProjects },
      `Tâche retirée de « ${project.name} »`
    );
  };

  const handleSavePooled = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = pbName.trim();
    if (!cleanName) {
      setPbError('Veuillez saisir un nom de budget groupé.');
      return;
    }
    const parsedTarget = parseAmountInput(pbTarget);
    if (Number.isNaN(parsedTarget) || parsedTarget <= 0) {
      setPbError('Veuillez saisir un montant cible supérieur à zéro.');
      return;
    }
    setSavingPooled(true);
    setPbError(null);
    const nowIso = new Date().toISOString();
    let nextPooled: AgencyPooledBudget[];
    let activityMsg: string;
    if (editingPooled) {
      nextPooled = pooledBudgets.map((pb) =>
        pb.id === editingPooled.id
          ? {
              ...pb,
              name: cleanName,
              description: pbDesc.trim() || undefined,
              targetAmount: parsedTarget,
              currency: pbCurrency,
              period: pbPeriod,
              color: pbColor,
              deadline: pbDeadline || undefined,
              memberEmails: pbMembers,
              updatedAt: nowIso,
            }
          : pb
      );
      activityMsg = `Budget groupé « ${cleanName} » modifié`;
    } else {
      const created: AgencyPooledBudget = {
        id: makeId('pool'),
        name: cleanName,
        description: pbDesc.trim() || undefined,
        targetAmount: parsedTarget,
        currency: pbCurrency,
        period: pbPeriod,
        color: pbColor,
        deadline: pbDeadline || undefined,
        memberEmails: pbMembers.length > 0 ? pbMembers : memberEmailOptions,
        contributions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      nextPooled = [created, ...pooledBudgets];
      activityMsg = `Budget groupé « ${cleanName} » créé (${formatCurrency(parsedTarget, pbCurrency)})`;
    }

    const ok = await onSaveManifestPatch({ pooledBudgets: nextPooled }, activityMsg);
    setSavingPooled(false);
    if (ok) {
      setPooledModalOpen(false);
      setEditingPooled(null);
    }
  };

  const handleSaveContribution = async (e: FormEvent) => {
    e.preventDefault();
    if (!contributionPool) return;
    const cleanEmail = cMemberEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setCError('Sélectionnez le membre contributeur.');
      return;
    }
    const parsedAmount = parseAmountInput(cAmount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setCError('Montant de contribution invalide.');
      return;
    }
    setSavingContribution(true);
    setCError(null);
    const contrib: AgencyContribution = {
      id: makeId('contrib'),
      memberEmail: cleanEmail,
      amount: parsedAmount,
      date: cDate || getTodayKey(),
      note: cNote.trim() || undefined,
    };
    const nextPooled = pooledBudgets.map((pb) =>
      pb.id === contributionPool.id
        ? {
            ...pb,
            contributions: [contrib, ...pb.contributions],
            memberEmails: pb.memberEmails.includes(cleanEmail)
              ? pb.memberEmails
              : [...pb.memberEmails, cleanEmail],
            updatedAt: new Date().toISOString(),
          }
        : pb
    );
    const ok = await onSaveManifestPatch(
      { pooledBudgets: nextPooled },
      `Contribution de ${formatCurrency(parsedAmount, contributionPool.currency)} (${shortActor(cleanEmail)}) dans « ${contributionPool.name} »`
    );
    setSavingContribution(false);
    if (ok) {
      setContributionPool(null);
    }
  };

  const handleSaveExpense = async (e: FormEvent) => {
    e.preventDefault();
    const cleanLabel = eLabel.trim();
    if (!cleanLabel) {
      setEError('Veuillez saisir un libellé de dépense.');
      return;
    }
    const parsedAmount = parseAmountInput(eAmount);
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setEError('Montant invalide.');
      return;
    }
    if (eScope === 'project' && !eTargetId) {
      setEError('Sélectionnez un projet cible.');
      return;
    }
    if (eScope === 'pooled' && !eTargetId) {
      setEError('Sélectionnez un budget groupé cible.');
      return;
    }
    setSavingExpense(true);
    setEError(null);

    const projectId = eScope === 'project' ? eTargetId : undefined;
    const pooledBudgetId = eScope === 'pooled' ? eTargetId : undefined;
    const nowIso = new Date().toISOString();

    let nextExpenses: AgencyExpense[];
    let activityMsg: string;
    if (editingExpense) {
      nextExpenses = agencyExpenses.map((item) =>
        item.id === editingExpense.id
          ? {
              ...item,
              label: cleanLabel,
              amount: parsedAmount,
              category: eCategory,
              date: eDate || getTodayKey(),
              paidByEmail: ePaidBy || undefined,
              projectId,
              pooledBudgetId,
              note: eNote.trim() || undefined,
            }
          : item
      );
      activityMsg = `Dépense « ${cleanLabel} » modifiée (${formatCurrency(parsedAmount, agencyCurrency)})`;
    } else {
      const created: AgencyExpense = {
        id: makeId('aexp'),
        label: cleanLabel,
        amount: parsedAmount,
        category: eCategory,
        date: eDate || getTodayKey(),
        paidByEmail: ePaidBy || undefined,
        projectId,
        pooledBudgetId,
        note: eNote.trim() || undefined,
        createdAt: nowIso,
      };
      nextExpenses = [created, ...agencyExpenses];
      activityMsg = `Dépense « ${cleanLabel} » ajoutée (${formatCurrency(parsedAmount, agencyCurrency)})`;
    }

    const ok = await onSaveManifestPatch({ expenses: nextExpenses }, activityMsg);
    setSavingExpense(false);
    if (ok) {
      setExpenseModalOpen(false);
      setEditingExpense(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    let ok = false;
    if (deleteTarget.kind === 'project') {
      const nextProjects = projects.filter((p) => p.id !== deleteTarget.project.id);
      const nextExpenses = agencyExpenses.map((exp) =>
        exp.projectId === deleteTarget.project.id ? { ...exp, projectId: undefined } : exp
      );
      ok = await onSaveManifestPatch(
        { projects: nextProjects, expenses: nextExpenses },
        `Projet « ${deleteTarget.project.name} » supprimé`
      );
    } else if (deleteTarget.kind === 'pooled') {
      const nextPooled = pooledBudgets.filter((pb) => pb.id !== deleteTarget.pooled.id);
      const nextExpenses = agencyExpenses.map((exp) =>
        exp.pooledBudgetId === deleteTarget.pooled.id ? { ...exp, pooledBudgetId: undefined } : exp
      );
      ok = await onSaveManifestPatch(
        { pooledBudgets: nextPooled, expenses: nextExpenses },
        `Budget groupé « ${deleteTarget.pooled.name} » supprimé`
      );
    } else if (deleteTarget.kind === 'contribution') {
      const nextPooled = pooledBudgets.map((pb) =>
        pb.id === deleteTarget.pooled.id
          ? {
              ...pb,
              contributions: pb.contributions.filter(
                (c) => c.id !== deleteTarget.contribution.id
              ),
              updatedAt: new Date().toISOString(),
            }
          : pb
      );
      ok = await onSaveManifestPatch(
        { pooledBudgets: nextPooled },
        `Contribution de ${formatCurrency(deleteTarget.contribution.amount, deleteTarget.pooled.currency)} retirée de « ${deleteTarget.pooled.name} »`
      );
    } else if (deleteTarget.kind === 'expense') {
      const nextExpenses = agencyExpenses.filter((e) => e.id !== deleteTarget.expense.id);
      ok = await onSaveManifestPatch(
        { expenses: nextExpenses },
        `Dépense « ${deleteTarget.expense.label} » supprimée`
      );
    }
    setDeleting(false);
    if (ok) {
      setDeleteTarget(null);
    }
  };

  const togglePoolMember = (email: string) => {
    setPbMembers((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  };

  const renderExpenseRow = (exp: AgencyExpense) => {
    const meta = getCategoryMeta(exp.category, customCategories);
    const scopeLabel = exp.projectId
      ? projectNameMap.get(exp.projectId) || 'Projet'
      : exp.pooledBudgetId
        ? poolNameMap.get(exp.pooledBudgetId) || 'Budget groupé'
        : 'Général';
    return (
      <li
        key={exp.id}
        className="flex items-center justify-between gap-3 py-2.5 first:pt-2 last:pb-0"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F4F4F6] dark:bg-[#1E1E24]"
            style={{ color: meta.color }}
          >
            <CategoryIcon
              category={exp.category}
              customCategories={customCategories}
              className="h-3.5 w-3.5"
            />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
              {exp.label}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
              {formatDateFr(exp.date)} · {scopeLabel}
              {exp.paidByEmail ? ` · ${shortActor(exp.paidByEmail)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="font-mono text-[12.5px] font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
            {formatCurrency(exp.amount, agencyCurrency)}
          </span>
          {canWrite && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={authExpired}
                onClick={() => openEditExpense(exp)}
                aria-label={`Modifier ${exp.label}`}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#F4F4F6] hover:text-[#111113] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#222228] dark:hover:text-[#F4F4F5]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={authExpired}
                onClick={() => setDeleteTarget({ kind: 'expense', expense: exp })}
                aria-label={`Supprimer ${exp.label}`}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#2A1515] dark:hover:text-[#FCA5A5]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {/* APERÇU */}
      {activeSubTab === 'apercu' && (
        <div key="apercu" className="nb-subtab-enter space-y-5">
          {/* Single flat KPI strip divided by hairlines */}
          <div className="nb-card-enter nb-stagger-1 overflow-hidden rounded-md border border-black/[0.06] bg-white dark:border-white/[0.06] dark:bg-[#141418]">
            <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.06] dark:divide-white/[0.06] lg:grid-cols-4 lg:divide-y-0">
              <button
                type="button"
                onClick={() => onNavigateTab('budgets')}
                className="p-3.5 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#19191F]"
              >
                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Budget mensuel</p>
                <p className="mt-1 truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5] sm:text-[17.5px]">
                  {agency.manifest.budgets?.globalMonthly !== undefined
                    ? formatCurrency(agency.manifest.budgets.globalMonthly, agencyCurrency)
                    : '—'}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
                  {agency.manifest.budgets?.globalMonthly !== undefined
                    ? 'Plafond global'
                    : 'À définir'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('projets')}
                className="p-3.5 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#19191F]"
              >
                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Projets actifs</p>
                <p className="mt-1 font-mono text-[16px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5] sm:text-[17.5px]">
                  {overviewStats.activeProjectsCount}
                  <span className="ml-1 text-[12px] font-normal text-[#8E8E96]">
                    / {projects.length}
                  </span>
                </p>
                <p className="mt-0.5 truncate font-mono text-[10.5px] tabular-nums text-[#8E8E96]">
                  {formatCurrency(overviewStats.totalProjectBudget, agencyCurrency)} prévus
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('budgets')}
                className="p-3.5 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#19191F]"
              >
                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Budgets groupés</p>
                <p className="mt-1 truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5] sm:text-[17.5px]">
                  {formatCurrency(overviewStats.totalPooledCollected, agencyCurrency)}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10.5px] tabular-nums text-[#8E8E96]">
                  sur {formatCurrency(overviewStats.totalPooledTarget, agencyCurrency)}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('membres')}
                className="p-3.5 text-left transition-colors hover:bg-[#FAFAFC] dark:hover:bg-[#19191F]"
              >
                <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">Dépenses agence</p>
                <p className="mt-1 truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-[#111113] dark:text-[#F4F4F5] sm:text-[17.5px]">
                  {formatCurrency(overviewStats.totalAgencySpent, agencyCurrency)}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
                  {agencyExpenses.length} entrée{agencyExpenses.length > 1 ? 's' : ''} · {members.length} membre{members.length > 1 ? 's' : ''}
                </p>
              </button>
            </div>
          </div>

          {/* Calm single action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <p className="text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
              Enregistré sur Google Drive · Séparé de vos comptes personnels
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {canWrite && (
                <>
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => openCreateExpense()}
                    className="nb-btn-accent inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Nouvelle dépense</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={openCreateProject}
                    className="inline-flex h-8.5 items-center whitespace-nowrap rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24]"
                  >
                    Nouveau projet
                  </button>
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={openCreatePooled}
                    className="inline-flex h-8.5 items-center whitespace-nowrap rounded-md border border-black/[0.08] bg-white px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24]"
                  >
                    Budget groupé
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onExportCsv}
                className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium text-[#52525B] transition-colors hover:bg-black/[0.04] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-white/[0.06] dark:hover:text-[#F4F4F5]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Tableur</span>
              </button>
            </div>
          </div>

          {/* Direct bridge card to Stock microservice */}
          <button
            type="button"
            onClick={() => onNavigateTab('stock')}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-black/[0.06] bg-white px-4 py-3 text-left transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.06] dark:bg-[#141418] dark:hover:bg-[#19191F]"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="nb-bg-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-md">
                <Package className="nb-text-accent h-4 w-4" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Service Gestion de Stock
                </span>
                <span className="block truncate text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  {stockQuickSummary
                    ? stockQuickSummary.enabled
                      ? `${stockQuickSummary.totalItems} article${stockQuickSummary.totalItems > 1 ? 's' : ''} · ${formatCurrency(stockQuickSummary.totalValue, agencyCurrency)}${stockQuickSummary.alertsCount > 0 ? ` · ${stockQuickSummary.alertsCount} alerte${stockQuickSummary.alertsCount > 1 ? 's' : ''}` : ''}`
                      : 'Accès suspendu par l’administration'
                    : 'Consulter les articles, alertes, mouvements et factures partagés'}
                </span>
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              <span className="hidden sm:inline">Ouvrir</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Balanced 2-column split: Expenses & Activity */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            <section className="lg:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.06]">
                <h3 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Dépenses récentes
                </h3>
                {agencyExpenses.length > 0 && (
                  <div className="flex items-center gap-3.5 text-[11.5px]">
                    {(
                      [
                        ['all', 'Toutes'],
                        ['project', 'Projets'],
                        ['pooled', 'Groupées'],
                        ['general', 'Générales'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setExpenseFilter(val)}
                        className={`whitespace-nowrap transition-colors ${
                          expenseFilter === val
                            ? 'font-semibold text-[#111113] underline decoration-2 underline-offset-8 dark:text-[#F4F4F5]'
                            : 'text-[#71717A] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {filteredExpenses.length === 0 ? (
                <div className="py-8 text-center">
                  <Receipt className="mx-auto h-5 w-5 text-[#A1A1AA]" strokeWidth={1.6} />
                  <p className="mt-2.5 text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Aucune dépense enregistrée
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                    {canWrite
                      ? 'Ajoutez une première dépense pour alimenter vos projets et budgets groupés.'
                      : 'Les dépenses ajoutées par les éditeurs apparaîtront ici.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filteredExpenses.slice(0, 12).map(renderExpenseRow)}
                </ul>
              )}
            </section>

            <section>
              <div className="border-b border-black/[0.06] pb-2.5 dark:border-white/[0.06]">
                <h3 className="text-[13.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Activité récente
                </h3>
              </div>
              {activity.length === 0 ? (
                <p className="py-5 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                  Les actions de l’équipe s’afficheront ici.
                </p>
              ) : (
                <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {activity.slice(0, 8).map((item) => (
                    <li key={item.id} className="py-2.5 first:pt-2.5 last:pb-0">
                      <p className="text-[12px] leading-snug text-[#111113] dark:text-[#F4F4F5]">
                        {item.action}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#8E8E96]">
                        {shortActor(item.actor)} · {formatDateTimeFr(item.at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* PROJETS */}
      {activeSubTab === 'projets' && (
        <div key="projets" className="nb-subtab-enter space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-3 dark:border-white/[0.06]">
            <div className="space-y-1.5">
              <h3 className="text-[14.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Projets partagés
              </h3>
              {projects.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 text-[12.5px]">
                  {(
                    [
                      ['all', 'Tous'],
                      ['actif', 'Actifs'],
                      ['termine', 'Terminés'],
                      ['archive', 'Archivés'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setProjectFilter(val)}
                      className={`whitespace-nowrap transition-colors ${
                        projectFilter === val
                          ? 'font-semibold text-[#111113] underline decoration-2 underline-offset-8 dark:text-[#F4F4F5]'
                          : 'text-[#71717A] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {canWrite && (
              <button
                type="button"
                disabled={isDisabled}
                onClick={openCreateProject}
                className="nb-btn-accent inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Nouveau projet</span>
              </button>
            )}
          </div>

          {filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-black/[0.06] bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#16161A]">
              <p className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {projects.length === 0
                  ? 'Aucun projet d’agence'
                  : 'Aucun projet dans ce filtre'}
              </p>
              <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                Créez un projet avec un plafond, un responsable et des tâches partagées.
              </p>
              {canWrite && projects.length === 0 && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={openCreateProject}
                  className="nb-btn-accent mt-5 inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Créer un projet</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
              {filteredProjects.map((project) => {
                const spent = spentByProject.get(project.id) || 0;
                const pct =
                  project.budgetLimit > 0 ? Math.round((spent / project.budgetLimit) * 100) : 0;
                const barWidth = Math.min(Math.max(pct, 0), 100);
                const isOver = project.budgetLimit > 0 && spent > project.budgetLimit;
                const isWarn = !isOver && pct >= 80;
                const remaining = project.budgetLimit - spent;
                const doneTasks = project.tasks.filter((t) => t.done).length;
                const tasksOpen = expandedTasksProjectIds[project.id] ?? false;

                return (
                  <article
                    key={project.id}
                    className="nb-card-3d nb-card-enter nb-stagger-1 rounded-xl border border-black/[0.06] bg-white p-5 dark:border-white/[0.07] dark:bg-[#16161A] sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: project.color }}
                            aria-hidden="true"
                          />
                          <h4 className="truncate text-[15.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                            {project.name}
                          </h4>
                        </div>
                        <p className="mt-1 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                          <span className={`font-medium ${getStatusTextClass(project.status)}`}>
                            {getStatusLabel(project.status)}
                          </span>
                          {project.ownerEmail ? ` · ${shortActor(project.ownerEmail)}` : ''}
                          {project.deadline ? ` · Échéance ${formatDateFr(project.deadline)}` : ''}
                        </p>
                      </div>

                      {canWrite && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => openEditProject(project)}
                            aria-label={`Modifier ${project.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#F4F4F6] hover:text-[#111113] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#222228] dark:hover:text-[#F4F4F5]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => setDeleteTarget({ kind: 'project', project })}
                            aria-label={`Supprimer ${project.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#2A1515] dark:hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {project.description && (
                      <p className="mt-3 text-[12.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                        {project.description}
                      </p>
                    )}

                    {/* Direct budget figure + slim progress bar (zero nested box) */}
                    <div className="mt-5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
                        <span className="text-[15px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                          {formatCurrency(spent, agencyCurrency)}
                          {project.budgetLimit > 0 && (
                            <span className="ml-1.5 text-[12px] font-normal text-[#8E8E96]">
                              / {formatCurrency(project.budgetLimit, agencyCurrency)}
                            </span>
                          )}
                        </span>
                        {project.budgetLimit > 0 && (
                          <span
                            className={`text-[12px] font-medium ${
                              isOver
                                ? 'text-[#E11D48] dark:text-[#FB7185]'
                                : isWarn
                                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                                  : 'text-[#71717A] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {remaining >= 0
                              ? `Reste ${formatCurrency(remaining, agencyCurrency)}`
                              : `Dépassé de ${formatCurrency(Math.abs(remaining), agencyCurrency)}`}
                          </span>
                        )}
                      </div>
                      {project.budgetLimit > 0 && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOver
                                ? 'bg-[#E11D48]'
                                : isWarn
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#059669]'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Footer controls: progressive disclosure for tasks */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTasksProjectIds((prev) => ({
                            ...prev,
                            [project.id]: !tasksOpen,
                          }))
                        }
                        className="inline-flex h-9 items-center gap-1.5 text-[12.5px] font-medium text-[#52525B] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                      >
                        <span>
                          Tâches ({doneTasks}/{project.tasks.length})
                        </span>
                        {tasksOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {canWrite && (
                        <button
                          type="button"
                          disabled={isDisabled}
                          onClick={() => openCreateExpense({ projectId: project.id })}
                          className="nb-text-accent inline-flex h-9 items-center gap-1 whitespace-nowrap text-[12.5px] font-semibold hover:underline disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Dépense</span>
                        </button>
                      )}
                    </div>

                    {tasksOpen && (
                      <div className="mt-3 space-y-2 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]">
                        {project.tasks.length === 0 && (
                          <p className="text-[12px] text-[#8E8E96]">Aucune tâche ajoutée.</p>
                        )}
                        <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                          {project.tasks.map((task) => (
                            <li
                              key={task.id}
                              className="flex items-center justify-between gap-2 py-2 first:pt-0"
                            >
                              <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => void handleToggleTask(project, task.id)}
                                className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:opacity-60"
                              >
                                {task.done ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                                )}
                                <span
                                  className={`truncate text-[12.5px] ${
                                    task.done
                                      ? 'text-[#8E8E96] line-through'
                                      : 'text-[#111113] dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-2">
                                {task.estimatedCost !== undefined && task.estimatedCost > 0 && (
                                  <span className="font-mono text-[11.5px] tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                                    {formatCurrency(task.estimatedCost, agencyCurrency)}
                                  </span>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => void handleDeleteTask(project, task.id)}
                                    aria-label={`Supprimer ${task.title}`}
                                    className="text-[#A1A1AA] hover:text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>

                        {canWrite && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleAddTask(project);
                            }}
                            className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center"
                          >
                            <input
                              type="text"
                              value={taskDraftTitle[project.id] || ''}
                              onChange={(e) =>
                                setTaskDraftTitle((prev) => ({
                                  ...prev,
                                  [project.id]: e.target.value,
                                }))
                              }
                              placeholder="Ajouter une tâche…"
                              className="h-10 w-full rounded-md bg-[#F4F4F6] px-3 text-[12.5px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none focus:ring-2 focus:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] sm:min-w-0 sm:flex-1"
                            />
                            <div className="flex items-center gap-2 sm:shrink-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={taskDraftCost[project.id] || ''}
                                onChange={(e) =>
                                  setTaskDraftCost((prev) => ({
                                    ...prev,
                                    [project.id]: e.target.value,
                                  }))
                                }
                                placeholder="Coût est."
                                className="h-10 min-w-0 flex-1 rounded-md bg-[#F4F4F6] px-2.5 font-mono text-[12px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#8E8E96] focus:outline-none focus:ring-2 focus:ring-[#111113]/15 dark:bg-[#1F1F26] dark:text-[#F4F4F5] sm:w-28 sm:flex-none"
                              />
                              <button
                                type="submit"
                                disabled={isDisabled || !(taskDraftTitle[project.id] || '').trim()}
                                className="nb-btn-accent inline-flex h-10 shrink-0 items-center justify-center rounded-md px-3.5 text-[12px] font-semibold disabled:opacity-40"
                              >
                                Ajouter
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* BUDGETS (mensuel + groupés) */}
      {activeSubTab === 'budgets' && (
        <div key="budgets" className="nb-subtab-enter space-y-10">
          {monthlyBudgetNode}

          {/* Chapter 2: Budgets groupés */}
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
              <div>
                <h3 className="text-[16px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                  Budgets groupés
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  Cagnottes et enveloppes communes alimentées par les membres de l’agence.
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={openCreatePooled}
                  className="nb-btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Nouveau budget groupé</span>
                </button>
              )}
            </div>

            {pooledBudgets.length === 0 ? (
              <div className="rounded-xl border border-black/[0.06] bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#16161A]">
                <p className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Aucun budget groupé
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] text-[#71717A] dark:text-[#A1A1AA]">
                  Créez une enveloppe collective pour suivre les cotisations et dépenses partagées.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
                {pooledBudgets.map((pb) => {
                  const collected = pb.contributions.reduce((acc, c) => acc + c.amount, 0);
                  const spent = spentByPool.get(pb.id) || 0;
                  const balance = collected - spent;
                  const collectPct =
                    pb.targetAmount > 0 ? Math.round((collected / pb.targetAmount) * 100) : 0;
                  const spendDenom = Math.max(collected, pb.targetAmount);
                  const spendPct = spendDenom > 0 ? Math.round((spent / spendDenom) * 100) : 0;
                  const contribOpen = expandedContributionsIds[pb.id] ?? false;

                  return (
                    <article
                      key={pb.id}
                      className="nb-card-3d nb-card-enter nb-stagger-2 rounded-xl border border-black/[0.06] bg-white p-5 dark:border-white/[0.07] dark:bg-[#16161A] sm:p-6"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: pb.color }}
                              aria-hidden="true"
                            />
                            <h4 className="truncate text-[15.5px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                              {pb.name}
                            </h4>
                          </div>
                          <p className="mt-1 text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                            {getPeriodLabel(pb.period)}
                            {pb.deadline ? ` · Échéance ${formatDateFr(pb.deadline)}` : ''}
                            {pb.memberEmails.length > 0
                              ? ` · ${pb.memberEmails.length} participant${pb.memberEmails.length > 1 ? 's' : ''}`
                              : ''}
                          </p>
                        </div>
                        {canWrite && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => openEditPooled(pb)}
                              aria-label={`Modifier ${pb.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#F4F4F6] hover:text-[#111113] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#222228] dark:hover:text-[#F4F4F5]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => setDeleteTarget({ kind: 'pooled', pooled: pb })}
                              aria-label={`Supprimer ${pb.name}`}
                              className="flex h-9 w-9 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#2A1515] dark:hover:text-[#FCA5A5]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {pb.description && (
                        <p className="mt-3 text-[12.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                          {pb.description}
                        </p>
                      )}

                      {/* Unboxed 3-figure summary row */}
                      <div className="mt-5 grid grid-cols-3 gap-4 border-y border-black/[0.06] py-3.5 dark:border-white/[0.07]">
                        <div>
                          <span className="block text-[11px] text-[#8E8E96]">Collecté</span>
                          <span className="mt-0.5 block truncate font-mono text-[13.5px] font-bold tabular-nums text-[#059669] dark:text-[#34D399]">
                            {formatCurrency(collected, pb.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#8E8E96]">Dépensé</span>
                          <span className="mt-0.5 block truncate font-mono text-[13.5px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                            {formatCurrency(spent, pb.currency)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#8E8E96]">Solde</span>
                          <span
                            className={`mt-0.5 block truncate font-mono text-[13.5px] font-bold tabular-nums ${
                              balance < 0
                                ? 'text-[#E11D48] dark:text-[#FB7185]'
                                : 'text-[#111113] dark:text-[#F4F4F5]'
                            }`}
                          >
                            {formatCurrency(balance, pb.currency)}
                          </span>
                        </div>
                      </div>

                      {/* Slim dual bars */}
                      <div className="mt-4 space-y-2.5">
                        <div>
                          <div className="flex items-center justify-between text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                            <span>Collecte / {formatCurrency(pb.targetAmount, pb.currency)}</span>
                            <span className="font-mono font-medium tabular-nums text-[#059669] dark:text-[#34D399]">
                              {collectPct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
                            <div
                              className="h-full rounded-full bg-[#059669] transition-all duration-300"
                              style={{ width: `${Math.min(Math.max(collectPct, 0), 100)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11.5px] text-[#71717A] dark:text-[#A1A1AA]">
                            <span>Consommation</span>
                            <span className="font-mono font-medium tabular-nums">
                              {spendPct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                balance < 0
                                  ? 'bg-[#E11D48]'
                                  : spendPct >= 80
                                    ? 'bg-[#D97706]'
                                    : 'bg-[#2563EB]'
                              }`}
                              style={{ width: `${Math.min(Math.max(spendPct, 0), 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Footer row */}
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedContributionsIds((prev) => ({
                              ...prev,
                              [pb.id]: !contribOpen,
                            }))
                          }
                          className="inline-flex h-9 items-center gap-1.5 text-[12.5px] font-medium text-[#52525B] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                        >
                          <span>Contributions ({pb.contributions.length})</span>
                          {contribOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        {canWrite && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => openCreateExpense({ pooledBudgetId: pb.id })}
                              className="inline-flex h-9 items-center whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium text-[#52525B] transition-colors hover:bg-[#F4F4F6] hover:text-[#111113] disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#222228] dark:hover:text-[#F4F4F5]"
                            >
                              + Dépense
                            </button>
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => openAddContribution(pb)}
                              className="nb-btn-accent inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold disabled:opacity-40"
                            >
                              <HandCoins className="h-3.5 w-3.5" />
                              <span>Contribuer</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {contribOpen && (
                        <div className="mt-3 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
                          {pb.contributions.length === 0 ? (
                            <p className="text-[12px] text-[#8E8E96]">
                              Aucune contribution enregistrée.
                            </p>
                          ) : (
                            <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                              {pb.contributions.map((c) => (
                                <li
                                  key={c.id}
                                  className="flex items-center justify-between gap-2 py-2 text-[12.5px] first:pt-0 last:pb-0"
                                >
                                  <div className="min-w-0 truncate text-[#52525B] dark:text-[#A1A1AA]">
                                    <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                                      {shortActor(c.memberEmail)}
                                    </span>
                                    {' · '}
                                    {formatDateFr(c.date)}
                                    {c.note ? ` · ${c.note}` : ''}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className="font-mono font-semibold tabular-nums text-[#059669] dark:text-[#34D399]">
                                      +{formatCurrency(c.amount, pb.currency)}
                                    </span>
                                    {canWrite && (
                                      <button
                                        type="button"
                                        disabled={isDisabled}
                                        onClick={() =>
                                          setDeleteTarget({
                                            kind: 'contribution',
                                            pooled: pb,
                                            contribution: c,
                                          })
                                        }
                                        aria-label="Supprimer cette contribution"
                                        className="text-[#A1A1AA] hover:text-[#B91C1C]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* STOCK */}
      {activeSubTab === 'stock' && (
        <div key="stock" className="nb-subtab-enter">
          {stockNode}
        </div>
      )}

      {/* FICHIERS */}
      {activeSubTab === 'fichiers' && (
        <div key="fichiers" className="nb-subtab-enter">
          {filesNode}
        </div>
      )}

      {/* MEMBRES */}
      {activeSubTab === 'membres' && (
        <div key="membres" className="nb-subtab-enter">
          {membersNode}
        </div>
      )}

      {/* --- MODALS --- */}

      {/* Project Create/Edit Modal */}
      <BottomSheetModal
        open={projectModalOpen}
        onClose={() => {
          if (!savingProject) setProjectModalOpen(false);
        }}
        title={editingProject ? 'Modifier le projet d’agence' : 'Nouveau projet d’agence'}
      >
        <form onSubmit={(e) => void handleSaveProject(e)} className="space-y-4">
          <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
            Enregistré uniquement dans Google Drive pour cette agence (séparé de vos projets personnels).
          </p>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Nom du projet *
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Ex. Campagne lancement Q2"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Description (optionnelle)
            </span>
            <textarea
              rows={2}
              maxLength={240}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Objectif, livrables ou contexte"
              className="w-full rounded-md bg-[#F2F2F5] px-3 py-2 text-[12.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Plafond ({agencyCurrency})
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={pBudgetLimit}
                onChange={(e) => setPBudgetLimit(e.target.value)}
                placeholder="Ex. 1500"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Statut
              </span>
              <SelectField
                compact
                value={pStatus}
                onChange={(e) => setPStatus(e.target.value as AgencyProjectStatus)}
              >
                <option value="actif">Actif</option>
                <option value="termine">Terminé</option>
                <option value="archive">Archivé</option>
              </SelectField>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Échéance
              </span>
              <input
                type="date"
                value={pDeadline}
                onChange={(e) => setPDeadline(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Responsable
              </span>
              <SelectField
                compact
                value={pOwnerEmail}
                onChange={(e) => setPOwnerEmail(e.target.value)}
              >
                <option value="">Non assigné</option>
                {memberEmailOptions.map((email) => (
                  <option key={email} value={email}>
                    {shortActor(email)}
                  </option>
                ))}
              </SelectField>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Couleur
            </span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setPColor(hex)}
                  aria-label={`Couleur ${hex}`}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform ${
                    pColor === hex
                      ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {pColor === hex && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>

          {pError && (
            <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{pError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingProject}
              onClick={() => setProjectModalOpen(false)}
              className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingProject}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {savingProject ? 'Enregistrement…' : editingProject ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Pooled Budget Create/Edit Modal */}
      <BottomSheetModal
        open={pooledModalOpen}
        onClose={() => {
          if (!savingPooled) setPooledModalOpen(false);
        }}
        title={editingPooled ? 'Modifier le budget groupé' : 'Nouveau budget groupé'}
      >
        <form onSubmit={(e) => void handleSavePooled(e)} className="space-y-4">
          <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
            Enveloppe collective enregistrée uniquement dans le dossier Google Drive de l’agence.
          </p>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Nom de l’enveloppe *
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={pbName}
              onChange={(e) => setPbName(e.target.value)}
              placeholder="Ex. Fonds séminaire / Caisse matériel"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Description (optionnelle)
            </span>
            <input
              type="text"
              maxLength={200}
              value={pbDesc}
              onChange={(e) => setPbDesc(e.target.value)}
              placeholder="Usage prévu de la cagnotte commune"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Objectif *
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={pbTarget}
                onChange={(e) => setPbTarget(e.target.value)}
                placeholder="Ex. 2000"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Devise
              </span>
              <SelectField
                compact
                value={pbCurrency}
                onChange={(e) => setPbCurrency(e.target.value as CurrencyCode)}
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.code} ({cur.symbol})
                  </option>
                ))}
              </SelectField>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Période
              </span>
              <SelectField
                compact
                value={pbPeriod}
                onChange={(e) => setPbPeriod(e.target.value as AgencyPooledPeriod)}
              >
                <option value="mensuel">Mensuel</option>
                <option value="trimestriel">Trimestriel</option>
                <option value="annuel">Annuel</option>
                <option value="libre">Libre</option>
              </SelectField>
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Échéance
              </span>
              <input
                type="date"
                value={pbDeadline}
                onChange={(e) => setPbDeadline(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Membres participants
            </span>
            <div className="flex flex-wrap gap-1.5">
              {memberEmailOptions.map((email) => {
                const selected = pbMembers.includes(email);
                return (
                  <button
                    key={email}
                    type="button"
                    onClick={() => togglePoolMember(email)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors ${
                      selected
                        ? 'nb-btn-accent'
                        : 'bg-[#F2F2F5] text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                    <span>{shortActor(email)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Couleur
            </span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setPbColor(hex)}
                  aria-label={`Couleur ${hex}`}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform ${
                    pbColor === hex
                      ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {pbColor === hex && <Check className="h-3.5 w-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>

          {pbError && (
            <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{pbError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingPooled}
              onClick={() => setPooledModalOpen(false)}
              className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingPooled}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {savingPooled ? 'Enregistrement…' : editingPooled ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Contribution Modal */}
      <BottomSheetModal
        open={Boolean(contributionPool)}
        onClose={() => {
          if (!savingContribution) setContributionPool(null);
        }}
        title={
          contributionPool
            ? `Contribution · ${contributionPool.name}`
            : 'Ajouter une contribution'
        }
      >
        {contributionPool && (
          <form onSubmit={(e) => void handleSaveContribution(e)} className="space-y-4">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Membre contributeur *
              </span>
              <SelectField
                compact
                value={cMemberEmail}
                onChange={(e) => setCMemberEmail(e.target.value)}
              >
                {memberEmailOptions.map((email) => (
                  <option key={email} value={email}>
                    {email}
                  </option>
                ))}
              </SelectField>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Montant ({contributionPool.currency}) *
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={cAmount}
                  onChange={(e) => setCAmount(e.target.value)}
                  placeholder="Ex. 250"
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Date
                </span>
                <input
                  type="date"
                  value={cDate}
                  onChange={(e) => setCDate(e.target.value)}
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Note (optionnelle)
              </span>
              <input
                type="text"
                maxLength={140}
                value={cNote}
                onChange={(e) => setCNote(e.target.value)}
                placeholder="Ex. Virement part mars"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>

            {cError && (
              <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{cError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingContribution}
                onClick={() => setContributionPool(null)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingContribution}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {savingContribution ? 'Enregistrement…' : 'Ajouter'}
              </button>
            </div>
          </form>
        )}
      </BottomSheetModal>

      {/* Agency Expense Modal */}
      <BottomSheetModal
        open={expenseModalOpen}
        onClose={() => {
          if (!savingExpense) setExpenseModalOpen(false);
        }}
        title={editingExpense ? 'Modifier la dépense d’agence' : 'Nouvelle dépense d’agence'}
      >
        <form onSubmit={(e) => void handleSaveExpense(e)} className="space-y-4">
          <p className="text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
            Enregistrée uniquement dans l’agence (n’impacte pas vos dépenses personnelles).
          </p>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Libellé *
            </span>
            <input
              type="text"
              required
              maxLength={100}
              value={eLabel}
              onChange={(e) => setELabel(e.target.value)}
              placeholder="Ex. Impression brochures client"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Montant ({agencyCurrency}) *
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={eAmount}
                onChange={(e) => setEAmount(e.target.value)}
                placeholder="Ex. 120"
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Date
              </span>
              <input
                type="date"
                value={eDate}
                onChange={(e) => setEDate(e.target.value)}
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Catégorie
              </span>
              <SelectField
                compact
                value={eCategory}
                onChange={(e) => setECategory(e.target.value)}
              >
                {allCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </SelectField>
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Payé par
              </span>
              <SelectField
                compact
                value={ePaidBy}
                onChange={(e) => setEPaidBy(e.target.value)}
              >
                <option value="">Non précisé</option>
                {memberEmailOptions.map((email) => (
                  <option key={email} value={email}>
                    {shortActor(email)}
                  </option>
                ))}
              </SelectField>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Affectation
              </span>
              <SelectField
                compact
                value={eScope}
                onChange={(e) => {
                  const next = e.target.value as 'general' | 'project' | 'pooled';
                  setEScope(next);
                  if (next === 'project') setETargetId(projects[0]?.id || '');
                  else if (next === 'pooled') setETargetId(pooledBudgets[0]?.id || '');
                  else setETargetId('');
                }}
              >
                <option value="general">Frais généraux</option>
                <option value="project" disabled={projects.length === 0}>
                  Projet ({projects.length})
                </option>
                <option value="pooled" disabled={pooledBudgets.length === 0}>
                  Budget groupé ({pooledBudgets.length})
                </option>
              </SelectField>
            </label>

            {eScope === 'project' && (
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Projet
                </span>
                <SelectField
                  compact
                  value={eTargetId}
                  onChange={(e) => setETargetId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectField>
              </label>
            )}

            {eScope === 'pooled' && (
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                  Budget groupé
                </span>
                <SelectField
                  compact
                  value={eTargetId}
                  onChange={(e) => setETargetId(e.target.value)}
                >
                  {pooledBudgets.map((pb) => (
                    <option key={pb.id} value={pb.id}>
                      {pb.name}
                    </option>
                  ))}
                </SelectField>
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Note (optionnelle)
            </span>
            <input
              type="text"
              maxLength={160}
              value={eNote}
              onChange={(e) => setENote(e.target.value)}
              placeholder="Référence facture ou détail"
              className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 text-[12.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
            />
          </label>

          {eError && (
            <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{eError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingExpense}
              onClick={() => setExpenseModalOpen(false)}
              className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingExpense}
              className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
            >
              {savingExpense ? 'Enregistrement…' : editingExpense ? 'Enregistrer' : 'Ajouter'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Delete confirmation modal */}
      <BottomSheetModal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Confirmer la suppression"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {deleteTarget.kind === 'project' &&
                `Supprimer définitivement le projet « ${deleteTarget.project.name} » et ses tâches ? Les dépenses associées seront conservées en frais généraux.`}
              {deleteTarget.kind === 'pooled' &&
                `Supprimer le budget groupé « ${deleteTarget.pooled.name} » et son historique de contributions ? Les dépenses liées seront conservées en frais généraux.`}
              {deleteTarget.kind === 'contribution' &&
                `Retirer la contribution de ${formatCurrency(deleteTarget.contribution.amount, deleteTarget.pooled.currency)} (${shortActor(deleteTarget.contribution.memberEmail)}) du budget groupé « ${deleteTarget.pooled.name} » ?`}
              {deleteTarget.kind === 'expense' &&
                `Supprimer définitivement la dépense d’agence « ${deleteTarget.expense.label} » (${formatCurrency(deleteTarget.expense.amount, agencyCurrency)}) ?`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-10 rounded-md bg-[#DC2626] px-4 text-[12.5px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
              >
                {deleting ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>
    </div>
  );
}
