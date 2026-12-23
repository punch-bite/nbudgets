import { FormEvent, ReactNode, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  FileSpreadsheet,
  FolderKanban,
  HandCoins,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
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

export type AgencySubTab = 'apercu' | 'projets' | 'budgets' | 'fichiers' | 'membres';

type ManifestPatch = Partial<
  Pick<AgencyManifest, 'projects' | 'pooledBudgets' | 'expenses' | 'budgets' | 'activity'>
>;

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

function getStatusBadgeClass(status: AgencyProjectStatus): string {
  if (status === 'termine') {
    return 'bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]';
  }
  if (status === 'archive') {
    return 'bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#222228] dark:text-[#A1A1AA]';
  }
  return 'nb-bg-accent-soft nb-text-accent';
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

  // Filters & UI toggles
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
    return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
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
      ? `Projet · ${projectNameMap.get(exp.projectId) || 'Projet'}`
      : exp.pooledBudgetId
        ? `Groupé · ${poolNameMap.get(exp.pooledBudgetId) || 'Budget groupé'}`
        : 'Général';
    return (
      <li
        key={exp.id}
        className="flex flex-col gap-2.5 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F2F2F5] dark:bg-[#222228]"
            style={{ color: meta.color }}
          >
            <CategoryIcon
              category={exp.category}
              customCategories={customCategories}
              className="h-4 w-4"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
              {exp.label}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
              {formatDateFr(exp.date)} · {scopeLabel}
              {exp.paidByEmail ? ` · ${shortActor(exp.paidByEmail)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="font-mono text-[13px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
            {formatCurrency(exp.amount, agencyCurrency)}
          </span>
          {canWrite && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={authExpired}
                onClick={() => openEditExpense(exp)}
                aria-label={`Modifier ${exp.label}`}
                className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] disabled:opacity-50 dark:bg-[#222228] dark:text-[#A1A1AA] dark:hover:bg-[#2C2C34] dark:hover:text-[#F4F4F5]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={authExpired}
                onClick={() => setDeleteTarget({ kind: 'expense', expense: exp })}
                aria-label={`Supprimer ${exp.label}`}
                className="flex h-8 w-8 items-center justify-center rounded bg-[#FEF2F2] text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] disabled:opacity-50 dark:bg-[#2A1515] dark:text-[#FCA5A5] dark:hover:bg-[#3B1B1B]"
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
    <div className="space-y-4">
      {/* APERÇU */}
      {activeSubTab === 'apercu' && (
        <>
          {/* Isolation & quick actions banner */}
          <div className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#E7F4ED] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    Espace agence isolé
                  </p>
                  <p className="text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    Projets, budgets groupés et dépenses d’agence vivent uniquement dans Google Drive sans modifier vos comptes personnels.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canWrite && (
                  <>
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={openCreateProject}
                      className="nb-btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold disabled:opacity-50"
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      <span>Nouveau projet</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={openCreatePooled}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:opacity-50 dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                    >
                      <PiggyBank className="h-3.5 w-3.5" />
                      <span>Budget groupé</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDisabled}
                      onClick={() => openCreateExpense()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#E7E7EC] disabled:opacity-50 dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>Dépense</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#F2F2F5] px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => onNavigateTab('budgets')}
              className="rounded-lg bg-white p-4 text-left shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:hover:bg-[#1B1B21]"
            >
              <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
                  Budget mensuel
                </span>
                <Wallet className="h-4 w-4 shrink-0" />
              </div>
              <p className="mt-2 truncate font-mono text-[16px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                {agency.manifest.budgets?.globalMonthly !== undefined
                  ? formatCurrency(agency.manifest.budgets.globalMonthly, agencyCurrency)
                  : 'Non défini'}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Plafond global agence
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('projets')}
              className="rounded-lg bg-white p-4 text-left shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:hover:bg-[#1B1B21]"
            >
              <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
                  Projets actifs
                </span>
                <FolderKanban className="h-4 w-4 shrink-0" />
              </div>
              <p className="mt-2 font-mono text-[16px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                {overviewStats.activeProjectsCount}
                <span className="ml-1.5 text-[11.5px] font-normal text-[#6E6E77] dark:text-[#A1A1AA]">
                  / {projects.length}
                </span>
              </p>
              <p className="mt-1 truncate font-mono text-[11px] tabular-nums text-[#6E6E77] dark:text-[#A1A1AA]">
                {formatCurrency(overviewStats.totalProjectBudget, agencyCurrency)} engagés
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('budgets')}
              className="rounded-lg bg-white p-4 text-left shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:hover:bg-[#1B1B21]"
            >
              <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
                  Budgets groupés
                </span>
                <PiggyBank className="h-4 w-4 shrink-0" />
              </div>
              <p className="mt-2 truncate font-mono text-[16px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                {formatCurrency(overviewStats.totalPooledCollected, agencyCurrency)}
              </p>
              <p className="mt-1 truncate font-mono text-[11px] tabular-nums text-[#6E6E77] dark:text-[#A1A1AA]">
                Obj. {formatCurrency(overviewStats.totalPooledTarget, agencyCurrency)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('membres')}
              className="rounded-lg bg-white p-4 text-left shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:hover:bg-[#1B1B21]"
            >
              <div className="flex items-center justify-between gap-2 text-[#6E6E77] dark:text-[#A1A1AA]">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
                  Dépenses / Membres
                </span>
                <Users className="h-4 w-4 shrink-0" />
              </div>
              <p className="mt-2 truncate font-mono text-[16px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                {formatCurrency(overviewStats.totalAgencySpent, agencyCurrency)}
              </p>
              <p className="mt-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                {agencyExpenses.length} dépense{agencyExpenses.length > 1 ? 's' : ''} · {members.length} membre{members.length > 1 ? 's' : ''}
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Shared Agency Expenses */}
            <div className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    Dépenses d’agence partagées ({agencyExpenses.length})
                  </h3>
                  <p className="text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    Rattachées à un projet, un budget groupé ou aux frais généraux.
                  </p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => openCreateExpense()}
                    className="nb-btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[11.5px] font-semibold disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Ajouter</span>
                  </button>
                )}
              </div>

              {agencyExpenses.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', 'Toutes'],
                      ['project', 'Projets'],
                      ['pooled', 'Budgets groupés'],
                      ['general', 'Générales'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setExpenseFilter(val)}
                      className={`h-7 rounded px-2.5 text-[11px] font-semibold transition-colors ${
                        expenseFilter === val
                          ? 'nb-btn-accent'
                          : 'bg-[#F2F2F5] text-[#52525B] hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#A1A1AA] dark:hover:bg-[#2C2C34]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {filteredExpenses.length === 0 ? (
                <div className="mt-4 rounded-lg bg-[#F7F7FA] px-4 py-6 text-center dark:bg-[#1D1D23]">
                  <Receipt className="mx-auto h-6 w-6 text-[#A1A1AA]" strokeWidth={1.7} />
                  <p className="mt-2 text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Aucune dépense d’agence enregistrée
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    {canWrite
                      ? 'Enregistrez une dépense partagée pour suivre automatiquement vos projets et pots communs.'
                      : 'Les dépenses ajoutées par les éditeurs apparaîtront ici.'}
                  </p>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filteredExpenses.slice(0, 12).map(renderExpenseRow)}
                </ul>
              )}
            </div>

            {/* Activity journal */}
            <div className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5">
              <div className="flex items-center gap-2">
                <Clock className="nb-text-accent h-4 w-4" />
                <h3 className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  Activité récente
                </h3>
              </div>
              {activity.length === 0 ? (
                <p className="mt-3 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Les actions de l’équipe (projets, contributions, dépenses) s’afficheront ici.
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {activity.slice(0, 10).map((item) => (
                    <li
                      key={item.id}
                      className="rounded-md bg-[#F7F7FA] px-3 py-2 text-[11.5px] dark:bg-[#1D1D23]"
                    >
                      <p className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                        {item.action}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        {shortActor(item.actor)} · {formatDateTimeFr(item.at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {/* PROJETS */}
      {activeSubTab === 'projets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5">
            <div>
              <h3 className="text-[14.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Projets d’agence ({projects.length})
              </h3>
              <p className="mt-0.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Suivez les budgets, tâches et dépenses dédiés à chaque projet client ou interne — séparés de vos projets personnels.
              </p>
            </div>
            {canWrite && (
              <button
                type="button"
                disabled={isDisabled}
                onClick={openCreateProject}
                className="nb-btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Nouveau projet</span>
              </button>
            )}
          </div>

          {projects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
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
                  className={`h-8 rounded-md px-3 text-[11.5px] font-semibold transition-colors ${
                    projectFilter === val
                      ? 'nb-btn-accent'
                      : 'bg-white text-[#52525B] shadow-[0_1px_4px_rgba(0,0,0,0.04)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {filteredProjects.length === 0 ? (
            <div className="rounded-lg bg-white px-5 py-10 text-center shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A]">
              <FolderKanban className="mx-auto h-7 w-7 text-[#A1A1AA]" strokeWidth={1.6} />
              <p className="mt-2.5 text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {projects.length === 0
                  ? 'Aucun projet d’agence pour le moment'
                  : 'Aucun projet dans ce filtre'}
              </p>
              <p className="mt-1 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Créez un projet avec un plafond budgétaire, un responsable et une liste de tâches partagée.
              </p>
              {canWrite && projects.length === 0 && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={openCreateProject}
                  className="nb-btn-accent mt-4 inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-[12px] font-semibold disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Créer le premier projet</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredProjects.map((project) => {
                const spent = spentByProject.get(project.id) || 0;
                const pct =
                  project.budgetLimit > 0 ? Math.round((spent / project.budgetLimit) * 100) : 0;
                const barWidth = Math.min(Math.max(pct, 0), 100);
                const isOver = project.budgetLimit > 0 && spent > project.budgetLimit;
                const isWarn = !isOver && pct >= 80;
                const remaining = project.budgetLimit - spent;
                const doneTasks = project.tasks.filter((t) => t.done).length;
                const estimatedTasksTotal = project.tasks.reduce(
                  (acc, t) => acc + (t.estimatedCost || 0),
                  0
                );
                const tasksOpen = expandedTasksProjectIds[project.id] ?? true;
                const linkedExpenses = agencyExpenses.filter((e) => e.projectId === project.id);

                return (
                  <div
                    key={project.id}
                    className="flex flex-col rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: project.color }}
                          />
                          <h4 className="truncate text-[14.5px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                            {project.name}
                          </h4>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(project.status)}`}
                          >
                            {getStatusLabel(project.status)}
                          </span>
                        </div>
                        {project.description && (
                          <p className="mt-1 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                            {project.description}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {project.ownerEmail && (
                            <span>Resp. : {shortActor(project.ownerEmail)}</span>
                          )}
                          {project.deadline && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              Échéance {formatDateFr(project.deadline)}
                            </span>
                          )}
                        </div>
                      </div>

                      {canWrite && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => openEditProject(project)}
                            aria-label={`Modifier ${project.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded bg-[#F2F2F5] text-[#52525B] hover:text-[#111113] disabled:opacity-50 dark:bg-[#222228] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => setDeleteTarget({ kind: 'project', project })}
                            aria-label={`Supprimer ${project.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 dark:bg-[#2A1515] dark:text-[#FCA5A5] dark:hover:bg-[#3B1B1B]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Budget progress */}
                    <div className="mt-3.5 rounded-md bg-[#F7F7FA] p-3 dark:bg-[#1D1D23]">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-[12px] tabular-nums">
                        <span className="font-bold text-[#111113] dark:text-[#F4F4F5]">
                          {formatCurrency(spent, agencyCurrency)}
                          <span className="ml-1 text-[11px] font-normal text-[#6E6E77] dark:text-[#A1A1AA]">
                            {project.budgetLimit > 0
                              ? `/ ${formatCurrency(project.budgetLimit, agencyCurrency)}`
                              : 'dépensés'}
                          </span>
                        </span>
                        {project.budgetLimit > 0 && (
                          <span
                            className={`text-[11px] font-semibold ${
                              isOver
                                ? 'text-[#E11D48] dark:text-[#FB7185]'
                                : isWarn
                                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                                  : 'text-[#059669] dark:text-[#34D399]'
                            }`}
                          >
                            {remaining >= 0
                              ? `Reste ${formatCurrency(remaining, agencyCurrency)} (${pct}%)`
                              : `Dépassé de ${formatCurrency(Math.abs(remaining), agencyCurrency)}`}
                          </span>
                        )}
                      </div>
                      {project.budgetLimit > 0 && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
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

                    {/* Tasks checklist */}
                    <div className="mt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTasksProjectIds((prev) => ({
                              ...prev,
                              [project.id]: !tasksOpen,
                            }))
                          }
                          className="text-[11.5px] font-semibold text-[#52525B] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                        >
                          Tâches & jalons ({doneTasks}/{project.tasks.length})
                          {estimatedTasksTotal > 0 && (
                            <span className="ml-1.5 font-mono font-normal tabular-nums text-[#8E8E96]">
                              · est. {formatCurrency(estimatedTasksTotal, agencyCurrency)}
                            </span>
                          )}
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => openCreateExpense({ projectId: project.id })}
                            className="inline-flex h-7 items-center gap-1 rounded bg-[#F2F2F5] px-2.5 text-[11px] font-semibold text-[#111113] hover:bg-[#E7E7EC] disabled:opacity-50 dark:bg-[#222228] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                          >
                            <Receipt className="h-3 w-3" />
                            <span>+ Dépense</span>
                          </button>
                        )}
                      </div>

                      {tasksOpen && (
                        <div className="mt-2 space-y-1.5">
                          {project.tasks.map((task) => (
                            <div
                              key={task.id}
                              className="flex items-center justify-between gap-2 rounded bg-[#F7F7FA] px-2.5 py-1.5 text-[12px] dark:bg-[#1D1D23]"
                            >
                              <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => void handleToggleTask(project, task.id)}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-60"
                              >
                                {task.done ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-[#A1A1AA]" />
                                )}
                                <span
                                  className={`truncate ${
                                    task.done
                                      ? 'text-[#8E8E96] line-through'
                                      : 'text-[#111113] dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {task.estimatedCost !== undefined && task.estimatedCost > 0 && (
                                  <span className="font-mono text-[10.5px] tabular-nums text-[#6E6E77] dark:text-[#A1A1AA]">
                                    {formatCurrency(task.estimatedCost, agencyCurrency)}
                                  </span>
                                )}
                                {canWrite && (
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => void handleDeleteTask(project, task.id)}
                                    aria-label={`Supprimer la tâche ${task.title}`}
                                    className="text-[#A1A1AA] hover:text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}

                          {canWrite && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleAddTask(project);
                              }}
                              className="mt-2 flex flex-col gap-1.5 sm:flex-row"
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
                                placeholder="Nouvelle tâche…"
                                className="h-8 min-w-0 flex-1 rounded bg-[#F2F2F5] px-2.5 text-[11.5px] text-[#111113] placeholder:text-[#8E8E96] focus:outline-none focus:ring-2 focus:ring-[#111113]/15 dark:bg-[#222228] dark:text-[#F4F4F5]"
                              />
                              <div className="flex items-center gap-1.5">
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
                                  className="h-8 w-24 rounded bg-[#F2F2F5] px-2 font-mono text-[11.5px] tabular-nums text-[#111113] placeholder:text-[#8E8E96] focus:outline-none focus:ring-2 focus:ring-[#111113]/15 dark:bg-[#222228] dark:text-[#F4F4F5]"
                                />
                                <button
                                  type="submit"
                                  disabled={isDisabled || !(taskDraftTitle[project.id] || '').trim()}
                                  className="nb-btn-accent inline-flex h-8 shrink-0 items-center justify-center rounded px-2.5 text-[11.5px] font-semibold disabled:opacity-40"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      )}
                    </div>

                    {linkedExpenses.length > 0 && (
                      <div className="mt-3.5 border-t border-black/[0.05] pt-2.5 dark:border-white/[0.06]">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#8E8E96]">
                          Dépenses liées ({linkedExpenses.length})
                        </p>
                        <ul className="mt-1 space-y-1">
                          {linkedExpenses.slice(0, 3).map((exp) => (
                            <li
                              key={exp.id}
                              className="flex items-center justify-between gap-2 text-[11.5px]"
                            >
                              <span className="truncate text-[#52525B] dark:text-[#A1A1AA]">
                                {exp.label}
                              </span>
                              <span className="shrink-0 font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                                {formatCurrency(exp.amount, agencyCurrency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* BUDGETS (mensuel + groupés) */}
      {activeSubTab === 'budgets' && (
        <div className="space-y-4">
          {monthlyBudgetNode}

          {/* Pooled Budgets (Budgets groupés) */}
          <div className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <PiggyBank className="nb-text-accent h-4 w-4 shrink-0" />
                  <h3 className="text-[14px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                    Budgets groupés ({pooledBudgets.length})
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded bg-[#E7F4ED] px-2 py-0.5 text-[10.5px] font-semibold text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Enveloppes communes</span>
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Cagnottes et enveloppes collectives partagées entre membres : suivez les cotisations versées, les dépenses et le solde disponible.
                </p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={openCreatePooled}
                  className="nb-btn-accent inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Nouveau budget groupé</span>
                </button>
              )}
            </div>

            {pooledBudgets.length === 0 ? (
              <div className="mt-4 rounded-lg bg-[#F7F7FA] px-4 py-7 text-center dark:bg-[#1D1D23]">
                <PiggyBank className="mx-auto h-6 w-6 text-[#A1A1AA]" strokeWidth={1.7} />
                <p className="mt-2 text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                  Aucun budget groupé créé
                </p>
                <p className="mt-1 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  Regroupez les contributions de votre équipe pour un événement, un déplacement, du matériel ou un fonds de caisse commun.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                {pooledBudgets.map((pb) => {
                  const collected = pb.contributions.reduce((acc, c) => acc + c.amount, 0);
                  const spent = spentByPool.get(pb.id) || 0;
                  const balance = collected - spent;
                  const collectPct =
                    pb.targetAmount > 0 ? Math.round((collected / pb.targetAmount) * 100) : 0;
                  const spendDenom = Math.max(collected, pb.targetAmount);
                  const spendPct = spendDenom > 0 ? Math.round((spent / spendDenom) * 100) : 0;
                  const contribExpanded = expandedContributionsIds[pb.id] ?? false;
                  const contribList = contribExpanded
                    ? pb.contributions
                    : pb.contributions.slice(0, 3);

                  const contribByMember = new Map<string, number>();
                  for (const c of pb.contributions) {
                    const key = c.memberEmail.toLowerCase();
                    contribByMember.set(key, (contribByMember.get(key) || 0) + c.amount);
                  }

                  return (
                    <div
                      key={pb.id}
                      className="rounded-lg bg-[#F7F7FA] p-4 dark:bg-[#1D1D23]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: pb.color }}
                            />
                            <h4 className="truncate text-[14px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                              {pb.name}
                            </h4>
                            <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-[#52525B] dark:bg-[#16161A] dark:text-[#A1A1AA]">
                              {getPeriodLabel(pb.period)}
                            </span>
                          </div>
                          {pb.description && (
                            <p className="mt-1 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              {pb.description}
                            </p>
                          )}
                          {pb.deadline && (
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                              <Calendar className="h-3 w-3" />
                              Échéance {formatDateFr(pb.deadline)}
                            </p>
                          )}
                        </div>
                        {canWrite && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => openEditPooled(pb)}
                              aria-label={`Modifier ${pb.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded bg-white text-[#52525B] hover:text-[#111113] disabled:opacity-50 dark:bg-[#16161A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => setDeleteTarget({ kind: 'pooled', pooled: pb })}
                              aria-label={`Supprimer ${pb.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50 dark:bg-[#2A1515] dark:text-[#FCA5A5] dark:hover:bg-[#3B1B1B]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* 3 summary metrics */}
                      <div className="mt-3 grid grid-cols-3 gap-2">
                        <div className="rounded-md bg-white px-2.5 py-2 dark:bg-[#16161A]">
                          <span className="block text-[10px] font-medium text-[#8E8E96]">
                            Collecté
                          </span>
                          <span className="block truncate font-mono text-[12px] font-bold tabular-nums text-[#059669] dark:text-[#34D399]">
                            {formatCurrency(collected, pb.currency)}
                          </span>
                        </div>
                        <div className="rounded-md bg-white px-2.5 py-2 dark:bg-[#16161A]">
                          <span className="block text-[10px] font-medium text-[#8E8E96]">
                            Dépensé
                          </span>
                          <span className="block truncate font-mono text-[12px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                            {formatCurrency(spent, pb.currency)}
                          </span>
                        </div>
                        <div className="rounded-md bg-white px-2.5 py-2 dark:bg-[#16161A]">
                          <span className="block text-[10px] font-medium text-[#8E8E96]">
                            Solde
                          </span>
                          <span
                            className={`block truncate font-mono text-[12px] font-bold tabular-nums ${
                              balance < 0
                                ? 'text-[#E11D48] dark:text-[#FB7185]'
                                : 'text-[#111113] dark:text-[#F4F4F5]'
                            }`}
                          >
                            {formatCurrency(balance, pb.currency)}
                          </span>
                        </div>
                      </div>

                      {/* Dual progress bars */}
                      <div className="mt-3 space-y-2">
                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#52525B] dark:text-[#A1A1AA]">
                              Collecte / {formatCurrency(pb.targetAmount, pb.currency)}
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#059669] dark:text-[#34D399]">
                              {collectPct}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
                            <div
                              className="h-full rounded-full bg-[#059669] transition-all duration-300"
                              style={{ width: `${Math.min(Math.max(collectPct, 0), 100)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#52525B] dark:text-[#A1A1AA]">
                              Consommation du pot
                            </span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                balance < 0
                                  ? 'text-[#E11D48] dark:text-[#FB7185]'
                                  : 'text-[#52525B] dark:text-[#A1A1AA]'
                              }`}
                            >
                              {spendPct}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.1]">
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

                      {/* Participating members */}
                      {pb.memberEmails.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {pb.memberEmails.map((email) => {
                            const total = contribByMember.get(email.toLowerCase()) || 0;
                            return (
                              <span
                                key={email}
                                className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10.5px] text-[#52525B] dark:bg-[#16161A] dark:text-[#A1A1AA]"
                              >
                                <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                                  {shortActor(email)}
                                </span>
                                {total > 0 && (
                                  <span className="font-mono tabular-nums text-[#059669] dark:text-[#34D399]">
                                    {formatCurrency(total, pb.currency)}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Action buttons */}
                      {canWrite && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => openAddContribution(pb)}
                            className="nb-btn-accent inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[11.5px] font-semibold disabled:opacity-50"
                          >
                            <HandCoins className="h-3.5 w-3.5" />
                            <span>Contribuer</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => openCreateExpense({ pooledBudgetId: pb.id })}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-white px-3 text-[11.5px] font-medium text-[#111113] hover:bg-[#E7E7EC] disabled:opacity-50 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:bg-[#2C2C34]"
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            <span>+ Dépense</span>
                          </button>
                        </div>
                      )}

                      {/* Contributions list */}
                      {pb.contributions.length > 0 && (
                        <div className="mt-3 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
                          <div className="flex items-center justify-between">
                            <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#8E8E96]">
                              Contributions ({pb.contributions.length})
                            </span>
                            {pb.contributions.length > 3 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedContributionsIds((prev) => ({
                                    ...prev,
                                    [pb.id]: !contribExpanded,
                                  }))
                                }
                                className="nb-text-accent text-[11px] font-semibold"
                              >
                                {contribExpanded ? 'Réduire' : 'Tout voir'}
                              </button>
                            )}
                          </div>
                          <ul className="mt-1.5 space-y-1">
                            {contribList.map((c) => (
                              <li
                                key={c.id}
                                className="flex items-center justify-between gap-2 text-[11.5px]"
                              >
                                <div className="min-w-0 truncate text-[#52525B] dark:text-[#A1A1AA]">
                                  <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                                    {shortActor(c.memberEmail)}
                                  </span>
                                  {' · '}
                                  {formatDateFr(c.date)}
                                  {c.note ? ` · ${c.note}` : ''}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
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
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FICHIERS */}
      {activeSubTab === 'fichiers' && filesNode}

      {/* MEMBRES */}
      {activeSubTab === 'membres' && membersNode}

      {/* --- MODALS --- */}

      {/* Project Create/Edit Modal */}
      <BottomSheetModal
        open={projectModalOpen}
        onClose={() => {
          if (!savingProject) setProjectModalOpen(false);
        }}
        title={editingProject ? 'Modifier le projet d’agence' : 'Nouveau projet d’agence'}
      >
        <form onSubmit={(e) => void handleSaveProject(e)} className="space-y-3.5">
          <div className="flex items-start gap-2 rounded-md bg-[#E7F4ED] px-3 py-2 text-[11px] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Projet enregistré uniquement dans Google Drive pour cette agence (séparé de vos projets personnels).
            </span>
          </div>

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

          <div className="grid grid-cols-2 gap-2.5">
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
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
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

          <div className="grid grid-cols-2 gap-2.5">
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
                    pColor === hex ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]' : ''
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
              {savingProject ? 'Enregistrement…' : editingProject ? 'Enregistrer' : 'Créer le projet'}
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
        <form onSubmit={(e) => void handleSavePooled(e)} className="space-y-3.5">
          <div className="flex items-start gap-2 rounded-md bg-[#E7F4ED] px-3 py-2 text-[11px] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Enveloppe collective partagée uniquement via le manifeste Google Drive de l’agence.
            </span>
          </div>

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

          <div className="grid grid-cols-2 gap-2.5">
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
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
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

          <div className="grid grid-cols-2 gap-2.5">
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
                    pbColor === hex ? 'scale-110 ring-2 ring-[#111113] ring-offset-2 dark:ring-white dark:ring-offset-[#16161A]' : ''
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
              {savingPooled ? 'Enregistrement…' : editingPooled ? 'Enregistrer' : 'Créer l’enveloppe'}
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
          <form onSubmit={(e) => void handleSaveContribution(e)} className="space-y-3.5">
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

            <div className="grid grid-cols-2 gap-2.5">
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
                  className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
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
        <form onSubmit={(e) => void handleSaveExpense(e)} className="space-y-3.5">
          <div className="flex items-start gap-2 rounded-md bg-[#E7F4ED] px-3 py-2 text-[11px] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Enregistrée uniquement dans l’agence (n’impacte pas vos dépenses personnelles).
            </span>
          </div>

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

          <div className="grid grid-cols-2 gap-2.5">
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
                className="h-10 w-full rounded-md bg-[#F2F2F5] px-3 font-mono text-[13px] tabular-nums text-[#111113] placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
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

          <div className="grid grid-cols-2 gap-2.5">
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

          <div className="grid grid-cols-2 gap-2.5">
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
            <p className="text-[13px] text-[#52525B] dark:text-[#A1A1AA]">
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
