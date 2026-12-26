import { APP_VERSION, APP_VERSION_CODE } from '../../shared/version';
import { LOCAL_BUILD_INFO } from '../hooks/useAppUpdates';
import { checkBiometricSupport } from './biometric';
import { getNotificationPermission } from './alarm';

export type AndroidPermissionImportance = 'Indispensable' | 'Optionnelle';

export type AndroidPermissionStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'active'
  | 'unavailable';

export interface AndroidPermissionItem {
  id:
    | 'storage'
    | 'notifications'
    | 'alarms'
    | 'microphone'
    | 'biometric'
    | 'network'
    | 'vibrate';
  title: string;
  scopeLabel: string;
  importance: AndroidPermissionImportance;
  purpose: string;
  privacyNote: string;
}

export interface AndroidCapabilityItem {
  id: string;
  title: string;
  detail: string;
}

export const ANDROID_APP_IDENTITY = {
  name: 'N Budget',
  fullName: 'N Budget — Noir Budget',
  packageId: 'com.nbudget.app',
  version: LOCAL_BUILD_INFO.version || APP_VERSION,
  versionCode: LOCAL_BUILD_INFO.versionCode ?? APP_VERSION_CODE,
  publisher: 'Ilions Digitale',
  contactEmail: 'ilionsdigitale@gmail.com',
  category: 'Finance & Productivité',
  compatibility: 'Android 8.0+ · Mobile & Tablette',
  tagline: 'Votre budget personnel et d’équipe, en toute confidentialité',
  description:
    'Noir Budget vous permet de suivre vos dépenses quotidiennes, gérer vos portefeuilles (Espèces, Banque, Mobile Money), piloter des projets à jalons, collaborer en équipe dans Agences via Google Drive, recevoir vos rappels et éditer des factures A4 PDF. Vos finances restent enregistrées localement sur votre appareil, protégées par code PIN et biométrie.',
} as const;

export const ANDROID_PERMISSIONS: AndroidPermissionItem[] = [
  {
    id: 'storage',
    title: 'Stockage privé sur l’appareil',
    scopeLabel: 'Mémoire locale protégée',
    importance: 'Indispensable',
    purpose:
      'Enregistre vos dépenses, portefeuilles, budgets, projets à jalons, rappels et factures directement sur votre téléphone.',
    privacyNote: 'Aucune copie automatique vers un serveur tiers.',
  },
  {
    id: 'notifications',
    title: 'Notifications et alertes',
    scopeLabel: 'Affichage des rappels',
    importance: 'Optionnelle',
    purpose:
      'Affiche vos rappels de paiement, factures à échéance et alertes budgétaires aux heures programmées.',
    privacyNote: 'Aucune notification publicitaire ni promotionnelle.',
  },
  {
    id: 'alarms',
    title: 'Alarmes exactes & réveil',
    scopeLabel: 'Planification ponctuelle',
    importance: 'Optionnelle',
    purpose:
      'Déclenche vos rappels financiers à l’heure exacte prévue, même après redémarrage de l’appareil.',
    privacyNote: 'Utilisé uniquement pour vos rappels actifs.',
  },
  {
    id: 'microphone',
    title: 'Microphone',
    scopeLabel: 'Saisie vocale à la demande',
    importance: 'Optionnelle',
    purpose:
      'Permet de dicter rapidement une dépense ou un revenu lorsque vous touchez le bouton Saisie vocale.',
    privacyNote: 'Jamais activé en arrière-plan ; aucun audio conservé.',
  },
  {
    id: 'biometric',
    title: 'Biométrie (Empreinte & visage)',
    scopeLabel: 'Déverrouillage local',
    importance: 'Optionnelle',
    purpose:
      'Déverrouille rapidement l’accès à vos finances via le capteur d’empreinte ou la reconnaissance faciale du téléphone.',
    privacyNote: 'Vos données biométriques ne quittent jamais votre appareil.',
  },
  {
    id: 'network',
    title: 'Accès réseau & Google Drive',
    scopeLabel: 'Synchronisation volontaire',
    importance: 'Optionnelle',
    purpose:
      'Utilisé uniquement pour collaborer dans vos dossiers Agences sur Google Drive ou vérifier les mises à jour.',
    privacyNote: 'Toute votre comptabilité personnelle fonctionne hors ligne.',
  },
  {
    id: 'vibrate',
    title: 'Vibreur',
    scopeLabel: 'Retour tactile léger',
    importance: 'Optionnelle',
    purpose:
      'Accompagne discrètement la saisie du code PIN et l’arrivée des rappels prioritaires.',
    privacyNote: 'Désactivable dans les réglages système de l’appareil.',
  },
];

