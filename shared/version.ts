export const APP_NAME = 'N Budget';
export const APP_VERSION = '2.0.0';
export const APP_VERSION_CODE = 2;
export const API_CURRENT_VERSION = 'v1';
export const API_SUPPORTED_VERSIONS = ['v1'] as const;
export const APP_RELEASE_DATE = '2026-12-26';
export const APP_RELEASE_CHANNEL = 'stable';

export const APP_RELEASE_NOTES: readonly string[] = [
  'Pare-feu applicatif actif (filtrage des requêtes, protection anti-injection et limitation de débit)',
  'Versionnement API v1 (/api/v1/*) et détection automatique des mises à jour',
  'Enregistrement des impôts (TVA %) et photos produits dans le module Stock',
  'Refonte graphique haute précision avec menus et navigation unifiés',
];

export interface AppVersionManifest {
  name: string;
  version: string;
  versionCode: number;
  apiVersion: string;
  supportedApiVersions: readonly string[];
  releaseDate: string;
  channel: string;
  releaseNotes: readonly string[];
}

export function buildVersionManifest(): AppVersionManifest {
  return {
    name: APP_NAME,
    version: APP_VERSION,
    versionCode: APP_VERSION_CODE,
    apiVersion: API_CURRENT_VERSION,
    supportedApiVersions: API_SUPPORTED_VERSIONS,
    releaseDate: APP_RELEASE_DATE,
    channel: APP_RELEASE_CHANNEL,
    releaseNotes: APP_RELEASE_NOTES,
  };
}
