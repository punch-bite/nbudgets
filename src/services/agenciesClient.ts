import { isNativeApp } from '../utils/native';
import { getOrCreateProfileDeviceId } from '../utils/profileSync';
import { emitTelemetryEvent } from './telemetryClient';

export interface AgencyWorkspaceMeta {
  id: string;
  ownerDeviceId: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
  createdAt: number;
  updatedAt: number;
}

function getBaseUrl(): string {
  if (!isNativeApp()) return '';
  const envOrigin = (import.meta.env.VITE_VERCEL_APP_URL as string | undefined)?.trim();
  const base =
    envOrigin && envOrigin.startsWith('https://') ? envOrigin : 'https://nbudgets.vercel.app';
  return base.replace(/\/+$/, '');
}

export async function syncAgencyWorkspaceToService(input: {
  id: string;
  name: string;
  currency: string;
  ownerEmail: string;
  memberCount: number;
  projectCount: number;
}): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const ownerDeviceId = getOrCreateProfileDeviceId();
    const res = await fetch(`${getBaseUrl()}/api/services/agencies/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        ownerDeviceId,
      }),
    });
    if (res.ok) {
      void emitTelemetryEvent({
        eventType: 'agency_sync',
        serviceName: 'agencies',
        userEmail: input.ownerEmail,
        detail: `Agence synchronisée : ${input.name}`,
      });
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function recordAgencyInvitationToService(input: {
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: string;
}): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    const invitedByDeviceId = getOrCreateProfileDeviceId();
    const res = await fetch(`${getBaseUrl()}/api/services/agencies/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        invitedByDeviceId,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