export const ANDROID_CAPABILITIES: AndroidCapabilityItem[] = [
  {
    id: 'offline',
    title: 'Fonctionnement hors ligne complet',
    detail: 'Consultez et saisissez vos finances sans connexion Internet.',
  },
  {
    id: 'wallets',
    title: 'Multi-portefeuilles intégrés',
    detail: 'Suivi séparé pour Espèces, Banque et Mobile Money.',
  },
  {
    id: 'projects',
    title: 'Projets à jalons & épargne',
    detail: 'Découpez vos objectifs en étapes chiffrées et suivez l’avancement.',
  },
  {
    id: 'agencies',
    title: 'Agences collaboratives Google Drive',
    detail: 'Partagez des budgets d’équipe directement dans votre propre Google Drive.',
  },
  {
    id: 'pdf',
    title: 'Factures & rapports A4 PDF',
    detail: 'Aperçu haute netteté prêt à imprimer, enregistrer ou exporter en tableur.',
  },
  {
    id: 'security',
    title: 'Verrouillage PIN & biométrie',
    detail: 'Protection automatique à l’ouverture et après inactivité.',
  },
  {
    id: 'shortcuts',
    title: 'Raccourcis d’écran d’accueil',
    detail: 'Accès direct par appui long : Ajouter, Finances, Projets et Agences.',
  },
  {
    id: 'voice',
    title: 'Saisie vocale rapide',
    detail: 'Dictez un montant et un libellé en quelques secondes.',
  },
];

export const ANDROID_REGULATION_COMMITMENTS: string[] = [
  'Aucune publicité, aucun traceur marketing et aucune revente de données personnelles.',
  'Isolation stricte : vos finances personnelles ne sont jamais envoyées dans les dossiers Agences.',
  'Autorisations demandées uniquement au moment où vous utilisez la fonction correspondante.',
  'Export complet et effacement total de vos données possibles à tout moment depuis les Paramètres.',
];

export async function readAndroidPermissionsSnapshot(): Promise<
  Record<AndroidPermissionItem['id'], AndroidPermissionStatus>
> {
  const notif = getNotificationPermission();
  const notifStatus: AndroidPermissionStatus =
    notif === 'granted'
      ? 'granted'
      : notif === 'denied'
        ? 'denied'
        : notif === 'unsupported'
          ? 'unavailable'
          : 'prompt';

  let micStatus: AndroidPermissionStatus = 'prompt';
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    micStatus = 'unavailable';
  } else if (navigator.permissions?.query) {
    try {
      const result = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      if (result.state === 'granted') micStatus = 'granted';
      else if (result.state === 'denied') micStatus = 'denied';
      else micStatus = 'prompt';
    } catch {
      micStatus = 'prompt';
    }
  }

  let biometricStatus: AndroidPermissionStatus = 'prompt';
  try {
    const bio = await checkBiometricSupport();
    biometricStatus = bio.supported ? 'active' : 'unavailable';
  } catch {
    biometricStatus = 'unavailable';
  }

  const online = typeof navigator === 'undefined' ? true : navigator.onLine;

  return {
    storage: 'active',
    notifications: notifStatus,
    alarms: notifStatus === 'denied' ? 'denied' : notifStatus === 'unavailable' ? 'unavailable' : 'active',
    microphone: micStatus,
    biometric: biometricStatus,
    network: online ? 'active' : 'prompt',
    vibrate:
      typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
        ? 'active'
        : 'prompt',
  };
}
