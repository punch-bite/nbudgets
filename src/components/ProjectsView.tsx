import { FormEvent, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  FolderKanban,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  BudgetProject,
  CATEGORY_COLOR_PALETTE,
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  DEFAULT_WALLETS,
  Expense,
  ProjectStatus,
  ProjectTask,
  WalletAccount,
} from '../types/expense';
import { ProjectSummary, computeProjectSummaries } from '../utils/finance';
import { formatCurrency, formatDateCompact, getTodayKey, parseAmountInput } from '../utils/format';
import { BottomSheetModal } from './BottomSheetModal';
import { ExpenseFormValues } from './ExpenseForm';
import { ExpenseRow } from './ExpenseRow';
import { SelectField } from './SelectField';

export interface ProjectQuickLogRequest {
  prefill: Partial<ExpenseFormValues>;
  projectId: string;
  taskId?: string;
}

interface ProjectsViewProps {
  currency: CurrencyCode;
  projects: BudgetProject[];
  expenses: Expense[];
  wallets?: WalletAccount[];
  customCategories?: CustomCategory[];
  onBack: () => void;
  onSaveProject: (project: BudgetProject) => void;
  onDeleteProject: (id: string) => void;
  onQuickLogForProject: (req: ProjectQuickLogRequest) => void;
  onEditExpense: (expense: Expense) => void;
}

type StatusFilter = 'actif' | 'termine' | 'all';

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getDeadlineLabel(deadline?: string): { text: string; overdue: boolean } | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  const today = getTodayKey();
  const [ty, tm, td] = today.split('-').map(Number);
  const [dy, dm, dd] = deadline.split('-').map(Number);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const deadlineMs = Date.UTC(dy, dm - 1, dd);
  const diffDays = Math.round((deadlineMs - todayMs) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      text: `Échéance dépassée (${formatDateCompact(deadline)})`,
      overdue: true,
    };
  }
  if (diffDays === 0) {
    return { text: 'Échéance aujourd’hui', overdue: false };
  }
  if (diffDays <= 7) {
    return { text: `J-${diffDays} (${formatDateCompact(deadline)})`, overdue: false };
  }
  return { text: `Échéance ${formatDateCompact(deadline)}`, overdue: false };
}

function getStatusLabel(status: ProjectStatus): string {
  switch (status) {
    case 'actif':
      return 'Actif';
    case 'termine':
      return 'Terminé';
    case 'archive':
      return 'Archivé';
  }
}

