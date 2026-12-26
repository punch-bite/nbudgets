import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FolderPlus,
  Link2,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { ListCardWireframe, WireframeBlock, WireframeRegion } from './Wireframe';
import {
  CURRENCIES,
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  Expense,
  RecurringRule,
  ReminderTask,
  SavedInvoiceRecord,
  WalletAccount,
  getAllCategories,
  getCategoryMeta,
  isIncomeEntry,
} from '../types/expense';
import { formatCurrency, MONTH_NAMES_FR, parseAmountInput } from '../utils/format';
import { buildLocalBackupPayload, parseBackupJson } from '../utils/hiveDb';
import {
  GoogleAuthUser,
  clearCachedAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../utils/googleAuth';
import {
  AgencyBudgetSettings,
  AgencyDriveFolder,
  AgencyFileItem,
  AgencyManifest,
  AgencyMember,
  AgencyMemberRole,
  DrivePermissionEntry,
  createAgency,
  createAgencyActivityEntry,
  deleteAgencyFile,
  deleteAgencyFolder,
  downloadAgencyFileText,
  extractFolderIdFromInput,
  inviteAgencyMember,
  isAuthExpiredError,
  listAccessibleAgencies,
  listAgencyFiles,
  listFolderPermissions,
  removeAgencyMember,
  resolveAgencyByFolderId,
  updateAgencyBudgets,
  updateAgencyExportFile,
  updateAgencyManifest,
  uploadAgencyExport,
} from '../utils/googleDriveAgency';
import { exportAgencyReportCsv } from '../utils/agencyExport';
import {
  recordAgencyInvitationToService,
  syncAgencyWorkspaceToService,
} from '../services/agenciesClient';
import { AgencyStockSection } from './AgencyStockSection';
import {
  AgencyStockQuickSummary,
  AgencySubTab,
  AgencyWorkspacePanel,
} from './AgencyWorkspacePanel';
import { BottomSheetModal } from './BottomSheetModal';
import { CategoryIcon } from './CategoryIcon';
import { SelectField } from './SelectField';

interface AgenciesViewProps {
  expenses: Expense[];
  currency: CurrencyCode;
  reminders: ReminderTask[];
  wallets: WalletAccount[];
  recurringRules: RecurringRule[];
  invoices: SavedInvoiceRecord[];
  customCategories: CustomCategory[];
  onImportJson: (rawText: string) => Promise<number>;
  onBack: () => void;
  onNotify?: (message: string) => void;
  controlledSubTab?: AgencySubTab;
  onSubTabChange?: (tab: AgencySubTab) => void;
  hideSubTabBar?: boolean;
}

type ConfirmAction =
  | { kind: 'overwrite'; file: AgencyFileItem }
  | { kind: 'deleteFile'; file: AgencyFileItem }
  | { kind: 'removeMember'; member: AgencyMember }
  | { kind: 'deleteAgency'; agency: AgencyDriveFolder }
  | { kind: 'resetBudgets'; agency: AgencyDriveFolder };

interface ImportPreviewState {
  file: AgencyFileItem;
  rawText: string;
  expensesCount: number;
  remindersCount: number;
  walletsCount: number;
  projectsCount: number;
  recurringCount: number;
  invoicesCount: number;
  categoriesCount: number;
  hasBudgets: boolean;
  hasSavingsGoal: boolean;
  currency?: CurrencyCode;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} Mo`;
}

function formatShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function getRoleLabel(role: AgencyMemberRole): string {
  if (role === 'owner') return 'Propriétaire';
  if (role === 'writer') return 'Éditeur';
  return 'Lecteur';
}

function buildInviteMessage(agency: AgencyDriveFolder, role: 'writer' | 'reader'): string {
  const folderUrl =
    agency.webViewLink || `https://drive.google.com/drive/folders/${agency.folderId}`;
  const appUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const roleText = role === 'writer' ? 'Éditeur (lecture et modifications)' : 'Lecteur (consultation)';
  return [
    `Bonjour,`,
    ``,
    `Vous êtes invité(e) à rejoindre l’agence « ${agency.manifest.name} » sur N Budget en tant que ${roleText}.`,
    ``,
    `1. Connectez-vous avec votre compte Google dans N Budget${appUrl ? ` (${appUrl})` : ''} → onglet Agences.`,
    `2. Cliquez sur « Rejoindre par lien / ID » et collez le lien ou l’identifiant ci-dessous :`,
    `Lien Google Drive : ${folderUrl}`,
    `Identifiant dossier : ${agency.folderId}`,
    agency.manifest.code ? `Code d’agence : ${agency.manifest.code}` : '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

function buildInviteMailtoUrl(
  email: string,
  agency: AgencyDriveFolder,
  role: 'writer' | 'reader'
): string {
  const subject = `[N Budget] Invitation à l’agence « ${agency.manifest.name} »`;
  const body = buildInviteMessage(agency, role);
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function GoogleSignInButton({
  onClick,
  disabled,
  label = 'Se connecter avec Google',
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 items-center justify-center gap-3 rounded-md border border-[#DADCE0] bg-white px-5 text-[13.5px] font-medium text-[#1F1F1F] shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#3C4043] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1F1F24]"
    >
      <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function AgenciesView({
  expenses,
  currency,
  reminders,
  wallets,
  recurringRules,
  invoices,
  customCategories,
  onImportJson,
  onBack,
  onNotify,
  controlledSubTab,
  onSubTabChange,
  hideSubTabBar = false,
}: AgenciesViewProps) {
  const [googleUser, setGoogleUser] = useState<GoogleAuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authExpired, setAuthExpired] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [agencies, setAgencies] = useState<AgencyDriveFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [loadingAgencies, setLoadingAgencies] = useState(false);

  const [files, setFiles] = useState<AgencyFileItem[]>([]);
  const [permissions, setPermissions] = useState<DrivePermissionEntry[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [driveError, setDriveError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Create / Join forms
  const [panelMode, setPanelMode] = useState<'none' | 'create' | 'join'>('none');
  const [newAgencyName, setNewAgencyName] = useState('');
  const [newAgencyDesc, setNewAgencyDesc] = useState('');
  const [creatingAgency, setCreatingAgency] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joiningAgency, setJoiningAgency] = useState(false);

  // Export & Invite forms
  const [exportLabel, setExportLabel] = useState('');
  const [exporting, setExporting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'writer' | 'reader'>('writer');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [lastInvited, setLastInvited] = useState<{
    email: string;
    role: 'writer' | 'reader';
    emailSent: boolean;
    alreadyMember: boolean;
  } | null>(null);

  // Confirmation & Import Preview modals
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewState | null>(null);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [applyingImport, setApplyingImport] = useState(false);

  // Per-agency budget tracking & editor
  const nowDate = useMemo(() => new Date(), []);
  const [budgetYear, setBudgetYear] = useState<number>(nowDate.getFullYear());
  const [budgetMonth, setBudgetMonth] = useState<number>(nowDate.getMonth());
  const [budgetSource, setBudgetSource] = useState<string>('local');
  const [driveSourceExpenses, setDriveSourceExpenses] = useState<Expense[] | null>(null);
  const [driveSourceLabel, setDriveSourceLabel] = useState<string>('');
  const [loadingBudgetSource, setLoadingBudgetSource] = useState(false);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [draftBudgetCurrency, setDraftBudgetCurrency] = useState<CurrencyCode>(currency);
  const [draftGlobalMonthly, setDraftGlobalMonthly] = useState('');
  const [draftByCategory, setDraftByCategory] = useState<Record<string, string>>({});
  const [savingBudgets, setSavingBudgets] = useState(false);
  const [budgetFormError, setBudgetFormError] = useState<string | null>(null);
  const [internalSubTab, setInternalSubTab] = useState<AgencySubTab>('apercu');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = useCallback(
    (next: AgencySubTab) => {
      setInternalSubTab(next);
      onSubTabChange?.(next);
    },
    [onSubTabChange]
  );
  const [manageSheetOpen, setManageSheetOpen] = useState(false);
  const [stockQuickSummary, setStockQuickSummary] = useState<AgencyStockQuickSummary | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const notify = useCallback(
    (msg: string) => {
      onNotify?.(msg);
    },
    [onNotify]
  );

  const copyText = useCallback(
    async (value: string, key: string, label: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopiedKey(key);
        notify(`${label} copié`);
        window.setTimeout(() => {
          if (mountedRef.current) setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1800);
      } catch {
        notify('Copie impossible pour le moment');
      }
    },
    [notify]
  );

  const handleExpiredToken = useCallback(() => {
    clearCachedAccessToken();
    setAccessToken(null);
    setAuthExpired(true);
    setDriveError('Votre session Google Drive a expiré. Reconnectez-vous pour continuer.');
  }, []);

  const handleDriveFailure = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (isAuthExpiredError(err)) {
        handleExpiredToken();
        return;
      }
      const message = err instanceof Error && err.message ? err.message : fallbackMessage;
      setDriveError(message);
    },
    [handleExpiredToken]
  );

  const buildBackupJsonString = useCallback((): string => {
    // Personal budgets, savingsGoal, and projects are intentionally excluded
    // (and projectId stripped from operations) so agency exports never share
    // or affect a member's personal budget prévisionnel or personal projects.
    const agencyExpenses = expenses.map(({ projectId: _ignoredProjectId, ...rest }) => rest);
    const payload = buildLocalBackupPayload(agencyExpenses, currency, reminders, {
      wallets,
      recurring: recurringRules,
      invoices,
      customCategories,
    });
    return JSON.stringify(payload, null, 2);
  }, [
    expenses,
    currency,
    reminders,
    wallets,
    recurringRules,
    invoices,
    customCategories,
  ]);

  const loadAgencyDetails = useCallback(
    async (token: string, folderId: string) => {
      setLoadingDetails(true);
      try {
        const [nextFiles, nextPerms] = await Promise.all([
          listAgencyFiles(token, folderId),
          listFolderPermissions(token, folderId).catch((err) => {
            if (isAuthExpiredError(err)) throw err;
            return [] as DrivePermissionEntry[];
          }),
        ]);
        if (!mountedRef.current) return;
        setFiles(nextFiles);
        setPermissions(nextPerms);
      } catch (err) {
        if (!mountedRef.current) return;
        handleDriveFailure(err, 'Impossible de charger les fichiers de cette agence.');
      } finally {
        if (mountedRef.current) setLoadingDetails(false);
      }
    },
    [handleDriveFailure]
  );

  const loadAgencies = useCallback(
    async (token: string, email: string, preferFolderId?: string | null) => {
      setLoadingAgencies(true);
      setDriveError(null);
      try {
        const list = await listAccessibleAgencies(token, email);
        if (!mountedRef.current) return;
        setAgencies(list);
        setAuthExpired(false);
        for (const item of list.slice(0, 10)) {
          void syncAgencyWorkspaceToService({
            id: item.manifest.id || item.folderId,
            name: item.manifest.name,
            currency,
            ownerEmail: item.manifest.ownerEmail || email,
            memberCount: item.manifest.members?.length || 1,
            projectCount: item.manifest.projects?.length || 0,
          });
        }

        setSelectedFolderId((current) => {
          const target = preferFolderId || current;
          if (target && list.some((a) => a.folderId === target)) {
            return target;
          }
          return list[0]?.folderId || null;
        });
      } catch (err) {
        if (!mountedRef.current) return;
        handleDriveFailure(err, 'Impossible de lire vos agences Google Drive.');
      } finally {
        if (mountedRef.current) setLoadingAgencies(false);
      }
    },
    [handleDriveFailure, currency]
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        if (!mountedRef.current) return;
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
        setAuthExpired(false);
        setIsCheckingAuth(false);
      },
      () => {
        if (!mountedRef.current) return;
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!accessToken || !googleUser?.email) return;
    void loadAgencies(accessToken, googleUser.email);
  }, [accessToken, googleUser?.email, loadAgencies]);

  useEffect(() => {
    if (!accessToken || !selectedFolderId) {
      setFiles([]);
      setPermissions([]);
      return;
    }
    void loadAgencyDetails(accessToken, selectedFolderId);
  }, [accessToken, selectedFolderId, loadAgencyDetails]);

  const selectedAgency = useMemo(
    () => agencies.find((a) => a.folderId === selectedFolderId) || null,
    [agencies, selectedFolderId]
  );

  const syncedMembers = useMemo<AgencyMember[]>(() => {
    if (!selectedAgency) return [];
    const byEmail = new Map<string, AgencyMember>();
    for (const m of selectedAgency.manifest.members) {
      byEmail.set(m.email.toLowerCase(), m);
    }
    for (const perm of permissions) {
      if (perm.type !== 'user' || !perm.emailAddress) continue;
      const key = perm.emailAddress.toLowerCase();
      const role: AgencyMemberRole =
        perm.role === 'owner' ? 'owner' : perm.role === 'writer' || perm.role === 'fileOrganizer' || perm.role === 'organizer' ? 'writer' : 'reader';
      const existing = byEmail.get(key);
      if (existing) {
        byEmail.set(key, {
          ...existing,
          role: existing.role === 'owner' ? 'owner' : role,
          permissionId: perm.id,
        });
      } else {
        byEmail.set(key, {
          email: key,
          role,
          addedAt: selectedAgency.manifest.updatedAt,
          permissionId: perm.id,
        });
      }
    }
    return Array.from(byEmail.values()).sort((a, b) => {
      const rank = { owner: 0, writer: 1, reader: 2 };
      return rank[a.role] - rank[b.role] || a.email.localeCompare(b.email);
    });
  }, [selectedAgency, permissions]);

  const handleSignIn = async (forceConsent = false) => {
    setSigningIn(true);
    setAuthError(null);
    setDriveError(null);
    try {
      const { user, accessToken: token } = await googleSignIn({ forceConsent });
      if (!mountedRef.current) return;
      setGoogleUser(user);
      setAccessToken(token);
      setNeedsAuth(false);
      setAuthExpired(false);
      notify('Connecté à Google Drive');
    } catch (err) {
      if (!mountedRef.current) return;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'La connexion Google a été annulée ou refusée.';
      setAuthError(message);
    } finally {
      if (mountedRef.current) setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await googleSignOut();
    } finally {
      if (!mountedRef.current) return;
      setGoogleUser(null);
      setAccessToken(null);
      setAgencies([]);
      setSelectedFolderId(null);
      setFiles([]);
      setPermissions([]);
      setNeedsAuth(true);
      setAuthExpired(false);
      setDriveError(null);
      setPanelMode('none');
      notify('Déconnecté de Google Drive');
    }
  };

  const handleRefresh = async () => {
    if (!accessToken || !googleUser?.email) return;
    await loadAgencies(accessToken, googleUser.email, selectedFolderId);
    if (selectedFolderId) {
      await loadAgencyDetails(accessToken, selectedFolderId);
    }
    notify('Agences actualisées');
  };

  const handleCreateAgency = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !googleUser?.email) return;
    if (!newAgencyName.trim()) {
      setDriveError('Indiquez un nom d’agence.');
      return;
    }
    setCreatingAgency(true);
    setDriveError(null);
    try {
      const created = await createAgency(accessToken, {
        name: newAgencyName,
        description: newAgencyDesc,
        ownerEmail: googleUser.email,
        ownerName: googleUser.displayName || googleUser.email.split('@')[0] || '',
      });
      if (!mountedRef.current) return;
      setAgencies((prev) => [created, ...prev.filter((a) => a.folderId !== created.folderId)]);
      setSelectedFolderId(created.folderId);
      setNewAgencyName('');
      setNewAgencyDesc('');
      setPanelMode('none');
      void syncAgencyWorkspaceToService({
        id: created.manifest.id || created.folderId,
        name: created.manifest.name,
        currency,
        ownerEmail: created.manifest.ownerEmail || googleUser.email,
        memberCount: created.manifest.members?.length || 1,
        projectCount: created.manifest.projects?.length || 0,
      });
      notify(`Agence « ${created.manifest.name} » créée sur Drive`);
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(err, 'Impossible de créer l’agence sur Google Drive.');
    } finally {
      if (mountedRef.current) setCreatingAgency(false);
    }
  };

  const handleJoinAgency = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !googleUser?.email) return;
    const folderId = extractFolderIdFromInput(joinInput);
    if (!folderId) {
      setDriveError('Collez un lien de dossier Google Drive valide ou son identifiant.');
      return;
    }
    setJoiningAgency(true);
    setDriveError(null);
    try {
      const resolved = await resolveAgencyByFolderId(accessToken, folderId, googleUser.email);
      if (!mountedRef.current) return;
      setAgencies((prev) => [resolved, ...prev.filter((a) => a.folderId !== resolved.folderId)]);
      setSelectedFolderId(resolved.folderId);
      setJoinInput('');
      setPanelMode('none');
      void syncAgencyWorkspaceToService({
        id: resolved.manifest.id || resolved.folderId,
        name: resolved.manifest.name,
        currency,
        ownerEmail: resolved.manifest.ownerEmail || googleUser.email,
        memberCount: resolved.manifest.members?.length || 1,
        projectCount: resolved.manifest.projects?.length || 0,
      });
      notify(`Agence « ${resolved.manifest.name} » ajoutée`);
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(
        err,
        'Impossible d’accéder à ce dossier. Vérifiez que le propriétaire vous a partagé l’accès.'
      );
    } finally {
      if (mountedRef.current) setJoiningAgency(false);
    }
  };

  const handleExportToAgency = async () => {
    if (!accessToken || !selectedAgency) return;
    setExporting(true);
    setDriveError(null);
    try {
      const content = buildBackupJsonString();
      const uploaded = await uploadAgencyExport(accessToken, selectedAgency, content, exportLabel);
      if (!mountedRef.current) return;
      setFiles((prev) => [uploaded, ...prev]);
      setExportLabel('');
      notify('Sauvegarde envoyée dans le dossier d’agence');
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(err, 'Impossible d’envoyer le fichier exporté vers Google Drive.');
    } finally {
      if (mountedRef.current) setExporting(false);
    }
  };

  const handleInviteMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedAgency) return;
    const trimmedEmail = inviteEmail.trim().toLowerCase();
    if (!trimmedEmail) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setInviteError('Indiquez une adresse e-mail valide (ex. collaborateur@gmail.com).');
      return;
    }

    setInviting(true);
    setInviteError(null);
    setLastInvited(null);
    setDriveError(null);
    try {
      const result = await inviteAgencyMember(
        accessToken,
        selectedAgency,
        trimmedEmail,
        inviteRole
      );
      if (!mountedRef.current) return;
      setAgencies((prev) =>
        prev.map((a) => (a.folderId === result.agency.folderId ? result.agency : a))
      );
      setInviteEmail('');
      setLastInvited({
        email: trimmedEmail,
        role: inviteRole,
        emailSent: result.emailSent,
        alreadyMember: result.alreadyMember,
      });
      await loadAgencyDetails(accessToken, result.agency.folderId);
      void recordAgencyInvitationToService({
        workspaceId: result.agency.manifest.id || result.agency.folderId,
        workspaceName: result.agency.manifest.name,
        email: trimmedEmail,
        role: inviteRole,
      });
      notify(
        result.alreadyMember
          ? 'Rôle du membre mis à jour'
          : result.emailSent
            ? 'Invitation Google Drive envoyée'
            : 'Accès Drive accordé. Vous pouvez envoyer le récapitulatif par e-mail'
      );
    } catch (err) {
      if (!mountedRef.current) return;
      if (isAuthExpiredError(err)) {
        handleExpiredToken();
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Impossible d’inviter ce membre sur le dossier Google Drive.';
      setInviteError(message);
    } finally {
      if (mountedRef.current) setInviting(false);
    }
  };

  const handlePrepareImport = async (file: AgencyFileItem) => {
    if (!accessToken) return;
    setImportingFileId(file.id);
    setDriveError(null);
    try {
      const rawText = await downloadAgencyFileText(accessToken, file.id);
      const parsed = parseBackupJson(rawText);
      if (!mountedRef.current) return;
      setImportPreview({
        file,
        rawText,
        expensesCount: parsed.expenses.length,
        remindersCount: parsed.reminders.length,
        walletsCount: parsed.wallets.length,
        projectsCount: parsed.projects.length,
        recurringCount: parsed.recurring.length,
        invoicesCount: parsed.invoices.length,
        categoriesCount: parsed.customCategories.length,
        hasBudgets: Boolean(parsed.budgets),
        hasSavingsGoal: Boolean(parsed.savingsGoal),
        currency: parsed.currency,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(err, 'Ce fichier ne correspond pas à un export N Budget valide.');
    } finally {
      if (mountedRef.current) setImportingFileId(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setApplyingImport(true);
    try {
      await onImportJson(importPreview.rawText);
      if (!mountedRef.current) return;
      setImportPreview(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setDriveError(err instanceof Error ? err.message : 'Échec de l’importation.');
    } finally {
      if (mountedRef.current) setApplyingImport(false);
    }
  };

  const handleDownloadFile = async (file: AgencyFileItem) => {
    if (!accessToken) return;
    setDownloadingFileId(file.id);
    setDriveError(null);
    try {
      const text = await downloadAgencyFileText(accessToken, file.id);
      const blob = new Blob([text], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name.endsWith('.json') ? file.name : `${file.name}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      notify('Fichier téléchargé');
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(err, 'Impossible de télécharger ce fichier depuis Google Drive.');
    } finally {
      if (mountedRef.current) setDownloadingFileId(null);
    }
  };

  const handleExecuteConfirm = async () => {
    if (!confirmAction || !accessToken) return;
    setConfirmBusy(true);
    setDriveError(null);
    try {
      if (confirmAction.kind === 'overwrite') {
        const content = buildBackupJsonString();
        await updateAgencyExportFile(accessToken, confirmAction.file.id, content);
        if (selectedAgency) {
          await loadAgencyDetails(accessToken, selectedAgency.folderId);
        }
        notify('Fichier d’agence mis à jour');
      } else if (confirmAction.kind === 'deleteFile') {
        await deleteAgencyFile(accessToken, confirmAction.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== confirmAction.file.id));
        notify('Fichier supprimé du dossier Drive');
      } else if (confirmAction.kind === 'removeMember' && selectedAgency) {
        const updated = await removeAgencyMember(
          accessToken,
          selectedAgency,
          confirmAction.member.email,
          confirmAction.member.permissionId
        );
        setAgencies((prev) =>
          prev.map((a) => (a.folderId === updated.folderId ? updated : a))
        );
        await loadAgencyDetails(accessToken, updated.folderId);
        notify('Accès membre retiré');
      } else if (confirmAction.kind === 'deleteAgency') {
        await deleteAgencyFolder(accessToken, confirmAction.agency.folderId);
        const remaining = agencies.filter((a) => a.folderId !== confirmAction.agency.folderId);
        setAgencies(remaining);
        setSelectedFolderId(remaining[0]?.folderId || null);
        notify('Dossier d’agence supprimé');
      } else if (confirmAction.kind === 'resetBudgets') {
        const updated = await updateAgencyBudgets(accessToken, confirmAction.agency, undefined);
        setAgencies((prev) =>
          prev.map((a) => (a.folderId === updated.folderId ? updated : a))
        );
        setBudgetModalOpen(false);
        notify('Budgets de l’agence réinitialisés');
      }
      if (mountedRef.current) setConfirmAction(null);
    } catch (err) {
      if (!mountedRef.current) return;
      if (confirmAction.kind === 'overwrite' && !isAuthExpiredError(err)) {
        const status = (err as { status?: number })?.status;
        if (status === 403 || status === 404) {
          setDriveError(
            'Impossible d’écraser un fichier créé par un autre compte. Utilisez « Exporter vers l’agence » pour publier une nouvelle version.'
          );
          setConfirmAction(null);
          return;
        }
      }
      if (confirmAction.kind === 'resetBudgets' && !isAuthExpiredError(err)) {
        const status = (err as { status?: number })?.status;
        if (status === 403 || status === 404) {
          setDriveError(
            'Seul le propriétaire de l’agence peut modifier ou réinitialiser le fichier de configuration Google Drive.'
          );
          setConfirmAction(null);
          return;
        }
      }
      handleDriveFailure(err, 'Action impossible sur Google Drive.');
      setConfirmAction(null);
    } finally {
      if (mountedRef.current) setConfirmBusy(false);
    }
  };

  // Reset budget comparison source & invite banner when changing agency
  useEffect(() => {
    setBudgetSource('local');
    setDriveSourceExpenses(null);
    setDriveSourceLabel('');
    setInviteError(null);
    setLastInvited(null);
    setStockQuickSummary(null);
  }, [selectedFolderId]);

  const allCategories = useMemo(() => getAllCategories(customCategories), [customCategories]);

  const agencyBudgets = selectedAgency?.manifest.budgets;
  const budgetCurrency: CurrencyCode = agencyBudgets?.currency || currency;
  const budgetMonthPrefix = `${budgetYear}-${String(budgetMonth + 1).padStart(2, '0')}`;
  const budgetMonthLabel = `${MONTH_NAMES_FR[budgetMonth]} ${budgetYear}`;

  const activeExpensesForBudget = useMemo(() => {
    if (budgetSource !== 'local' && driveSourceExpenses) {
      return driveSourceExpenses;
    }
    return expenses;
  }, [budgetSource, driveSourceExpenses, expenses]);

  const budgetMetrics = useMemo(() => {
    let totalSpent = 0;
    const byCat: Record<string, number> = {};
    let entryCount = 0;

    for (const item of activeExpensesForBudget) {
      if (isIncomeEntry(item)) continue;
      if (!item.date.startsWith(budgetMonthPrefix)) continue;
      totalSpent += item.amount;
      byCat[item.category] = (byCat[item.category] || 0) + item.amount;
      entryCount += 1;
    }

    const categoryRows = Object.entries(agencyBudgets?.byCategory || {})
      .filter(([, limit]) => limit > 0)
      .map(([catId, limit]) => {
        const spent = byCat[catId] || 0;
        const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
        return {
          catId,
          limit,
          spent,
          pct,
          remaining: limit - spent,
          meta: getCategoryMeta(catId, customCategories),
        };
      })
      .sort((a, b) => b.pct - a.pct || b.spent - a.spent);

    const globalLimit = agencyBudgets?.globalMonthly;
    const globalPct = globalLimit && globalLimit > 0 ? Math.round((totalSpent / globalLimit) * 100) : 0;
    const sumCategoryLimits = categoryRows.reduce((acc, r) => acc + r.limit, 0);

    return {
      totalSpent,
      entryCount,
      globalLimit,
      globalPct,
      globalRemaining: globalLimit !== undefined ? globalLimit - totalSpent : undefined,
      categoryRows,
      sumCategoryLimits,
    };
  }, [activeExpensesForBudget, budgetMonthPrefix, agencyBudgets, customCategories]);

  const handleShiftBudgetMonth = (delta: number) => {
    const d = new Date(budgetYear, budgetMonth + delta, 1);
    setBudgetYear(d.getFullYear());
    setBudgetMonth(d.getMonth());
  };

  const handleSelectBudgetSource = async (nextSource: string) => {
    if (nextSource === 'local') {
      setBudgetSource('local');
      setDriveSourceExpenses(null);
      setDriveSourceLabel('');
      return;
    }
    if (!accessToken) return;
    const targetFile = files.find((f) => f.id === nextSource);
    if (!targetFile) return;

    setLoadingBudgetSource(true);
    setDriveError(null);
    try {
      const rawText = await downloadAgencyFileText(accessToken, targetFile.id);
      const parsed = parseBackupJson(rawText);
      if (!mountedRef.current) return;
      setDriveSourceExpenses(parsed.expenses);
      setDriveSourceLabel(targetFile.name);
      setBudgetSource(targetFile.id);
    } catch (err) {
      if (!mountedRef.current) return;
      handleDriveFailure(err, 'Impossible de lire cet export pour le suivi budgétaire.');
      setBudgetSource('local');
      setDriveSourceExpenses(null);
      setDriveSourceLabel('');
    } finally {
      if (mountedRef.current) setLoadingBudgetSource(false);
    }
  };

  const openBudgetEditor = () => {
    const current = selectedAgency?.manifest.budgets;
    setDraftBudgetCurrency(current?.currency || currency);
    setDraftGlobalMonthly(
      current?.globalMonthly !== undefined ? String(current.globalMonthly) : ''
    );
    const nextCatDraft: Record<string, string> = {};
    for (const cat of allCategories) {
      const val = current?.byCategory?.[cat.id];
      nextCatDraft[cat.id] = val !== undefined ? String(val) : '';
    }
    setDraftByCategory(nextCatDraft);
    setBudgetFormError(null);
    setBudgetModalOpen(true);
  };

  const handleSaveAgencyBudgets = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedAgency) return;

    const trimmedGlobal = draftGlobalMonthly.trim();
    let parsedGlobal: number | undefined;
    if (trimmedGlobal !== '') {
      const val = parseAmountInput(trimmedGlobal);
      if (!Number.isFinite(val) || val <= 0) {
        setBudgetFormError('Le plafond global mensuel doit être un montant positif.');
        return;
      }
      parsedGlobal = val;
    }

    const byCategory: Record<string, number> = {};
    for (const [catId, raw] of Object.entries(draftByCategory)) {
      const clean = raw.trim();
      if (!clean) continue;
      const val = parseAmountInput(clean);
      if (!Number.isFinite(val) || val <= 0) {
        const meta = getCategoryMeta(catId, customCategories);
        setBudgetFormError(`Le montant pour « ${meta.label} » doit être positif.`);
        return;
      }
      byCategory[catId] = val;
    }

    if (parsedGlobal === undefined && Object.keys(byCategory).length === 0) {
      setBudgetFormError('Renseignez au moins un plafond global ou une catégorie.');
      return;
    }

    const nextBudgets: AgencyBudgetSettings = {
      globalMonthly: parsedGlobal,
      byCategory,
      currency: draftBudgetCurrency,
      updatedAt: new Date().toISOString(),
      updatedBy: googleUser?.displayName || googleUser?.email || undefined,
    };

    setSavingBudgets(true);
    setBudgetFormError(null);
    setDriveError(null);
    try {
      const updated = await updateAgencyBudgets(accessToken, selectedAgency, nextBudgets);
      if (!mountedRef.current) return;
      setAgencies((prev) =>
        prev.map((a) => (a.folderId === updated.folderId ? updated : a))
      );
      setBudgetModalOpen(false);
      notify('Budget de l’agence enregistré sur Google Drive');
    } catch (err) {
      if (!mountedRef.current) return;
      if (isAuthExpiredError(err)) {
        setBudgetModalOpen(false);
        handleExpiredToken();
        return;
      }
      const status = (err as { status?: number })?.status;
      if (status === 403 || status === 404) {
        setBudgetFormError(
          'Seul le propriétaire du dossier Drive peut modifier le budget enregistré dans le manifeste d’agence.'
        );
        return;
      }
      setBudgetFormError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer le budget sur Drive.'
      );
    } finally {
      if (mountedRef.current) setSavingBudgets(false);
    }
  };

  const handleSaveManifestPatch = useCallback(
    async (
      patch: Partial<
        Pick<AgencyManifest, 'projects' | 'pooledBudgets' | 'expenses' | 'budgets' | 'activity'>
      >,
      activityText: string
    ): Promise<boolean> => {
      if (!accessToken || !selectedAgency) return false;
      setDriveError(null);
      try {
        const actor =
          googleUser?.displayName || googleUser?.email || selectedAgency.manifest.ownerEmail || 'Membre';
        const activityEntry = createAgencyActivityEntry(actor, activityText);
        const updated = await updateAgencyManifest(
          accessToken,
          selectedAgency,
          patch,
          activityEntry
        );
        if (!mountedRef.current) return false;
        setAgencies((prev) =>
          prev.map((a) => (a.folderId === updated.folderId ? updated : a))
        );
        notify(activityText);
        return true;
      } catch (err) {
        if (!mountedRef.current) return false;
        if (isAuthExpiredError(err)) {
          handleExpiredToken();
          return false;
        }
        const status = (err as { status?: number })?.status;
        if (status === 403 || status === 404) {
          setDriveError(
            'Seul le propriétaire du dossier Google Drive peut modifier le manifeste partagé de l’agence.'
          );
          return false;
        }
        handleDriveFailure(err, 'Impossible d’enregistrer les modifications sur Google Drive.');
        return false;
      }
    },
    [accessToken, selectedAgency, googleUser, notify, handleExpiredToken, handleDriveFailure]
  );

  const handleExportAgencyCsv = useCallback(() => {
    if (!selectedAgency) return;
    exportAgencyReportCsv(selectedAgency, currency, customCategories);
    notify('Bilan tableur de l’agence téléchargé');
  }, [selectedAgency, currency, customCategories, notify]);

  const memberStatsByEmail = useMemo(() => {
    const map = new Map<string, { projectsCount: number; contributed: number }>();
    if (!selectedAgency) return map;
    for (const p of selectedAgency.manifest.projects || []) {
      if (!p.ownerEmail) continue;
      const key = p.ownerEmail.toLowerCase();
      const cur = map.get(key) || { projectsCount: 0, contributed: 0 };
      cur.projectsCount += 1;
      map.set(key, cur);
    }
    for (const pb of selectedAgency.manifest.pooledBudgets || []) {
      for (const c of pb.contributions) {
        const key = c.memberEmail.toLowerCase();
        const cur = map.get(key) || { projectsCount: 0, contributed: 0 };
        cur.contributed += c.amount;
        map.set(key, cur);
      }
    }
    return map;
  }, [selectedAgency]);

  const canWrite = selectedAgency?.myRole === 'owner' || selectedAgency?.myRole === 'writer';
  const isOwner = Boolean(selectedAgency?.isOwner);

  const userInitial = (googleUser?.displayName || googleUser?.email || 'G')
    .slice(0, 1)
    .toUpperCase();

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4">
      {/* Compact corporate header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour au tableau de bord"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} />
          </button>

          {!isCheckingAuth && !needsAuth && agencies.length > 0 ? (
            <div className="min-w-0 flex-1 max-w-[260px]">
              <SelectField
                compact
                value={selectedFolderId || ''}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                aria-label="Sélectionner une agence"
              >
                {agencies.map((agency) => (
                  <option key={agency.folderId} value={agency.folderId}>
                    {agency.manifest.name}
                  </option>
                ))}
              </SelectField>
            </div>
          ) : (
            <h1 className="nb-text-reveal truncate text-[18px] font-semibold tracking-[-0.025em] text-[#111113] dark:text-[#F4F4F5] sm:text-[20px]">
              Agences
            </h1>
          )}
        </div>

        {!isCheckingAuth && !needsAuth && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={loadingAgencies || loadingDetails || authExpired}
              aria-label="Actualiser les agences"
              title="Actualiser"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/[0.06] bg-white text-[#52525B] transition-colors hover:text-[#111113] disabled:opacity-50 dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingAgencies || loadingDetails ? 'animate-spin' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={() => setManageSheetOpen(true)}
              aria-label="Gérer les agences"
              title="Gérer les agences"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.06] bg-white text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.06] dark:bg-[#141418] dark:text-[#F4F4F5] dark:hover:bg-[#1E1E24] sm:w-auto sm:px-3"
            >
              <Settings2 className="h-4 w-4 text-[#6E6E77] dark:text-[#A1A1AA] sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Gérer</span>
            </button>
          </div>
        )}
      </div>

      {/* Loading auth check */}
      {isCheckingAuth && (
        <WireframeRegion
          label="Vérification de votre connexion"
          className="rounded-xl border border-black/[0.06] bg-white p-6 dark:border-white/[0.07] dark:bg-[#16161A]"
        >
          <WireframeBlock className="h-6 w-48" />
          <WireframeBlock className="mt-3 h-4 w-80 max-w-full opacity-70" />
        </WireframeRegion>
      )}

      {/* Signed-out gate */}
      {!isCheckingAuth && needsAuth && (
        <div className="nb-card-3d nb-card-enter nb-stagger-1 rounded-xl border border-black/[0.06] bg-white px-6 py-10 dark:border-white/[0.07] dark:bg-[#16161A] sm:p-12">
          <div className="mx-auto flex max-w-md flex-col items-center text-center">
            <div className="nb-bg-accent-soft flex h-12 w-12 items-center justify-center rounded-xl">
              <Building2 className="nb-text-accent h-6 w-6" strokeWidth={2} />
            </div>
            <h2 className="nb-text-reveal mt-5 text-[18px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
              Connectez Google Drive
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
              Ouvrez un dossier partagé sur Google Drive, invitez votre équipe par e-mail et gérez
              vos budgets d’agence à part de vos comptes personnels.
            </p>

            <div className="mt-6 w-full divide-y divide-black/[0.06] border-y border-black/[0.06] text-left text-[12.5px] text-[#52525B] dark:divide-white/[0.07] dark:border-white/[0.07] dark:text-[#A1A1AA]">
              <div className="flex items-start gap-3 py-3">
                <ShieldCheck className="nb-text-accent mt-0.5 h-4 w-4 shrink-0" />
                <span>Accès contrôlé directement par les permissions Google Drive de chaque agence.</span>
              </div>
              <div className="flex items-start gap-3 py-3">
                <FileJson className="nb-text-accent mt-0.5 h-4 w-4 shrink-0" />
                <span>Votre connexion reste active le temps de votre visite, sans enregistrer vos identifiants.</span>
              </div>
            </div>

            {authError && (
              <div className="mt-5 flex w-full items-start gap-2.5 rounded-lg bg-[#FEF2F2] px-3.5 py-2.5 text-left text-[12.5px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <div className="mt-6 flex flex-col items-center gap-2.5">
              <GoogleSignInButton
                onClick={() => void handleSignIn(false)}
                disabled={signingIn}
                label={signingIn ? 'Connexion en cours…' : 'Se connecter avec Google'}
              />
              {authError && (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleSignIn(true)}
                  className="text-[12px] font-medium text-[#52525B] underline underline-offset-2 hover:text-[#111113] disabled:opacity-50 dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                >
                  Réautoriser l’accès Google Drive
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Authenticated content */}
      {!isCheckingAuth && !needsAuth && (
        <>
          {/* 401 re-auth inline banner */}
          {authExpired && (
            <div className="space-y-2 rounded-xl border border-[#F59E0B]/30 bg-[#FEF3C7]/80 px-4 py-3 text-[12.5px] text-[#92400E] dark:bg-[#2E2210] dark:text-[#FCD34D]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Session Google Drive expirée. Reconnectez-vous pour accéder aux agences.</span>
                </div>
                <GoogleSignInButton
                  onClick={() => void handleSignIn(true)}
                  disabled={signingIn}
                  label={signingIn ? 'Reconnexion…' : 'Reconnecter Google'}
                />
              </div>
              {authError && (
                <p className="rounded-lg bg-[#FEF2F2] px-3 py-1.5 text-[11.5px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                  {authError}
                </p>
              )}
            </div>
          )}

          {/* Error banner */}
          {driveError && !authExpired && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#EF4444]/20 bg-[#FEF2F2] px-4 py-3 text-[12.5px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{driveError}</span>
              </div>
              <button
                type="button"
                onClick={() => setDriveError(null)}
                className="shrink-0 text-[11.5px] font-semibold underline"
              >
                Fermer
              </button>
            </div>
          )}

          {/* Loading agencies skeleton */}
          {loadingAgencies && (
            <WireframeRegion label="Chargement des agences" className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <WireframeBlock className="h-5 w-52 max-w-full" />
                <WireframeBlock className="h-9 w-28 !rounded-lg" />
              </div>
              <WireframeBlock className="h-11 w-full !rounded-lg" />
              <ListCardWireframe rows={3} withAvatar rounded="xl" />
            </WireframeRegion>
          )}

          {/* Empty state when signed in with no agencies */}
          {!loadingAgencies && agencies.length === 0 && (
            <div className="nb-card-3d nb-card-enter nb-stagger-1 rounded-xl border border-black/[0.06] bg-white px-6 py-12 text-center dark:border-white/[0.07] dark:bg-[#16161A]">
              <Building2 className="mx-auto h-7 w-7 text-[#A1A1AA]" strokeWidth={1.7} />
              <h2 className="nb-text-reveal mt-3 text-[15px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                Aucune agence sur ce compte Google
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
                Créez un dossier partagé Google Drive pour votre équipe, ou rejoignez celui d’un collaborateur.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPanelMode('create')}
                  className="nb-btn-accent inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold"
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>Créer une agence</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPanelMode('join')}
                  className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border border-black/[0.08] bg-white px-4 text-[13px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.1] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:hover:bg-[#26262E]"
                >
                  <Link2 className="h-4 w-4" />
                  <span>Rejoindre par lien / ID</span>
                </button>
              </div>
            </div>
          )}

          {/* Selected Agency Workspace */}
          {!loadingAgencies && selectedAgency && (
            <div className="space-y-4">
              {/* Quiet unboxed metadata */}
              <div className="space-y-2.5">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                    <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                      {getRoleLabel(selectedAgency.myRole)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {syncedMembers.length} membre{syncedMembers.length > 1 ? 's' : ''}
                    </span>
                    {selectedAgency.manifest.code && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              selectedAgency.manifest.code,
                              'code',
                              'Code d’agence'
                            )
                          }
                          className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums text-[#52525B] transition-colors hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                          title="Copier le code d’agence"
                        >
                          <span>{selectedAgency.manifest.code}</span>
                          {copiedKey === 'code' ? (
                            <Check className="h-3 w-3 text-[#059669]" />
                          ) : (
                            <Copy className="h-3 w-3 opacity-70" />
                          )}
                        </button>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>Isolé du budget personnel</span>
                  </div>
                  {selectedAgency.manifest.description && (
                    <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                      {selectedAgency.manifest.description}
                    </p>
                  )}
                </div>

                {/* Clean underline tab bar */}
                {!hideSubTabBar && (
                <nav
                  aria-label="Sections de l’agence"
                  className="-mx-1 flex gap-6 overflow-x-auto border-b border-black/[0.06] px-1 dark:border-white/[0.06]"
                >
                  {(
                    [
                      { id: 'apercu', label: 'Aperçu' },
                      {
                        id: 'projets',
                        label: 'Projets',
                        count: (selectedAgency.manifest.projects || []).length,
                      },
                      {
                        id: 'budgets',
                        label: 'Budgets',
                        count: (selectedAgency.manifest.pooledBudgets || []).length,
                      },
                      {
                        id: 'stock',
                        label: 'Stock',
                        count: stockQuickSummary?.enabled ? stockQuickSummary.totalItems : 0,
                      },
                      {
                        id: 'fichiers',
                        label: 'Fichiers',
                        count: files.length,
                      },
                      {
                        id: 'membres',
                        label: 'Membres',
                        count: syncedMembers.length,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = activeSubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveSubTab(tab.id)}
                        className={`relative shrink-0 whitespace-nowrap pb-2.5 text-[13px] font-medium transition-colors ${
                          active
                            ? 'nb-text-accent border-b-2 border-current font-semibold'
                            : 'border-b-2 border-transparent text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {'count' in tab && tab.count > 0 && (
                          <span
                            className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                              active ? 'opacity-80' : 'text-[#8E8E96] dark:text-[#71717A]'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>
                )}
              </div>

              <AgencyWorkspacePanel
                activeSubTab={activeSubTab}
                agency={selectedAgency}
                members={syncedMembers}
                currentUserEmail={googleUser?.email || ''}
                currentUserName={googleUser?.displayName || ''}
                fallbackCurrency={currency}
                customCategories={customCategories}
                canWrite={canWrite}
                authExpired={authExpired}
                onSaveManifestPatch={handleSaveManifestPatch}
                onExportCsv={handleExportAgencyCsv}
                onNavigateTab={setActiveSubTab}
                stockQuickSummary={stockQuickSummary}
                stockNode={
                  <AgencyStockSection
                    agency={selectedAgency}
                    accessToken={accessToken}
                    authExpired={authExpired}
                    currentUserEmail={googleUser?.email || ''}
                    canWrite={canWrite}
                    currency={currency}
                    onNotify={notify}
                    onAuthExpired={handleExpiredToken}
                    onSummaryChange={setStockQuickSummary}
                  />
                }
                monthlyBudgetNode={
                  <section className="rounded-md border border-black/[0.06] bg-white p-4 dark:border-white/[0.06] dark:bg-[#141418] sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
                          Budget mensuel
                        </h3>
                        <p className="mt-0.5 text-[11.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {agencyBudgets
                            ? `Devise : ${CURRENCY_MAP[budgetCurrency]?.symbol || budgetCurrency} · Indépendant du budget personnel`
                            : 'Plafonds partagés sur Google Drive, indépendants de votre budget personnel.'}
                        </p>
                      </div>

                      {canWrite && (
                        <button
                          type="button"
                          onClick={openBudgetEditor}
                          disabled={authExpired}
                          className={`${
                            agencyBudgets
                              ? 'border border-black/[0.08] bg-white text-[#111113] hover:bg-[#FAFAFC] dark:border-white/[0.08] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:hover:bg-[#26262E]'
                              : 'nb-btn-accent'
                          } inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold transition-colors disabled:opacity-50`}
                        >
                          {agencyBudgets ? (
                            <>
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Modifier</span>
                            </>
                          ) : (
                            <>
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              <span>Définir un budget</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {!agencyBudgets ? (
                      <div className="mt-6 border-t border-black/[0.06] pt-6 text-center dark:border-white/[0.07]">
                        <p className="text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                          Aucun plafond mensuel défini
                        </p>
                        <p className="mt-1 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {canWrite
                            ? 'Fixez un plafond global ou par catégorie pour suivre les dépenses de l’équipe.'
                            : 'Le propriétaire n’a pas encore défini de budget mensuel pour cette agence.'}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-5 space-y-6">
                        {/* Controls: Month switcher + Data source */}
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="inline-flex h-9 items-center self-start rounded-lg border border-black/[0.07] dark:border-white/[0.08]">
                            <button
                              type="button"
                              onClick={() => handleShiftBudgetMonth(-1)}
                              aria-label="Mois précédent"
                              className="flex h-full w-9 items-center justify-center rounded-l-lg text-[#52525B] transition-colors hover:bg-[#F7F7FA] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="min-w-[132px] px-2 text-center text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                              {budgetMonthLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleShiftBudgetMonth(1)}
                              aria-label="Mois suivant"
                              className="flex h-full w-9 items-center justify-center rounded-r-lg text-[#52525B] transition-colors hover:bg-[#F7F7FA] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>

                          {files.length > 0 && (
                            <div className="w-full sm:w-64">
                              <SelectField
                                compact
                                value={budgetSource}
                                disabled={loadingBudgetSource || authExpired}
                                onChange={(e) => void handleSelectBudgetSource(e.target.value)}
                                aria-label="Source des dépenses à comparer au budget"
                              >
                                <option value="local">Comparer : Données locales</option>
                                {files.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    Export : {f.name}
                                  </option>
                                ))}
                              </SelectField>
                            </div>
                          )}
                        </div>

                        {loadingBudgetSource && (
                          <WireframeRegion label="Chargement du budget">
                            <WireframeBlock className="h-14 w-full !rounded-lg" />
                          </WireframeRegion>
                        )}

                        {!loadingBudgetSource && (
                          <>
                            {budgetSource !== 'local' && driveSourceLabel && (
                              <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                Comparaison basée sur{' '}
                                <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                                  {driveSourceLabel}
                                </span>{' '}
                                ({budgetMetrics.entryCount} dépense{budgetMetrics.entryCount > 1 ? 's' : ''} ce mois).
                              </p>
                            )}

                            {/* Global Monthly Budget Progress directly on card surface */}
                            {budgetMetrics.globalLimit !== undefined && (() => {
                              const pct = budgetMetrics.globalPct;
                              const barWidth = Math.min(Math.max(pct, 0), 100);
                              const isOver = pct >= 100;
                              const isWarn = pct >= 80 && pct < 100;
                              const barColor = isOver
                                ? 'bg-[#E11D48]'
                                : isWarn
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#059669]';
                              const textColor = isOver
                                ? 'text-[#E11D48] dark:text-[#FB7185]'
                                : isWarn
                                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                                  : 'text-[#059669] dark:text-[#34D399]';

                              return (
                                <div className="border-t border-black/[0.06] pt-5 dark:border-white/[0.07]">
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <span className="text-[12.5px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                                      Plafond global mensuel
                                    </span>
                                    <span className={`font-mono text-[12.5px] font-semibold tabular-nums ${textColor}`}>
                                      {pct}%
                                    </span>
                                  </div>

                                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 font-mono tabular-nums">
                                    <span className="text-[20px] font-bold tracking-[-0.02em] text-[#111113] dark:text-[#F4F4F5]">
                                      {formatCurrency(budgetMetrics.totalSpent, budgetCurrency)}
                                      <span className="ml-2 text-[13px] font-normal text-[#8E8E96]">
                                        / {formatCurrency(budgetMetrics.globalLimit, budgetCurrency)}
                                      </span>
                                    </span>
                                    {budgetMetrics.globalRemaining !== undefined && (
                                      <span className={`text-[12.5px] font-medium ${textColor}`}>
                                        {budgetMetrics.globalRemaining >= 0
                                          ? `Reste ${formatCurrency(budgetMetrics.globalRemaining, budgetCurrency)}`
                                          : `Dépassé de ${formatCurrency(Math.abs(budgetMetrics.globalRemaining), budgetCurrency)}`}
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.09]">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                      style={{ width: `${barWidth}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Category Budgets List — hairline grid directly on surface */}
                            {budgetMetrics.categoryRows.length > 0 && (
                              <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.07]">
                                <div className="flex items-center justify-between">
                                  <span className="text-[12px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
                                    Par catégorie
                                  </span>
                                  <span className="font-mono text-[11.5px] tabular-nums text-[#8E8E96]">
                                    Total : {formatCurrency(budgetMetrics.sumCategoryLimits, budgetCurrency)}
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                                  {budgetMetrics.categoryRows.map((row) => {
                                    const isOver = row.pct >= 100;
                                    const isWarn = row.pct >= 80 && row.pct < 100;
                                    const barColor = isOver
                                      ? 'bg-[#E11D48]'
                                      : isWarn
                                        ? 'bg-[#D97706]'
                                        : 'bg-[#059669]';
                                    const statusColor = isOver
                                      ? 'text-[#E11D48] dark:text-[#FB7185]'
                                      : isWarn
                                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                                        : 'text-[#6E6E77] dark:text-[#A1A1AA]';
                                    return (
                                      <div key={row.catId} className="space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="flex min-w-0 items-center gap-2">
                                            <span
                                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                                              style={{
                                                color: row.meta.color,
                                                backgroundColor: `${row.meta.color}18`,
                                              }}
                                            >
                                              <CategoryIcon
                                                category={row.catId}
                                                customCategories={customCategories}
                                                className="h-3.5 w-3.5"
                                              />
                                            </span>
                                            <span className="truncate text-[13px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                                              {row.meta.label}
                                            </span>
                                          </span>
                                          <span className={`font-mono text-[11.5px] font-semibold tabular-nums ${statusColor}`}>
                                            {row.pct}%
                                          </span>
                                        </div>

                                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.09]">
                                          <div
                                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                            style={{ width: `${Math.min(Math.max(row.pct, 0), 100)}%` }}
                                          />
                                        </div>

                                        <div className="flex items-baseline justify-between gap-2 font-mono text-[11.5px] tabular-nums">
                                          <span className="font-medium text-[#111113] dark:text-[#F4F4F5]">
                                            {formatCurrency(row.spent, budgetCurrency)}
                                          </span>
                                          <span className="text-[#8E8E96]">
                                            / {formatCurrency(row.limit, budgetCurrency)}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Updated footer metadata */}
                            <p className="text-[11.5px] text-[#8E8E96] dark:text-[#71717A]">
                              Mis à jour le {formatShortDateTime(agencyBudgets.updatedAt)}
                              {agencyBudgets.updatedBy ? ` · ${agencyBudgets.updatedBy}` : ''}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </section>
                }
                filesNode={
                  <section className="rounded-xl border border-black/[0.06] bg-white p-5 dark:border-white/[0.07] dark:bg-[#16161A] sm:p-6">
                    <div>
                      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
                        Fichiers exportés
                      </h3>
                      <p className="mt-1 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {expenses.length}
                        </span>{' '}
                        opérations ·{' '}
                        <span className="font-mono font-semibold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                          {wallets.length}
                        </span>{' '}
                        portefeuilles prêts à exporter · Projets et budgets personnels exclus.
                      </p>
                    </div>

                    {canWrite && (
                      <div className="mt-5 flex flex-col gap-2.5 border-y border-black/[0.06] py-4 dark:border-white/[0.07] sm:flex-row">
                        <input
                          type="text"
                          maxLength={40}
                          value={exportLabel}
                          onChange={(e) => setExportLabel(e.target.value)}
                          placeholder="Étiquette d’export (optionnel, ex. Clôture mars)"
                          className="h-10 min-w-0 flex-1 rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.09] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
                        />
                        <button
                          type="button"
                          onClick={() => void handleExportToAgency()}
                          disabled={exporting || authExpired}
                          className="nb-btn-accent inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold disabled:opacity-50"
                        >
                          <Upload className="h-4 w-4" />
                          <span>{exporting ? 'Envoi…' : 'Exporter vers Drive'}</span>
                        </button>
                      </div>
                    )}

                    {loadingDetails ? (
                      <WireframeRegion label="Chargement des fichiers" className="mt-5 space-y-2.5">
                        <WireframeBlock className="h-14 w-full !rounded-lg" />
                        <WireframeBlock className="h-14 w-full !rounded-lg" />
                        <WireframeBlock className="h-14 w-full !rounded-lg opacity-80" />
                      </WireframeRegion>
                    ) : files.length === 0 ? (
                      <div className="py-10 text-center">
                        <FileJson className="mx-auto h-6 w-6 text-[#A1A1AA]" strokeWidth={1.7} />
                        <p className="mt-2.5 text-[13.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                          Aucun export dans ce dossier
                        </p>
                        <p className="mt-1 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                          {canWrite
                            ? 'Publiez une première sauvegarde pour la partager avec les membres de l’agence.'
                            : 'Attendez qu’un éditeur ou le propriétaire publie une première sauvegarde.'}
                        </p>
                      </div>
                    ) : (
                      <ul className="mt-2 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        {files.map((file) => (
                          <li
                            key={file.id}
                            className="flex flex-col gap-3 py-4 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 items-start gap-3">
                              <FileJson className="nb-text-accent mt-0.5 h-4 w-4 shrink-0" />
                              <div className="min-w-0">
                                <p className="truncate text-[13.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                                  {file.name}
                                </p>
                                <p className="mt-0.5 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                  <span className="font-mono tabular-nums">
                                    {formatBytes(file.sizeBytes)}
                                  </span>
                                  {' · '}
                                  {formatShortDateTime(file.modifiedTime)}
                                  {(file.lastModifyingName || file.ownerName) &&
                                    ` · ${file.lastModifyingName || file.ownerName}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                              <button
                                type="button"
                                onClick={() => void handlePrepareImport(file)}
                                disabled={importingFileId === file.id || authExpired}
                                className="nb-btn-accent inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-semibold disabled:opacity-50"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>
                                  {importingFileId === file.id ? 'Analyse…' : 'Importer'}
                                </span>
                              </button>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ kind: 'overwrite', file })}
                                  disabled={authExpired}
                                  className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md border border-black/[0.08] px-2.5 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] disabled:opacity-50 dark:border-white/[0.1] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Remplacer</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDownloadFile(file)}
                                disabled={downloadingFileId === file.id || authExpired}
                                aria-label="Télécharger le fichier"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-black/[0.08] text-[#52525B] transition-colors hover:bg-[#FAFAFC] hover:text-[#111113] disabled:opacity-50 dark:border-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                              >
                                <FileJson className="h-3.5 w-3.5" />
                              </button>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ kind: 'deleteFile', file })}
                                  disabled={authExpired}
                                  aria-label="Supprimer le fichier"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 dark:text-[#FCA5A5] dark:hover:bg-[#2A1515]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                }
                membersNode={
                  <section className="rounded-xl border border-black/[0.06] bg-white p-5 dark:border-white/[0.07] dark:bg-[#16161A] sm:p-6">
                    <div>
                      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#111113] dark:text-[#F4F4F5]">
                        Membres ({syncedMembers.length})
                      </h3>
                      <p className="mt-1 text-[12.5px] text-[#6E6E77] dark:text-[#A1A1AA]">
                        Seuls ces comptes Google peuvent lire ou modifier l’espace partagé.
                      </p>
                    </div>

                    {isOwner && (
                      <div className="mt-5 border-y border-black/[0.06] py-4 dark:border-white/[0.07]">
                        <form
                          onSubmit={(e) => void handleInviteMember(e)}
                          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
                        >
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            required
                            value={inviteEmail}
                            onChange={(e) => {
                              setInviteEmail(e.target.value);
                              if (inviteError) setInviteError(null);
                            }}
                            placeholder="adresse@gmail.com"
                            aria-label="Adresse e-mail du collaborateur"
                            className="h-11 w-full rounded-lg border border-black/[0.08] bg-[#FAFAFC] px-3.5 text-[13px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.09] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30 sm:min-w-0 sm:flex-1"
                          />
                          <div className="flex items-center gap-2 sm:shrink-0">
                            <div className="min-w-0 flex-1 sm:w-40 sm:flex-none">
                              <SelectField
                                value={inviteRole}
                                onChange={(e) =>
                                  setInviteRole(e.target.value === 'reader' ? 'reader' : 'writer')
                                }
                                aria-label="Rôle du membre"
                              >
                                <option value="writer">Éditeur</option>
                                <option value="reader">Lecteur</option>
                              </SelectField>
                            </div>
                            <button
                              type="submit"
                              disabled={inviting || !inviteEmail.trim() || authExpired}
                              className="nb-btn-accent inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-[13px] font-semibold disabled:opacity-50"
                            >
                              <UserPlus className="h-4 w-4" />
                              <span>{inviting ? 'Envoi…' : 'Inviter'}</span>
                            </button>
                          </div>
                        </form>

                        {inviteError && (
                          <div
                            role="alert"
                            className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-[#EF4444]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]"
                          >
                            <div className="flex items-start gap-2">
                              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                              <span>{inviteError}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInviteError(null)}
                              className="shrink-0 font-semibold underline"
                            >
                              Fermer
                            </button>
                          </div>
                        )}

                        {lastInvited && selectedAgency && (
                          <div className="mt-3 flex flex-col gap-3 rounded-lg border border-[#059669]/20 bg-[#E7F4ED]/65 px-3.5 py-3 text-[12px] text-[#0D2E1E] dark:border-[#34D399]/20 dark:bg-[#13221C] dark:text-[#D1FAE5] sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="font-semibold">
                                {lastInvited.alreadyMember
                                  ? `Accès mis à jour pour ${lastInvited.email}`
                                  : lastInvited.emailSent
                                    ? `Invitation envoyée à ${lastInvited.email}`
                                    : `Accès Drive activé pour ${lastInvited.email}`}
                              </p>
                              <p className="mt-0.5 text-[11.5px] opacity-85">
                                {lastInvited.emailSent
                                  ? 'Notification Google Drive transmise. Vous pouvez aussi envoyer le lien et le code directement par e-mail.'
                                  : 'Envoyez le message ci-contre pour lui transmettre le lien du dossier et le code d’agence.'}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <a
                                href={buildInviteMailtoUrl(
                                  lastInvited.email,
                                  selectedAgency,
                                  lastInvited.role
                                )}
                                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#111113] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#27272A] dark:bg-[#F4F4F5] dark:text-[#0C0C0E] dark:hover:bg-white"
                              >
                                <Mail className="h-3.5 w-3.5" />
                                <span>Envoyer l’e-mail</span>
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    buildInviteMessage(selectedAgency, lastInvited.role),
                                    `invite-${lastInvited.email}`,
                                    'Message d’invitation'
                                  )
                                }
                                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.12] bg-white px-3 text-[12px] font-medium text-[#111113] transition-colors hover:bg-[#FAFAFC] dark:border-white/[0.14] dark:bg-[#1D1D23] dark:text-[#F4F4F5]"
                              >
                                {copiedKey === `invite-${lastInvited.email}` ? (
                                  <Check className="h-3.5 w-3.5 text-[#059669]" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>Copier</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <ul className="mt-2 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                      {syncedMembers.map((member) => {
                        const isSelf =
                          googleUser?.email?.toLowerCase() === member.email.toLowerCase();
                        const stats = memberStatsByEmail.get(member.email.toLowerCase());
                        return (
                          <li
                            key={member.email}
                            className="flex items-center justify-between gap-3 py-3.5 last:pb-1"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[13.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                                {member.email}
                                {isSelf && (
                                  <span className="ml-1.5 text-[11.5px] font-normal text-[#8E8E96]">
                                    (vous)
                                  </span>
                                )}
                              </p>
                              <p className="mt-0.5 text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                                {getRoleLabel(member.role)}
                                {stats && stats.projectsCount > 0
                                  ? ` · ${stats.projectsCount} projet${stats.projectsCount > 1 ? 's' : ''}`
                                  : ''}
                                {stats && stats.contributed > 0
                                  ? ` · ${formatCurrency(stats.contributed, budgetCurrency)} contribué`
                                  : ''}
                              </p>
                            </div>

                            {isOwner && member.role !== 'owner' && selectedAgency && (
                              <div className="flex shrink-0 items-center gap-1">
                                <a
                                  href={buildInviteMailtoUrl(
                                    member.email,
                                    selectedAgency,
                                    member.role === 'reader' ? 'reader' : 'writer'
                                  )}
                                  aria-label={`Envoyer un e-mail d’invitation à ${member.email}`}
                                  title="Envoyer un e-mail d’invitation"
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#52525B] transition-colors hover:bg-[#F2F2F5] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#1F1F26] dark:hover:text-[#F4F4F5]"
                                >
                                  <Mail className="h-4 w-4" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ kind: 'removeMember', member })}
                                  disabled={authExpired}
                                  aria-label={`Retirer ${member.email}`}
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 dark:text-[#FCA5A5] dark:hover:bg-[#2A1515]"
                                >
                                  <UserMinus className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                }
              />
            </div>
          )}
        </>
      )}

      {/* Import preview & confirmation modal */}
      <BottomSheetModal
        open={Boolean(importPreview)}
        onClose={() => {
          if (!applyingImport) setImportPreview(null);
        }}
        title="Importer l’export d’agence"
      >
        {importPreview && (
          <div className="space-y-4">
            <div className="rounded-md bg-[#F7F7FA] px-3.5 py-2.5 dark:bg-[#1E1E24]">
              <p className="truncate text-[12.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                {importPreview.file.name}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                Modifié le {formatShortDateTime(importPreview.file.modifiedTime)}
              </p>
            </div>

            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Les données ci-dessous seront fusionnées localement avec votre base N Budget (sans doublons d’identifiant).
            </p>

            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Opérations</span>
                <span className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                  {importPreview.expensesCount}
                </span>
              </div>
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Projets</span>
                <span className="text-[12px] font-semibold text-[#6E6E77] dark:text-[#A1A1AA]">
                  Ignorés{importPreview.projectsCount > 0 ? ` (${importPreview.projectsCount})` : ''}
                </span>
              </div>
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Portefeuilles</span>
                <span className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                  {importPreview.walletsCount}
                </span>
              </div>
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Rappels</span>
                <span className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                  {importPreview.remindersCount}
                </span>
              </div>
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Récurrences</span>
                <span className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                  {importPreview.recurringCount}
                </span>
              </div>
              <div className="rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]">
                <span className="block text-[10.5px] text-[#8E8E96]">Factures / Cat.</span>
                <span className="font-mono text-[14px] font-bold tabular-nums text-[#111113] dark:text-[#F4F4F5]">
                  {importPreview.invoicesCount} / {importPreview.categoriesCount}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-md bg-[#E7F4ED] px-3 py-2.5 text-[11.5px] text-[#047857] dark:bg-[#13221C] dark:text-[#34D399]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Votre budget prévisionnel personnel, vos projets, votre objectif d’épargne et votre devise ne seront pas modifiés.
                {(importPreview.projectsCount > 0 ||
                  importPreview.hasBudgets ||
                  importPreview.hasSavingsGoal ||
                  importPreview.currency) &&
                  ' Les projets et paramètres budgétaires présents dans ce fichier seront ignorés.'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={applyingImport}
                onClick={() => setImportPreview(null)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={applyingImport}
                onClick={() => void handleConfirmImport()}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {applyingImport ? 'Fusion…' : 'Confirmer et fusionner'}
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* Agency Budget Editor Modal */}
      <BottomSheetModal
        open={budgetModalOpen}
        onClose={() => {
          if (!savingBudgets) setBudgetModalOpen(false);
        }}
        title={
          selectedAgency
            ? `Budget · ${selectedAgency.manifest.name}`
            : 'Budget de l’agence'
        }
      >
        <form onSubmit={(e) => void handleSaveAgencyBudgets(e)} className="space-y-4">
          <p className="text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
            Ces plafonds mensuels sont enregistrés uniquement dans le manifeste Google Drive de l’agence et visibles par tous ses membres. Ils n’affectent jamais votre application ni votre budget prévisionnel personnel.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Devise du budget
              </span>
              <SelectField
                value={draftBudgetCurrency}
                onChange={(e) => setDraftBudgetCurrency(e.target.value as CurrencyCode)}
                aria-label="Devise du budget de l’agence"
              >
                {CURRENCIES.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.label}
                  </option>
                ))}
              </SelectField>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                Plafond global mensuel
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={draftGlobalMonthly}
                onChange={(e) => setDraftGlobalMonthly(e.target.value)}
                placeholder={`Ex. 2500 (${CURRENCY_MAP[draftBudgetCurrency]?.symbol || ''})`}
                className="h-11 w-full rounded-md bg-[#F2F2F5] px-3.5 font-mono text-[13px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/20"
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8E8E96]">
              Plafonds par catégorie (optionnels)
            </p>
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
              {allCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-md bg-[#F7F7FA] px-3 py-2 dark:bg-[#1E1E24]"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white dark:bg-[#16161A]"
                      style={{ color: cat.color }}
                    >
                      <CategoryIcon
                        category={cat.id}
                        customCategories={customCategories}
                        className="h-3.5 w-3.5"
                      />
                    </span>
                    <span className="truncate text-[12.5px] font-medium text-[#111113] dark:text-[#F4F4F5]">
                      {cat.label}
                    </span>
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draftByCategory[cat.id] || ''}
                    onChange={(e) =>
                      setDraftByCategory((prev) => ({
                        ...prev,
                        [cat.id]: e.target.value,
                      }))
                    }
                    placeholder="Aucun"
                    aria-label={`Plafond ${cat.label}`}
                    className="h-9 w-28 shrink-0 rounded-md bg-white px-2.5 text-right font-mono text-[12.5px] tabular-nums text-[#111113] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:ring-2 focus:ring-[#111113]/20 dark:bg-[#16161A] dark:text-[#F4F4F5] dark:focus:ring-[#F4F4F5]/20"
                  />
                </div>
              ))}
            </div>
          </div>

          {budgetFormError && (
            <div className="flex items-start gap-2 rounded-md bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#B91C1C] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{budgetFormError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {selectedAgency?.manifest.budgets ? (
              <button
                type="button"
                disabled={savingBudgets}
                onClick={() => {
                  setBudgetModalOpen(false);
                  setConfirmAction({ kind: 'resetBudgets', agency: selectedAgency });
                }}
                className="text-[12px] font-medium text-[#DC2626] hover:underline disabled:opacity-50 dark:text-[#FCA5A5]"
              >
                Réinitialiser
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingBudgets}
                onClick={() => setBudgetModalOpen(false)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingBudgets}
                className="nb-btn-accent h-10 rounded-md px-4 text-[12.5px] font-semibold disabled:opacity-50"
              >
                {savingBudgets ? 'Enregistrement…' : 'Enregistrer sur Drive'}
              </button>
            </div>
          </div>
        </form>
      </BottomSheetModal>

      {/* Mutating / Destructive Action Confirmation Modal */}
      <BottomSheetModal
        open={Boolean(confirmAction)}
        onClose={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
        title={
          confirmAction?.kind === 'overwrite'
            ? 'Mettre à jour le fichier ?'
            : confirmAction?.kind === 'deleteFile'
              ? 'Supprimer le fichier ?'
              : confirmAction?.kind === 'removeMember'
                ? 'Retirer ce membre ?'
                : confirmAction?.kind === 'resetBudgets'
                  ? 'Réinitialiser le budget ?'
                  : 'Supprimer cette agence ?'
        }
      >
        {confirmAction && (
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {confirmAction.kind === 'overwrite' && (
                <>
                  Le contenu de <strong className="text-[#111113] dark:text-[#F4F4F5]">{confirmAction.file.name}</strong> sur Google Drive sera remplacé par votre sauvegarde locale actuelle ({expenses.length} opérations).
                </>
              )}
              {confirmAction.kind === 'deleteFile' && (
                <>
                  Le fichier <strong className="text-[#111113] dark:text-[#F4F4F5]">{confirmAction.file.name}</strong> sera définitivement supprimé du dossier Google Drive de l’agence.
                </>
              )}
              {confirmAction.kind === 'removeMember' && (
                <>
                  L’utilisateur <strong className="text-[#111113] dark:text-[#F4F4F5]">{confirmAction.member.email}</strong> perdra immédiatement son accès au dossier Google Drive et aux exports partagés.
                </>
              )}
              {confirmAction.kind === 'resetBudgets' && (
                <>
                  Tous les plafonds mensuels (global et par catégorie) de l’agence <strong className="text-[#111113] dark:text-[#F4F4F5]">{confirmAction.agency.manifest.name}</strong> seront effacés du manifeste Google Drive.
                </>
              )}
              {confirmAction.kind === 'deleteAgency' && (
                <>
                  Le dossier Google Drive <strong className="text-[#111113] dark:text-[#F4F4F5]">{confirmAction.agency.manifest.name}</strong> et tous ses exports partagés seront supprimés pour l’ensemble des membres.
                </>
              )}
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="h-10 rounded-md bg-[#F2F2F5] px-4 text-[12.5px] font-medium text-[#52525B] dark:bg-[#222228] dark:text-[#A1A1AA]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void handleExecuteConfirm()}
                className={`h-10 rounded-md px-4 text-[12.5px] font-semibold text-white disabled:opacity-50 ${
                  confirmAction.kind === 'overwrite'
                    ? 'nb-btn-accent'
                    : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                }`}
              >
                {confirmBusy
                  ? 'Exécution…'
                  : confirmAction.kind === 'overwrite'
                    ? 'Écraser avec mes données'
                    : confirmAction.kind === 'removeMember'
                      ? 'Retirer l’accès'
                      : confirmAction.kind === 'resetBudgets'
                        ? 'Réinitialiser'
                        : 'Supprimer définitivement'}
              </button>
            </div>
          </div>
        )}
      </BottomSheetModal>

      {/* Manage account & agency sheet */}
      <BottomSheetModal
        open={manageSheetOpen}
        onClose={() => setManageSheetOpen(false)}
        title="Gérer"
      >
        <div className="space-y-6">
          {/* Google Account */}
          <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.07]">
            <div className="flex min-w-0 items-center gap-3">
              {googleUser?.photoURL ? (
                <img
                  src={googleUser.photoURL}
                  alt={googleUser.displayName || 'Compte Google'}
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="nb-bg-accent-soft nb-text-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold">
                  {userInitial}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-semibold text-[#111113] dark:text-[#F4F4F5]">
                  {googleUser?.displayName || 'Compte Google'}
                </p>
                <p className="truncate text-[12px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  {googleUser?.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setManageSheetOpen(false);
                void handleSignOut();
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-black/[0.08] px-3 text-[12.5px] font-medium text-[#52525B] transition-colors hover:border-[#EF4444]/30 hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:border-white/[0.1] dark:text-[#A1A1AA] dark:hover:bg-[#2A1515] dark:hover:text-[#FCA5A5]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>

          {/* Agency creation / join */}
          <div className="space-y-1">
            <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8E96]">
              Espaces partagés
            </p>
            <button
              type="button"
              onClick={() => {
                setManageSheetOpen(false);
                setPanelMode('create');
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
            >
              <FolderPlus className="nb-text-accent h-4 w-4 shrink-0" />
              <span>Créer une agence</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setManageSheetOpen(false);
                setPanelMode('join');
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
            >
              <Link2 className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
              <span>Rejoindre par lien / ID</span>
            </button>
          </div>

          {/* Active agency actions */}
          {selectedAgency && (
            <div className="space-y-1 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
              <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E8E96]">
                {selectedAgency.manifest.name}
              </p>

              {selectedAgency.manifest.code && (
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      selectedAgency.manifest.code,
                      'code',
                      'Code d’agence'
                    )
                  }
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    {copiedKey === 'code' ? (
                      <Check className="h-4 w-4 shrink-0 text-[#059669]" />
                    ) : (
                      <Copy className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                    )}
                    <span className="truncate font-medium">Copier le code d’agence</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-[#8E8E96]">
                    {selectedAgency.manifest.code}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void copyText(
                    selectedAgency.folderId,
                    'folderId',
                    'ID du dossier Drive'
                  )
                }
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
              >
                <span className="flex min-w-0 items-center gap-3">
                  {copiedKey === 'folderId' ? (
                    <Check className="h-4 w-4 shrink-0 text-[#059669]" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                  )}
                  <span className="truncate font-medium">Copier l’ID du dossier Drive</span>
                </span>
                <span className="max-w-[110px] shrink-0 truncate font-mono text-[11px] text-[#8E8E96]">
                  {selectedAgency.folderId}
                </span>
              </button>

              {selectedAgency.webViewLink && (
                <a
                  href={selectedAgency.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setManageSheetOpen(false)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
                >
                  <ExternalLink className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                  <span>Ouvrir sur Google Drive</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  setManageSheetOpen(false);
                  handleExportAgencyCsv();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#111113] transition-colors hover:bg-[#F7F7FA] dark:text-[#F4F4F5] dark:hover:bg-[#1F1F26]"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#6E6E77] dark:text-[#A1A1AA]" />
                <span>Exporter le bilan tableur</span>
              </button>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setManageSheetOpen(false);
                    setConfirmAction({ kind: 'deleteAgency', agency: selectedAgency });
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-[13.5px] font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] dark:text-[#FCA5A5] dark:hover:bg-[#2A1515]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>Supprimer l’agence</span>
                </button>
              )}
            </div>
          )}
        </div>
      </BottomSheetModal>

      {/* Create Agency modal */}
      <BottomSheetModal
        open={panelMode === 'create'}
        onClose={() => {
          if (!creatingAgency) setPanelMode('none');
        }}
        title="Créer une agence"
      >
        <form onSubmit={(e) => void handleCreateAgency(e)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Nom de l’agence *
            </span>
            <input
              type="text"
              required
              maxLength={80}
              value={newAgencyName}
              onChange={(e) => setNewAgencyName(e.target.value)}
              placeholder="Ex. Cabinet Horizon"
              className="h-11 w-full rounded-lg border border-black/[0.1] bg-white px-3 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Description (optionnelle)
            </span>
            <input
              type="text"
              maxLength={200}
              value={newAgencyDesc}
              onChange={(e) => setNewAgencyDesc(e.target.value)}
              placeholder="Ex. Suivi budgétaire équipe Nord"
              className="h-11 w-full rounded-lg border border-black/[0.1] bg-white px-3 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
            />
          </label>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPanelMode('none')}
              className="h-10 rounded-lg px-4 text-[13px] font-medium text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={creatingAgency || !newAgencyName.trim()}
              className="nb-btn-accent inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold disabled:opacity-50"
            >
              {creatingAgency ? 'Création sur Drive…' : 'Créer le dossier'}
            </button>
          </div>
        </form>
      </BottomSheetModal>

      {/* Join Agency modal */}
      <BottomSheetModal
        open={panelMode === 'join'}
        onClose={() => {
          if (!joiningAgency) setPanelMode('none');
        }}
        title="Rejoindre une agence"
      >
        <form onSubmit={(e) => void handleJoinAgency(e)} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
              Lien ou identifiant du dossier Google Drive partagé
            </span>
            <input
              type="text"
              required
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="h-11 w-full rounded-lg border border-black/[0.1] bg-white px-3 text-[13.5px] text-[#111113] placeholder:text-[#A1A1AA] focus:border-[#111113]/30 focus:outline-none dark:border-white/[0.12] dark:bg-[#1D1D23] dark:text-[#F4F4F5] dark:focus:border-white/30"
            />
          </label>
          <p className="text-[12px] leading-relaxed text-[#6E6E77] dark:text-[#A1A1AA]">
            Le propriétaire de l’agence doit d’abord partager le dossier avec votre adresse {googleUser?.email}.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPanelMode('none')}
              className="h-10 rounded-lg px-4 text-[13px] font-medium text-[#6E6E77] hover:text-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={joiningAgency || !joinInput.trim()}
              className="nb-btn-accent inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold disabled:opacity-50"
            >
              {joiningAgency ? 'Vérification…' : 'Ajouter l’agence'}
            </button>
          </div>
        </form>
      </BottomSheetModal>
    </div>
  );
}
