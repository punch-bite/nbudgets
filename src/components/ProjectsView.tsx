import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  FolderKanban,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
  X,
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
type DetailTab = 'jalons' | 'operations';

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
  const [detailTab, setDetailTab] = useState<DetailTab>('jalons');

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
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCostRaw, setTaskCostRaw] = useState('');
  const taskInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTaskTitle('');
    setTaskCostRaw('');
    setShowTaskForm(false);
  }, [selectedProjectId]);

  // Manage sheet (status / archive / delete)
  const [manageProject, setManageProject] = useState<BudgetProject | null>(null);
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

    return {
      allocated,
      spent,
      incomes,
      remaining,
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
      setDetailTab('jalons');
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
    setShowTaskForm(false);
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
    const effectiveRem = summary.incomes > 0 ? summary.effectiveRemaining : summary.remaining;
    const isTaskFormVisible = showTaskForm || project.tasks.length === 0;

    return (
      <div className="space-y-4">
        {/* Mobile Back to list */}
        <button
          type="button"
          onClick={() => setMobileShowDetail(false)}
          className="inline-flex h-9 items-center gap-1.5 text-[13px] font-medium text-[#6E6E77] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5] lg:hidden"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Tous les projets</span>
        </button>

        {/* Single flat detail surface */}
        <section className="overflow-hidden rounded-xl border border-black/[0.06] bg-white dark:border-white/[0.07] dark:bg-[#16161A]">
          {/* Header */}
          <div className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: project.color }}
                    aria-hidden="true"
                  />
                  <h2 className="nb-text-reveal truncate text-[19px] font-bold tracking-[-0.025em] text-[#111113] dark:text-[#F4F4F5] sm:text-[21px]">
                    {project.name}
                  </h2>
                </div>

                {/* Quiet inline metadata */}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  <span className="font-medium text-[#111113] dark:text-[#E4E4E7]">
                    {getStatusLabel(project.status)}
                  </span>
                  {linkedWallet && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{linkedWallet.name}</span>
                    </>
                  )}
                  {deadlineInfo && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          deadlineInfo.overdue
                            ? 'font-medium text-[#E11D48] dark:text-[#FB7185]'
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
                  <p className="mt-2.5 text-[13px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                    {project.description}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditModal(project)}
                  aria-label="Modifier le projet"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/[0.07] text-[#52525B] transition-colors hover:bg-[#FAFAFC] hover:text-[#111113] dark:border-white/[0.09] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    setManageProject(project);
                  }}
                  aria-label="Gérer le projet"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/[0.07] text-[#52525B] transition-colors hover:bg-[#FAFAFC] hover:text-[#111113] dark:border-white/[0.09] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Budget Progress — directly on card surface, zero nested boxes */}
            <div className="mt-6 border-t border-black/[0.06] pt-5 dark:border-white/[0.07]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono tabular-nums">
                  <span className="text-[22px] font-bold tracking-[-0.025em] text-[#111113] dark:text-[#F4F4F5] sm:text-[24px]">
                    {formatCurrency(summary.spent, currency)}
                  </span>
                  <span className="ml-2 text-[13px] text-[#8E8E96]">
                    / {formatCurrency(project.budgetLimit, currency)}
                  </span>
                </span>
                <span
                  className={`font-mono text-[13px] font-semibold tabular-nums ${
                    summary.status === 'exceeded'
                      ? 'text-[#E11D48] dark:text-[#FB7185]'
                      : summary.status === 'warning'
                        ? 'text-[#D97706] dark:text-[#FBBF24]'
                        : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                  }`}
                >
                  {summary.percent}%
                </span>
              </div>

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.09]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%`, backgroundColor: barColor }}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px] tabular-nums">
                <span
                  className={`font-medium ${
                    effectiveRem < 0
                      ? 'text-[#E11D48] dark:text-[#FB7185]'
                      : 'text-[#059669] dark:text-[#34D399]'
                  }`}
                >
                  {effectiveRem >= 0 ? 'Reste ' : 'Dépassé de '}
                  <span className="font-mono font-semibold">
                    {formatCurrency(Math.abs(effectiveRem), currency)}
                  </span>
                </span>

                {summary.incomes > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#059669] dark:text-[#34D399]">
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                    <span>
                      Apports{' '}
                      <span className="font-mono font-semibold">
                        +{formatCurrency(summary.incomes, currency)}
                      </span>
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Calm primary actions */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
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
                className="nb-btn-accent inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold transition-all active:scale-[0.985]"
              >
                <ArrowUpRight className="h-4 w-4 shrink-0" />
                <span>Nouvelle dépense</span>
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
                className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-black/[0.08] bg-white px-4 text-[13px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:hover:bg-[#26262E]"
              >
                <ArrowDownLeft className="h-4 w-4 shrink-0 text-[#059669] dark:text-[#34D399]" />
                <span>Apport</span>
              </button>
            </div>
          </div>

          {/* Underline tabs inside detail sheet */}
          <div className="flex gap-6 border-y border-black/[0.06] px-5 dark:border-white/[0.07] sm:px-6">
            <button
              type="button"
              onClick={() => setDetailTab('jalons')}
              className={`shrink-0 whitespace-nowrap py-3 text-[13px] font-medium transition-colors ${
                detailTab === 'jalons'
                  ? 'nb-text-accent border-b-2 border-current font-semibold'
                  : 'border-b-2 border-transparent text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              Jalons
              {summary.totalTasks > 0 && (
                <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#8E8E96]">
                  {summary.completedTasks}/{summary.totalTasks}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDetailTab('operations')}
              className={`shrink-0 whitespace-nowrap py-3 text-[13px] font-medium transition-colors ${
                detailTab === 'operations'
                  ? 'nb-text-accent border-b-2 border-current font-semibold'
                  : 'border-b-2 border-transparent text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              Opérations
              {summary.linkedEntries.length > 0 && (
                <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#8E8E96]">
                  {summary.linkedEntries.length}
                </span>
              )}
            </button>
          </div>

          {/* Tab content: Jalons */}
          {detailTab === 'jalons' && (
            <div key={`${project.id}-jalons`} className="nb-subtab-enter p-5 sm:p-6">
              {project.tasks.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  <span className="tabular-nums">
                    {summary.completedTasks}/{summary.totalTasks} validés
                    {summary.estimatedTasksTotal > 0
                      ? ` · Estimé ${formatCurrency(summary.estimatedTasksTotal, currency, true)}`
                      : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    {tasksExceedBudget && (
                      <span className="font-mono font-medium text-[#D97706] tabular-nums dark:text-[#FBBF24]">
                        +{formatCurrency(summary.estimatedTasksTotal - project.budgetLimit, currency, true)} prévu
                      </span>
                    )}
                    {!isTaskFormVisible && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTaskForm(true);
                          window.setTimeout(() => taskInputRef.current?.focus(), 40);
                        }}
                        className="nb-text-accent inline-flex items-center gap-1 font-semibold hover:opacity-80"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Ajouter</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {project.tasks.length > 0 && (
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {project.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex min-h-[48px] items-center justify-between gap-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(project, task.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            task.done
                              ? 'border-[#059669] bg-[#059669] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#0C0C0E]'
                              : 'border-black/[0.18] text-transparent dark:border-white/[0.22]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`truncate text-[13.5px] font-medium ${
                              task.done
                                ? 'text-[#8E8E96] line-through dark:text-[#71717A]'
                                : 'text-[#111113] dark:text-[#F4F4F5]'
                            }`}
                          >
                            {task.title}
                          </div>
                          {typeof task.estimatedCost === 'number' && task.estimatedCost > 0 && (
                            <div className="font-mono text-[11.5px] text-[#6E6E77] tabular-nums dark:text-[#A1A1AA]">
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
                            className="inline-flex h-8 items-center whitespace-nowrap rounded-md border border-black/[0.08] px-2.5 text-[11.5px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                          >
                            Régler
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(project, task.id)}
                          aria-label={`Supprimer ${task.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-md text-[#8E8E96] transition-colors hover:bg-[#FEF2F2] hover:text-[#E11D48] dark:text-[#71717A] dark:hover:bg-[#2A1515] dark:hover:text-[#FB7185]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {isTaskFormVisible && (
                <form
                  onSubmit={(e) => handleAddTask(e, project)}
                  className={`${
                    project.tasks.length > 0
                      ? 'mt-4 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]'
                      : ''
                  } flex flex-col gap-2.5 md:flex-row md:items-center`}
                >
                  <input
                    ref={taskInputRef}
                    type="text"
                    maxLength={80}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Nouveau poste ou jalon (ex. Billets, Matériaux…)"
                    aria-label="Intitulé du poste"
                    className="h-11 w-full rounded-lg border border-black/[0.09] bg-[#FAFAFC] px-3.5 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.1] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30 md:min-w-0 md:flex-1"
                  />
                  <div className="flex w-full items-center gap-2 md:w-auto md:shrink-0">
                    <div className="relative min-w-0 flex-1 md:w-36 md:flex-none">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={taskCostRaw}
                        onChange={(e) => setTaskCostRaw(e.target.value.replace(/[^0-9.,]/g, ''))}
                        placeholder="Coût estimé"
                        aria-label="Coût estimé"
                        className={`h-11 w-full rounded-lg border border-black/[0.09] bg-[#FAFAFC] pl-3.5 font-mono text-[13px] text-[#111113] tabular-nums placeholder:font-sans placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.1] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30 ${
                          currencyMeta.symbol.length >= 3 ? 'pr-14' : 'pr-9'
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[#8E8E96]">
                        {currencyMeta.symbol}
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={!taskTitle.trim()}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#111113] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#27272A] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Ajouter</span>
                    </button>
                    {project.tasks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTaskForm(false);
                          setTaskTitle('');
                          setTaskCostRaw('');
                        }}
                        aria-label="Fermer l’ajout de jalon"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-black/[0.08] text-[#6E6E77] transition-colors hover:bg-[#FAFAFC] hover:text-[#111113] dark:border-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Tab content: Opérations */}
          {detailTab === 'operations' && (
            <div key={`${project.id}-operations`} className="nb-subtab-enter">
              {summary.linkedEntries.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-[13.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                    Aucune opération liée
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    Ajoutez une dépense ou un apport pour suivre l’évolution du budget.
                  </p>
                </div>
              ) : (
                <div className="py-2">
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
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Compact single-row header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour au tableau de bord"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/[0.06] bg-white text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.07] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2.1} />
          </button>
          <h1 className="nb-text-reveal truncate text-[20px] font-bold tracking-[-0.03em] text-[#111113] dark:text-[#F4F4F5] sm:text-[22px]">
            Projets
          </h1>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          aria-label="Nouveau projet"
          title="Nouveau projet"
          className="nb-btn-accent nb-nav-item inline-flex h-10 w-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-semibold transition-all active:scale-[0.985] sm:w-auto sm:px-4"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2.3} />
          <span className="hidden sm:inline">Nouveau projet</span>
        </button>
      </div>

      {/* Quiet single-elevation 4-column KPI strip */}
      <section className="nb-card-3d nb-card-enter nb-stagger-1 grid grid-cols-2 divide-x divide-y divide-black/[0.06] rounded-xl border border-black/[0.06] bg-white dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-[#16161A] sm:grid-cols-4 sm:divide-y-0">
        <div className="p-4 sm:p-5">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Disponible net</p>
          <p
            className={`mt-1.5 truncate font-mono text-[18px] font-bold tracking-[-0.02em] tabular-nums sm:text-[20px] ${
              activeTotals.remaining < 0
                ? 'text-[#E11D48] dark:text-[#FB7185]'
                : 'text-[#059669] dark:text-[#34D399]'
            }`}
          >
            {formatCurrency(activeTotals.remaining, currency, true)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Alloué</p>
          <p className="mt-1.5 truncate font-mono text-[18px] font-bold tracking-[-0.02em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[20px]">
            {formatCurrency(activeTotals.allocated, currency, true)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">Dépensé</p>
          <p className="mt-1.5 truncate font-mono text-[18px] font-bold tracking-[-0.02em] text-[#111113] tabular-nums dark:text-[#F4F4F5] sm:text-[20px]">
            {formatCurrency(activeTotals.spent, currency, true)}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            {activeTotals.incomes > 0 ? 'Apports' : 'Projets actifs'}
          </p>
          <p
            className={`mt-1.5 truncate font-mono text-[18px] font-bold tracking-[-0.02em] tabular-nums sm:text-[20px] ${
              activeTotals.incomes > 0
                ? 'text-[#059669] dark:text-[#34D399]'
                : 'text-[#111113] dark:text-[#F4F4F5]'
            }`}
          >
            {activeTotals.incomes > 0
              ? `+${formatCurrency(activeTotals.incomes, currency, true)}`
              : activeTotals.activeCount}
          </p>
        </div>
      </section>

      {/* Clean underline filter bar */}
      <nav
        aria-label="Filtrer les projets"
        className="flex gap-6 overflow-x-auto border-b border-black/[0.07] dark:border-white/[0.08]"
      >
        {(
          [
            { id: 'actif', label: 'Actifs', count: activeTotals.activeCount },
            { id: 'termine', label: 'Clôturés', count: activeTotals.finishedCount },
            { id: 'all', label: 'Tous', count: projects.length },
          ] as const
        ).map((tab) => {
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                setMobileShowDetail(false);
              }}
              className={`shrink-0 whitespace-nowrap pb-3 text-[13.5px] font-medium transition-colors ${
                active
                  ? 'nb-text-accent border-b-2 border-current font-semibold'
                  : 'border-b-2 border-transparent text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                  active ? 'opacity-80' : 'text-[#8E8E96] dark:text-[#71717A]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Empty State or Airy Master-Detail */}
      {filteredSummaries.length === 0 ? (
        <div
          key={`empty-${statusFilter}`}
          className="nb-subtab-enter flex flex-col items-center rounded-xl border border-black/[0.06] bg-white px-6 py-14 text-center dark:border-white/[0.07] dark:bg-[#16161A]"
        >
          <FolderKanban className="h-7 w-7 text-[#A1A1AA]" strokeWidth={1.7} />
          <h2 className="mt-3 text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
            {projects.length === 0 ? 'Pas encore de projet' : 'Rien dans ce filtre'}
          </h2>
          <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
            Créez un projet (voyage, travaux, événement, équipement) pour suivre son enveloppe et ses dépenses associées.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="nb-btn-accent mt-6 inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>Créer un projet</span>
          </button>
        </div>
      ) : (
        <div
          key={`list-${statusFilter}`}
          className="nb-subtab-enter grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start"
        >
          {/* Master List — single flat container with hairline dividers */}
          <div
            className={`nb-card-enter nb-stagger-2 overflow-hidden rounded-xl border border-black/[0.06] bg-white divide-y divide-black/[0.05] dark:border-white/[0.07] dark:bg-[#16161A] dark:divide-white/[0.06] lg:col-span-4 ${
              mobileShowDetail && selectedSummary ? 'hidden lg:block' : 'block'
            }`}
          >
            {filteredSummaries.map((s) => {
              const isSelected = selectedSummary?.project.id === s.project.id;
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
                    setShowTaskForm(false);
                    setMobileShowDetail(true);
                  }}
                  className={`block w-full border-l-2 px-4 py-4 text-left transition-colors ${
                    isSelected
                      ? 'border-l-[#111113] bg-[#FAFAFC] dark:border-l-[#F4F4F5] dark:bg-[#1C1C22]'
                      : 'border-l-transparent hover:bg-[#FAFAFC]/70 dark:hover:bg-[#1B1B21]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: s.project.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                        {s.project.name}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[11.5px] font-semibold tabular-nums ${
                        s.status === 'exceeded'
                          ? 'text-[#E11D48] dark:text-[#FB7185]'
                          : s.status === 'warning'
                            ? 'text-[#D97706] dark:text-[#FBBF24]'
                            : 'text-[#6E6E77] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {s.percent}%
                    </span>
                  </div>

                  <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.09]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px] tabular-nums text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="font-mono">
                      {formatCurrency(s.spent, currency, true)} / {formatCurrency(s.project.budgetLimit, currency, true)}
                    </span>
                    <span
                      className={
                        s.effectiveRemaining < 0
                          ? 'font-medium text-[#E11D48] dark:text-[#FB7185]'
                          : ''
                      }
                    >
                      {s.totalTasks > 0
                        ? `${s.completedTasks}/${s.totalTasks} jalons`
                        : `${s.linkedEntries.length} op.`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail Panel */}
          <div
            key={selectedSummary?.project.id || 'none'}
            className={`nb-subtab-enter lg:col-span-8 ${
              mobileShowDetail && selectedSummary ? 'block' : 'hidden lg:block'
            }`}
          >
            {selectedSummary && renderProjectDetail(selectedSummary)}
          </div>
        </div>
      )}

      {/* Manage Project Sheet */}
      <BottomSheetModal
        open={Boolean(manageProject)}
        onClose={() => {
          setManageProject(null);
          setConfirmDeleteId(null);
        }}
        title={manageProject?.name || 'Gérer le projet'}
      >
        {manageProject && (
          <div className="space-y-1">
            {confirmDeleteId === manageProject.id ? (
              <div className="space-y-4 py-1">
                <p className="text-[13px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                  Supprimer définitivement <strong className="text-[#111113] dark:text-[#F4F4F5]">{manageProject.name}</strong> ? Les opérations déjà enregistrées resteront dans votre journal.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="h-10 rounded-lg px-4 text-[13px] font-medium text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteProject(manageProject.id);
                      setConfirmDeleteId(null);
                      setManageProject(null);
                      setMobileShowDetail(false);
                    }}
                    className="h-10 rounded-lg bg-[#DC2626] px-4 text-[13px] font-semibold text-white hover:bg-[#B91C1C]"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const p = manageProject;
                    setManageProject(null);
                    openEditModal(p);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                >
                  <Pencil className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                  <span>Modifier les détails</span>
                </button>

                {manageProject.status === 'actif' ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeProjectStatus(manageProject, 'termine');
                      setManageProject(null);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#059669] transition-colors hover:bg-[#F7F7FA] dark:text-[#34D399] dark:hover:bg-[#1F1F26]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Marquer comme terminé</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeProjectStatus(manageProject, 'actif');
                      setManageProject(null);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                    <span>Réactiver le projet</span>
                  </button>
                )}

                {manageProject.status !== 'archive' && (
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeProjectStatus(manageProject, 'archive');
                      setManageProject(null);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                  >
                    <Archive className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                    <span>Archiver</span>
                  </button>
                )}

                <div className="my-2 border-t border-black/[0.06] dark:border-white/[0.07]" />

                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(manageProject.id)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] dark:text-[#FCA5A5] dark:hover:bg-[#2A1515]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>Supprimer le projet</span>
                </button>
              </>
            )}
          </div>
        )}
      </BottomSheetModal>

      {/* Create / Edit Project Bottom Sheet */}
      <BottomSheetModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProject ? 'Modifier le projet' : 'Nouveau projet'}
      >
        <form onSubmit={handleSubmitProject} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="project-name"
              className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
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
              className="h-11 w-full rounded-lg border border-black/[0.1] bg-white px-3.5 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
            />
          </div>

          <div>
            <label
              htmlFor="project-budget"
              className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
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
                className="h-12 w-full rounded-lg border border-black/[0.1] bg-white pl-3.5 pr-14 font-mono text-xl font-bold text-[#111113] tabular-nums placeholder:text-[#B4B4BE] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:placeholder:text-[#52525B] dark:focus:border-white/30"
              />
              <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                {currencyMeta.symbol}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="project-wallet"
                className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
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
                className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
              >
                Échéance (optionnel)
              </label>
              <input
                id="project-deadline"
                type="date"
                value={deadlineInput}
                onChange={(e) => setDeadlineInput(e.target.value)}
                className="h-11 w-full rounded-lg border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#111113] tabular-nums focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
              />
            </div>
          </div>

          <div>
            <span className="mb-2 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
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
                    className={`flex h-9 w-9 items-center justify-center rounded-lg transition-transform ${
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
              className="mb-1.5 block text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]"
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
              className="w-full resize-none rounded-lg border border-black/[0.1] bg-white px-3.5 py-2.5 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]"
            >
              {formError}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="submit"
              className="nb-btn-accent flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-[13px] font-semibold"
            >
              <Check className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>{editingProject ? 'Enregistrer' : 'Créer le projet'}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-black/[0.08] px-4 text-[13px] font-medium text-[#52525B] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26]"
            >
              Annuler
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
}