export function ProjectsView({
  currency,
  projects,
  expenses,
  wallets = DEFAULT_WALLETS,
  customCategories = [],
  onBack,
  onSaveProject,
  onDeleteProject,
  onQuickLogForProject,
  onEditExpense,
}: ProjectsViewProps) {
  const currencyMeta = CURRENCY_MAP[currency] || CURRENCY_MAP.EUR;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('actif');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () => projects.find((p) => p.status === 'actif')?.id || projects[0]?.id || null
  );
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  // Project create/edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<BudgetProject | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [walletInput, setWalletInput] = useState('');
  const [deadlineInput, setDeadlineInput] = useState('');
  const [colorInput, setColorInput] = useState(CATEGORY_COLOR_PALETTE[0]);
  const [descriptionInput, setDescriptionInput] = useState('');
  const [formError, setFormError] = useState('');

  // Quick-add milestone/task state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCostRaw, setTaskCostRaw] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const summaries = useMemo(
    () => computeProjectSummaries(projects, expenses),
    [projects, expenses]
  );

  const filteredSummaries = useMemo(() => {
    const list = summaries.filter((s) => {
      if (statusFilter === 'actif') return s.project.status === 'actif';
      if (statusFilter === 'termine') {
        return s.project.status === 'termine' || s.project.status === 'archive';
      }
      return true;
    });
    return [...list].sort((a, b) => b.project.updatedAt - a.project.updatedAt);
  }, [summaries, statusFilter]);

  const activeTotals = useMemo(() => {
    let allocated = 0;
    let spent = 0;
    let incomes = 0;
    let activeCount = 0;
    let finishedCount = 0;

    for (const s of summaries) {
      if (s.project.status === 'actif') {
        activeCount += 1;
        allocated += s.project.budgetLimit;
        spent += s.spent;
        incomes += s.incomes;
      } else {
        finishedCount += 1;
      }
    }

    const remaining = allocated + incomes - spent;
    const ratio = allocated > 0 ? spent / allocated : 0;

    return {
      allocated,
      spent,
      incomes,
      remaining,
      ratio,
      activeCount,
      finishedCount,
    };
  }, [summaries]);

  const selectedSummary: ProjectSummary | null = useMemo(() => {
    if (selectedProjectId) {
      const exact = filteredSummaries.find((s) => s.project.id === selectedProjectId);
      if (exact) return exact;
      const anyMatch = summaries.find((s) => s.project.id === selectedProjectId);
      if (anyMatch && statusFilter === 'all') return anyMatch;
    }
    return filteredSummaries[0] || null;
  }, [selectedProjectId, filteredSummaries, summaries, statusFilter]);

  const openCreateModal = () => {
    setEditingProject(null);
    setNameInput('');
    setBudgetInput('');
    setWalletInput('');
    setDeadlineInput('');
    setColorInput(CATEGORY_COLOR_PALETTE[projects.length % CATEGORY_COLOR_PALETTE.length]);
    setDescriptionInput('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (project: BudgetProject) => {
    setEditingProject(project);
    setNameInput(project.name);
    setBudgetInput(String(project.budgetLimit).replace('.', ','));
    setWalletInput(project.walletId || '');
    setDeadlineInput(project.deadline || '');
    setColorInput(project.color || CATEGORY_COLOR_PALETTE[0]);
    setDescriptionInput(project.description || '');
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmitProject = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setFormError('Nom du projet requis.');
      return;
    }

    const parsedBudget = parseAmountInput(budgetInput);
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setFormError('Budget alloué invalide.');
      return;
    }

    const roundedBudget =
      currencyMeta.decimals === 0
        ? Math.round(parsedBudget)
        : Math.round(parsedBudget * 100) / 100;

    const now = Date.now();
    const nextProject: BudgetProject = editingProject
      ? {
          ...editingProject,
          name: trimmedName.slice(0, 60),
          description: descriptionInput.trim() ? descriptionInput.trim().slice(0, 200) : undefined,
          budgetLimit: roundedBudget,
          color: colorInput,
          walletId: walletInput || undefined,
          deadline: deadlineInput || undefined,
          updatedAt: now,
        }
      : {
          id: generateLocalId(),
          name: trimmedName.slice(0, 60),
          description: descriptionInput.trim() ? descriptionInput.trim().slice(0, 200) : undefined,
          budgetLimit: roundedBudget,
          color: colorInput,
          status: 'actif',
          walletId: walletInput || undefined,
          deadline: deadlineInput || undefined,
          tasks: [],
          createdAt: now,
          updatedAt: now,
        };

    onSaveProject(nextProject);
    setSelectedProjectId(nextProject.id);
    if (!editingProject) {
      setStatusFilter('actif');
    }
    setMobileShowDetail(true);
    setFormOpen(false);
  };

  const handleChangeProjectStatus = (project: BudgetProject, nextStatus: ProjectStatus) => {
    onSaveProject({
      ...project,
      status: nextStatus,
      updatedAt: Date.now(),
    });
    if (nextStatus === 'actif') {
      setStatusFilter('actif');
    }
  };

  const handleAddTask = (event: FormEvent, project: BudgetProject) => {
    event.preventDefault();
    const title = taskTitle.trim();
    if (!title) return;

    const parsedCost = taskCostRaw.trim() ? parseAmountInput(taskCostRaw) : NaN;
    const estimatedCost =
      Number.isFinite(parsedCost) && parsedCost > 0
        ? currencyMeta.decimals === 0
          ? Math.round(parsedCost)
          : Math.round(parsedCost * 100) / 100
        : undefined;

    const newTask: ProjectTask = {
      id: generateLocalId(),
      title: title.slice(0, 80),
      estimatedCost,
      done: false,
    };

    onSaveProject({
      ...project,
      tasks: [...project.tasks, newTask],
      updatedAt: Date.now(),
    });
    setTaskTitle('');
    setTaskCostRaw('');
  };

  const handleToggleTask = (project: BudgetProject, taskId: string) => {
    onSaveProject({
      ...project,
      tasks: project.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
      updatedAt: Date.now(),
    });
  };

  const handleDeleteTask = (project: BudgetProject, taskId: string) => {
    onSaveProject({
      ...project,
      tasks: project.tasks.filter((t) => t.id !== taskId),
      updatedAt: Date.now(),
    });
  };

  const renderProjectDetail = (summary: ProjectSummary) => {
    const { project } = summary;
    const linkedWallet = project.walletId
      ? wallets.find((w) => w.id === project.walletId)
      : undefined;
    const deadlineInfo = getDeadlineLabel(project.deadline);
    const barColor =
      summary.status === 'exceeded'
        ? '#E11D48'
        : summary.status === 'warning'
          ? '#D97706'
          : project.color || '#059669';
    const progressPct = Math.min(Math.max(summary.ratio * 100, summary.spent > 0 ? 3 : 0), 100);
    const tasksExceedBudget =
      summary.estimatedTasksTotal > 0 && summary.estimatedTasksTotal > project.budgetLimit;

    return (
      <div className="space-y-4">
        {/* Mobile Back to list */}
        <button
          type="button"
          onClick={() => setMobileShowDetail(false)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-white px-3.5 text-[12px] font-semibold text-[#111113] shadow-[0_1px_6px_-2px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none lg:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Tous les projets</span>
        </button>

        {/* Project Overview Card */}
        <section className="rounded-lg bg-white p-5 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-white"
                style={{ backgroundColor: project.color }}
              >
                <FolderKanban className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[17px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
                  {project.name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  <span className="font-medium text-[#111113] dark:text-[#E4E4E7]">
                    {getStatusLabel(project.status)}
                  </span>
                  {linkedWallet && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Wallet className="h-3 w-3" />
                        <span>{linkedWallet.name}</span>
                      </span>
                    </>
                  )}
                  {deadlineInfo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          deadlineInfo.overdue
                            ? 'font-semibold text-[#E11D48] dark:text-[#FB7185]'
                            : ''
                        }`}
                      >
                        <Calendar className="h-3 w-3" />
                        <span>{deadlineInfo.text}</span>
                      </span>
                    </>
                  )}
                </div>
                {project.description && (
                  <p className="mt-2 text-[12px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                    {project.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => openEditModal(project)}
                aria-label="Modifier le projet"
                className="flex h-10 w-10 items-center justify-center rounded-md bg-[#F2F2F5] text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#E4E4E7] dark:hover:bg-[#2B2B33]"
              >
                <Pencil className="h-4 w-4" />
              </button>
              {project.status === 'actif' ? (
                <button
                  type="button"
                  onClick={() => handleChangeProjectStatus(project, 'termine')}
                  aria-label="Marquer comme terminé"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#E7F4ED] px-3 text-[11.5px] font-semibold text-[#047857] transition-colors hover:bg-[#D1EAD9] dark:bg-[#13221C] dark:text-[#34D399]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Terminer</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleChangeProjectStatus(project, 'actif')}
                  aria-label="Réactiver le projet"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3 text-[11.5px] font-semibold text-[#111113] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#F4F4F5]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>Réactiver</span>
                </button>
              )}
            </div>
          </div>

          {/* Budget Progress Bar */}
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-2 text-[12px]">
              <span className="font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                Consommation de l’enveloppe
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  summary.status === 'exceeded'
                    ? 'text-[#E11D48] dark:text-[#FB7185]'
                    : summary.status === 'warning'
                      ? 'text-[#D97706] dark:text-[#FBBF24]'
                      : 'text-[#111113] dark:text-[#F4F4F5]'
                }`}
              >
                {summary.percent}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F2F2F5] dark:bg-[#22222A]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%`, backgroundColor: barColor }}
              />
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22]">
                <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Dépensé
                </div>
                <div className="mt-1 truncate font-mono text-[13.5px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[15px]">
                  {formatCurrency(summary.spent, currency, true)}
                </div>
              </div>

              <div className="rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22]">
                <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  Budget
                </div>
                <div className="mt-1 truncate font-mono text-[13.5px] font-bold text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[15px]">
                  {formatCurrency(project.budgetLimit, currency, true)}
                </div>
              </div>

              <div className="rounded-md bg-[#F6F6F9] px-3 py-2.5 dark:bg-[#1C1C22]">
                <div className="text-[10.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                  {summary.incomes > 0 ? 'Dispo. net' : 'Reste'}
                </div>
                <div
                  className={`mt-1 truncate font-mono text-[13.5px] font-bold tabular-nums sm:text-[15px] ${
                    (summary.incomes > 0 ? summary.effectiveRemaining : summary.remaining) < 0
                      ? 'text-[#E11D48] dark:text-[#FB7185]'
                      : 'text-[#059669] dark:text-[#34D399]'
                  }`}
                >
                  {formatCurrency(
                    summary.incomes > 0 ? summary.effectiveRemaining : summary.remaining,
                    currency,
                    true
                  )}
                </div>
              </div>
            </div>

            {summary.incomes > 0 && (
              <div className="mt-2.5 flex items-center justify-between rounded-md bg-[#E7F4ED] px-3.5 py-2 text-[11.5px] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" />
                  <span>Apports / remboursements liés</span>
                </span>
                <span className="font-mono font-bold tabular-nums">
                  +{formatCurrency(summary.incomes, currency)}
                </span>
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onQuickLogForProject({
                  projectId: project.id,
                  prefill: {
                    type: 'expense',
                    projectId: project.id,
                    walletId: project.walletId,
                  },
                })
              }
              className="nb-btn-accent inline-flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 text-[12px] font-semibold transition-all active:scale-[0.985]"
            >
              <ArrowUpRight className="h-4 w-4 shrink-0" />
              <span>Ajouter une dépense</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onQuickLogForProject({
                  projectId: project.id,
                  prefill: {
                    type: 'income',
                    projectId: project.id,
                    walletId: project.walletId,
                  },
                })
              }
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#E7F4ED] px-4 text-[12px] font-semibold text-[#047857] transition-colors hover:bg-[#D1EAD9] dark:bg-[#13221C] dark:text-[#34D399] dark:hover:bg-[#192F26]"
            >
              <ArrowDownLeft className="h-4 w-4 shrink-0" />
              <span>Apport</span>
            </button>
          </div>
        </section>

        {/* Milestones & Budgeted Items */}
        <section className="rounded-lg bg-white p-5 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                Postes &amp; jalons
              </h3>
              <p className="mt-0.5 text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                {summary.totalTasks === 0
                  ? 'Découpez votre projet en postes chiffrés.'
                  : `${summary.completedTasks}/${summary.totalTasks} validés${
                      summary.estimatedTasksTotal > 0
                        ? ` · Estimé ${formatCurrency(summary.estimatedTasksTotal, currency, true)}`
                        : ''
                    }`}
              </p>
            </div>
            {tasksExceedBudget && (
              <span className="whitespace-nowrap font-mono text-[11px] font-semibold text-[#D97706] tabular-nums dark:text-[#FBBF24]">
                +{formatCurrency(summary.estimatedTasksTotal - project.budgetLimit, currency, true)} prévu
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => handleAddTask(e, project)}
            className="mt-3.5 flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              maxLength={80}
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Ajouter un poste (ex: Billets, Matériaux...)"
              aria-label="Intitulé du poste"
              className="h-11 min-w-0 flex-1 rounded-md bg-[#F2F2F5] px-3.5 text-[12.5px] text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
            />
            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-32 sm:flex-none">
                <input
                  type="text"
                  inputMode="decimal"
                  value={taskCostRaw}
                  onChange={(e) => setTaskCostRaw(e.target.value.replace(/[^0-9.,]/g, ''))}
                  placeholder="Estimé"
                  aria-label="Coût estimé"
                  className="h-11 w-full rounded-md bg-[#F2F2F5] pl-3 pr-10 font-mono text-[12.5px] text-[#111113] tabular-nums placeholder:font-sans placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10.5px] font-semibold text-[#8E8E96]">
                  {currencyMeta.symbol}
                </span>
              </div>
              <button
                type="submit"
                disabled={!taskTitle.trim()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
              >
                <Plus className="h-4 w-4" />
                <span>Ajouter</span>
              </button>
            </div>
          </form>

          {project.tasks.length > 0 && (
            <div className="mt-3 divide-y divide-[#F2F2F5] dark:divide-[#22222A]">
              {project.tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex min-h-[48px] items-center justify-between gap-2 py-2"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(project, task.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors ${
                        task.done
                          ? 'bg-[#059669] text-white dark:bg-[#10B981] dark:text-[#0C0C0E]'
                          : 'bg-[#E4E4E9] text-transparent dark:bg-[#2A2A34]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`truncate text-[12.5px] font-medium ${
                          task.done
                            ? 'text-[#8E8E96] line-through dark:text-[#71717A]'
                            : 'text-[#111113] dark:text-[#F4F4F5]'
                        }`}
                      >
                        {task.title}
                      </div>
                      {typeof task.estimatedCost === 'number' && task.estimatedCost > 0 && (
                        <div className="font-mono text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                          {formatCurrency(task.estimatedCost, currency)}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {!task.done && (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickLogForProject({
                            projectId: project.id,
                            taskId: task.id,
                            prefill: {
                              type: 'expense',
                              projectId: project.id,
                              walletId: project.walletId,
                              label: task.title,
                              amount: task.estimatedCost,
                            },
                          })
                        }
                        className="inline-flex h-9 items-center whitespace-nowrap rounded bg-[#F2F2F5] px-2.5 text-[11px] font-semibold text-[#111113] transition-colors hover:bg-[#E5E5EB] dark:bg-[#22222A] dark:text-[#F4F4F5] dark:hover:bg-[#2D2D36]"
                      >
                        Régler
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(project, task.id)}
                      aria-label={`Supprimer ${task.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded text-[#8E8E96] transition-colors hover:bg-[#FFF1F2] hover:text-[#E11D48] dark:text-[#71717A] dark:hover:bg-[#4C0519]/40 dark:hover:text-[#FB7185]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Linked Transactions */}
        <section className="overflow-hidden rounded-lg bg-white shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none">
          <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4 sm:px-5 sm:pt-5">
            <h3 className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
              Opérations liées
            </h3>
            <span className="font-mono text-[11px] text-[#8E8E96] tabular-nums dark:text-[#71717A]">
              {summary.linkedEntries.length}
            </span>
          </div>

          {summary.linkedEntries.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Aucune opération encore rattachée à ce projet.
              </p>
            </div>
          ) : (
            <div className="pb-2">
              {summary.linkedEntries.map((entry) => (
                <ExpenseRow
                  key={entry.id}
                  expense={entry}
                  currency={currency}
                  customCategories={customCategories}
                  wallets={wallets}
                  showDateLabel={formatDateCompact(entry.date)}
                  onEdit={onEditExpense}
                />
              ))}
            </div>
          )}
        </section>

        {/* Project Lifecycle / Delete */}
        <section className="rounded-lg bg-white p-4 shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:p-5">
          {confirmDeleteId === project.id ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-[#FFF1F2] px-3.5 py-2.5 dark:bg-[#4C0519]/40">
              <span className="text-[12px] font-medium text-[#BE123C] dark:text-[#FDA4AF]">
                Supprimer ce projet ? Les opérations restent dans le journal.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="h-9 rounded bg-white px-3.5 text-xs font-medium text-[#3F3F46] dark:bg-[#222228] dark:text-[#E4E4E7]"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteProject(project.id);
                    setConfirmDeleteId(null);
                    setMobileShowDetail(false);
                  }}
                  className="h-9 rounded bg-[#E11D48] px-3.5 text-xs font-semibold text-white hover:bg-[#BE123C]"
                >
                  Supprimer
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {project.status !== 'archive' && (
                <button
                  type="button"
                  onClick={() => handleChangeProjectStatus(project, 'archive')}
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] dark:bg-[#222228] dark:text-[#D4D4D8] dark:hover:bg-[#2B2B33]"
                >
                  <Archive className="h-4 w-4" />
                  <span>Archiver</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmDeleteId(project.id)}
                className="ml-auto inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#FFF1F2]/70 px-3.5 text-[12px] font-medium text-[#E11D48] transition-colors hover:bg-[#FFF1F2] dark:bg-[#4C0519]/25 dark:text-[#FB7185] dark:hover:bg-[#4C0519]/40"
              >
                <Trash2 className="h-4 w-4" />
                <span>Supprimer le projet</span>
              </button>
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour au tableau de bord"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white text-[#111113] shadow-[0_2px_10px_-4px_rgba(17,17,19,0.08)] transition-colors hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:shadow-none dark:hover:bg-[#1F1F26]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate whitespace-nowrap text-[19px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
              Projets budgétaires
            </h1>
            <p className="mt-0.5 hidden text-[12px] text-[#6E6E77] dark:text-[#A1A1AA] sm:block">
              Enveloppes dédiées, postes chiffrés et suivi temps réel.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="nb-btn-accent inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-[12px] font-semibold transition-all active:scale-[0.985] sm:px-4"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2.3} />
          <span>Nouveau</span>
          <span className="hidden sm:inline">projet</span>
        </button>
      </div>

      {/* Summary Hero */}
      <section className="overflow-hidden rounded-lg bg-[#111113] p-5 text-white dark:bg-[#18181D] sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium text-white/60">
              Reste disponible (projets actifs)
            </div>
            <div
              className={`mt-1.5 font-mono text-[26px] font-bold leading-none tracking-[-0.04em] tabular-nums sm:text-[34px] ${
                activeTotals.remaining < 0 ? 'text-[#FDA4AF]' : 'text-[#34D399]'
              }`}
            >
              {formatCurrency(activeTotals.remaining, currency)}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-white/70 tabular-nums">
              <span>
                Alloué{' '}
                <strong className="font-mono text-white">
                  {formatCurrency(activeTotals.allocated, currency, true)}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Dépensé{' '}
                <strong className="font-mono text-white">
                  {formatCurrency(activeTotals.spent, currency, true)}
                </strong>
              </span>
              {activeTotals.incomes > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#6EE7B7]">
                    Apports{' '}
                    <strong className="font-mono">
                      +{formatCurrency(activeTotals.incomes, currency, true)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3 text-[11.5px] text-white/75 tabular-nums">
            <div className="rounded-md bg-white/[0.08] px-3.5 py-2">
              <div className="text-[10px] text-white/55">Actifs</div>
              <div className="mt-0.5 font-mono text-[15px] font-bold text-white">
                {activeTotals.activeCount}
              </div>
            </div>
            <div className="rounded-md bg-white/[0.08] px-3.5 py-2">
              <div className="text-[10px] text-white/55">Clôturés</div>
              <div className="mt-0.5 font-mono text-[15px] font-bold text-white">
                {activeTotals.finishedCount}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Segmented Control */}
      <div className="grid grid-cols-3 gap-1 rounded-md bg-white p-1 shadow-[0_2px_10px_-4px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:max-w-sm">
        {(
          [
            { id: 'actif', label: `Actifs (${activeTotals.activeCount})` },
            { id: 'termine', label: `Terminés (${activeTotals.finishedCount})` },
            { id: 'all', label: `Tous (${projects.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setStatusFilter(tab.id);
              setMobileShowDetail(false);
            }}
            className={`h-9 whitespace-nowrap rounded px-2 text-[11px] font-semibold tabular-nums transition-all ${
              statusFilter === tab.id
                ? 'nb-btn-accent'
                : 'text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Empty State or Master-Detail */}
      {filteredSummaries.length === 0 ? (
        <div className="flex flex-col items-center rounded-lg bg-white px-6 py-12 text-center shadow-[0_2px_14px_-6px_rgba(17,17,19,0.06)] dark:bg-[#16161A] dark:shadow-none sm:py-16">
          <div className="flex h-12 w-12 items-center justify-center rounded-md bg-[#F2F2F5] text-[#6E6E77] dark:bg-[#222228] dark:text-[#A1A1AA]">
            <FolderKanban className="h-5 w-5" strokeWidth={1.8} />
          </div>
          <h2 className="mt-3.5 text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
            {projects.length === 0 ? 'Aucun projet budgétaire' : 'Aucun projet dans ce filtre'}
          </h2>
          <p className="mt-1 max-w-sm text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            Créez un projet (voyage, travaux, événement, équipement) pour suivre son enveloppe et vos
            dépenses associées.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="nb-btn-accent mt-5 inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md px-5 text-[12px] font-semibold"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>Créer un projet</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Master List */}
          <div
            className={`space-y-2.5 lg:col-span-5 ${
              mobileShowDetail && selectedSummary ? 'hidden lg:block' : 'block'
            }`}
          >
            {filteredSummaries.map((s) => {
              const isSelected = selectedSummary?.project.id === s.project.id;
              const deadlineInfo = getDeadlineLabel(s.project.deadline);
              const barColor =
                s.status === 'exceeded'
                  ? '#E11D48'
                  : s.status === 'warning'
                    ? '#D97706'
                    : s.project.color || '#059669';
              const pct = Math.min(Math.max(s.ratio * 100, s.spent > 0 ? 3 : 0), 100);

              return (
                <button
                  key={s.project.id}
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(s.project.id);
                    setMobileShowDetail(true);
                  }}
                  className={`block w-full rounded-lg p-4 text-left transition-all ${
                    isSelected
                      ? 'bg-white ring-2 ring-[#111113] dark:bg-[#16161A] dark:ring-[#F4F4F5]'
                      : 'bg-white shadow-[0_2px_12px_-6px_rgba(17,17,19,0.06)] hover:bg-[#FAFAFC] dark:bg-[#16161A] dark:shadow-none dark:hover:bg-[#1C1C22]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white"
                        style={{ backgroundColor: s.project.color }}
                      >
                        <FolderKanban className="h-4 w-4" strokeWidth={2} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-bold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
                          {s.project.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
                          <span>{s.linkedEntries.length} op.</span>
                          {s.totalTasks > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {s.completedTasks}/{s.totalTasks} jalons
                              </span>
                            </>
                          )}
                          {deadlineInfo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  deadlineInfo.overdue
                                    ? 'font-semibold text-[#E11D48] dark:text-[#FB7185]'
                                    : ''
                                }
                              >
                                {formatDateCompact(s.project.deadline!)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`shrink-0 font-mono text-[12px] font-bold tabular-nums ${
                        s.status === 'exceeded'
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : s.status === 'warning'
                            ? 'text-[#D97706] dark:text-[#FBBF24]'
                            : 'text-[#059669] dark:text-[#34D399]'
                      }`}
                    >
                      {s.percent}%
                    </span>
                  </div>

                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#F2F2F5] dark:bg-[#22222A]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="text-[#6E6E77] dark:text-[#A1A1AA]">
                      <strong className="font-mono font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {formatCurrency(s.spent, currency, true)}
                      </strong>{' '}
                      / {formatCurrency(s.project.budgetLimit, currency, true)}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        s.effectiveRemaining < 0
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : 'text-[#059669] dark:text-[#34D399]'
                      }`}
                    >
                      {s.effectiveRemaining >= 0 ? 'Reste ' : 'Dépassement '}
                      {formatCurrency(Math.abs(s.effectiveRemaining), currency, true)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail Panel */}
          <div
            className={`lg:col-span-7 ${
              mobileShowDetail && selectedSummary ? 'block' : 'hidden lg:block'
            }`}
          >
            {selectedSummary && renderProjectDetail(selectedSummary)}
          </div>
        </div>
      )}

      {/* Create / Edit Project Bottom Sheet */}
      <BottomSheetModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProject ? 'Modifier le projet' : 'Nouveau projet budgétaire'}
      >
        <form onSubmit={handleSubmitProject} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="project-name"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Nom du projet
            </label>
            <input
              id="project-name"
              type="text"
              maxLength={60}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="Ex: Rénovation cuisine, Voyage Maroc, Équipement..."
              className="h-11 w-full rounded-md bg-[#F2F2F5] px-4 text-sm text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
            />
          </div>

          <div>
            <label
              htmlFor="project-budget"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Enveloppe budgétaire allouée
            </label>
            <div className="relative flex items-center">
              <input
                id="project-budget"
                type="text"
                inputMode="decimal"
                value={budgetInput}
                onChange={(e) => {
                  setBudgetInput(e.target.value.replace(/[^0-9.,]/g, ''));
                  if (formError) setFormError('');
                }}
                placeholder={currencyMeta.decimals === 0 ? '0' : '0,00'}
                className="h-12 w-full rounded-md bg-[#F2F2F5] pl-4 pr-16 font-mono text-xl font-bold text-[#111113] tabular-nums placeholder:text-[#B4B4BE] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B]"
              />
              <span className="pointer-events-none absolute right-4 text-xs font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                {currencyMeta.symbol}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="project-wallet"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Portefeuille par défaut
              </label>
              <SelectField
                id="project-wallet"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                leadingIcon={<Wallet className="h-4 w-4" />}
              >
                <option value="">Tous / Libre</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </SelectField>
            </div>

            <div>
              <label
                htmlFor="project-deadline"
                className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
              >
                Échéance (optionnel)
              </label>
              <input
                id="project-deadline"
                type="date"
                value={deadlineInput}
                onChange={(e) => setDeadlineInput(e.target.value)}
                className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 text-[12px] font-medium text-[#111113] tabular-nums focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          <div>
            <span className="mb-2 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
              Couleur
            </span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLOR_PALETTE.map((hex) => {
                const selected = colorInput === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColorInput(hex)}
                    aria-label={`Choisir la couleur ${hex}`}
                    className={`flex h-9 w-9 items-center justify-center rounded-md transition-transform ${
                      selected
                        ? 'scale-105 ring-2 ring-[#111113] ring-offset-2 dark:ring-[#F4F4F5] dark:ring-offset-[#16161A]'
                        : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {selected && <Check className="h-4 w-4 text-white" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="project-description"
              className="mb-1.5 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]"
            >
              Objectif ou note (optionnel)
            </label>
            <textarea
              id="project-description"
              rows={2}
              maxLength={200}
              value={descriptionInput}
              onChange={(e) => setDescriptionInput(e.target.value)}
              placeholder="Détails, contraintes ou objectif..."
              className="w-full resize-none rounded-md bg-[#F2F2F5] px-4 py-2.5 text-sm text-[#111113] placeholder:text-[#8E8E96] focus:bg-[#E9E9EE] focus:outline-none dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:placeholder:text-[#63636D]"
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-md bg-[#FFF1F2] px-3.5 py-2.5 text-[12px] font-medium text-[#BE123C] dark:bg-[#4C0519]/45 dark:text-[#FDA4AF]"
            >
              {formError}
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              className="nb-btn-accent flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-5 text-[12.5px] font-semibold"
            >
              <Check className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>{editingProject ? 'Enregistrer' : 'Créer le projet'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-[#F2F2F5] px-4 text-[12px] font-medium text-[#3F3F46] transition-colors hover:bg-[#E7E7EC] dark:bg-[#22222A] dark:text-[#E4E4E7] dark:hover:bg-[#2B2B34]"
            >
              Annuler
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
}
