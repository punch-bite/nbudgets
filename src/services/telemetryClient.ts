import { APP_VERSION } from '../../shared/version';
import { LOCAL_BUILD_INFO } from '../hooks/useAppUpdates';
import { isNativeApp } from '../utils/native';
import { getOrCreateProfileDeviceId } from '../utils/profileSync';

export type TelemetryEventType =
  | 'session_start'
  | 'login_profile'
  | 'app_install'
  | 'app_download'
  | 'service_open'
  | 'agency_sync'
  | 'stock_update'
  | 'report_export';

export interface ClientDeviceInfo {
  deviceType: 'mobile' | 'tablet' | 'desktop';
  deviceModel: string;
  osName: string;
  browserName: string;
  appMode: 'web' | 'pwa' | 'android' | 'ios';
  appVersion: string;
  screenSize: string;
  language: string;
  timezone: string;
}

function getGatewayBase(): string {
  if (!isNativeApp()) return '';
  const envOrigin = (import.meta.env.VITE_VERCEL_APP_URL as string | undefined)?.trim();
  const base =
    envOrigin && envOrigin.startsWith('https://') ? envOrigin : 'https://nbudgets.vercel.app';
  return base.replace(/\/+$/, '');
}

export function detectClientDeviceInfo(): ClientDeviceInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceType: 'desktop',
      deviceModel: 'Inconnu',
      osName: 'Inconnu',
      browserName: 'Inconnu',
      appMode: 'web',
      appVersion: LOCAL_BUILD_INFO.version || APP_VERSION,
      screenSize: '',
      language: 'fr',
      timezone: '',
    };
  }

  const ua = navigator.userAgent || '';
  const uaLower = ua.toLowerCase();

  let osName = 'Inconnu';
  let deviceModel = 'Ordinateur';
  let deviceType: 'mobile' | 'tablet' | 'desktop' = 'desktop';

  if (/iphone/.test(uaLower)) {
    deviceType = 'mobile';
    const iosMatch = ua.match(/OS (\d+[_.]\d+)/);
    osName = iosMatch ? `iOS ${iosMatch[1].replace('_', '.')}` : 'iOS';
    deviceModel = 'iPhone';
  } else if (/ipad/.test(uaLower)) {
    deviceType = 'tablet';
    const iosMatch = ua.match(/OS (\d+[_.]\d+)/);
    osName = iosMatch ? `iPadOS ${iosMatch[1].replace('_', '.')}` : 'iPadOS';
    deviceModel = 'iPad';
  } else if (/android/.test(uaLower)) {
    deviceType = /mobile/.test(uaLower) ? 'mobile' : 'tablet';
    const verMatch = ua.match(/Android\s+(\d+(?:\.\d+)?)/i);
    osName = verMatch ? `Android ${verMatch[1]}` : 'Android';
    const modelMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+)\)/i) || ua.match(/;\s*([^;)]+)\s+Build\//i);
    const parsedModel = modelMatch?.[1]?.trim();
    if (parsedModel && parsedModel !== 'wv' && parsedModel.length <= 48) {
      deviceModel = parsedModel;
    } else {
      deviceModel = deviceType === 'tablet' ? 'Tablette Android' : 'Smartphone Android';
    }
  } else if (/windows/.test(uaLower)) {
    osName = 'Windows';
    deviceModel = 'PC Windows';
  } else if (/mac os x|macintosh/.test(uaLower)) {
    osName = 'macOS';
    deviceModel = 'Mac';
  } else if (/linux/.test(uaLower)) {
    osName = 'Linux';
    deviceModel = 'PC Linux';
  }

  let browserName = 'Navigateur';
  if (/edg\//i.test(ua)) browserName = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browserName = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/chrome|crios/i.test(ua)) browserName = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browserName = 'Firefox';
  else if (/safari/i.test(ua)) browserName = 'Safari';

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  let appMode: 'web' | 'pwa' | 'android' | 'ios' = 'web';
  if (isNativeApp()) {
    appMode = /android/.test(uaLower) ? 'android' : 'ios';
  } else if (isStandalone) {
    appMode = 'pwa';
  }

  const screenSize =
    window.screen && window.screen.width && window.screen.height
      ? `${window.screen.width}x${window.screen.height}`
      : '';

  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    timezone = '';
  }

  return {
    deviceType,
    deviceModel,
    osName,
    browserName,
    appMode,
    appVersion: LOCAL_BUILD_INFO.version || APP_VERSION,
    screenSize,
    language: (navigator.language || 'fr').slice(0, 24),
    timezone: timezone.slice(0, 64),
  };
}

interface NavigatorUAData {
  model?: string;
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
  }>;
}

export async function detectClientDeviceInfoDetailed(): Promise<ClientDeviceInfo> {
  const base = detectClientDeviceInfo();
  if (typeof navigator === 'undefined') return base;
  const uaData = (navigator as unknown as { userAgentData?: NavigatorUAData }).userAgentData;
  if (!uaData?.getHighEntropyValues) return base;

  try {
    const hints = await uaData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
    const model = hints.model?.trim();
    const platform = hints.platform?.trim();
    const platformVersion = hints.platformVersion?.trim();
    const majorVer = platformVersion ? platformVersion.split('.')[0] : '';

    return {
      ...base,
      deviceModel: model && model.length <= 60 ? model : base.deviceModel,
      osName:
        platform && (base.osName === 'Inconnu' || platform === 'Android')
          ? majorVer && Number(majorVer) > 0
            ? `${platform} ${majorVer}`
            : platform
          : base.osName,
    };
  } catch {
    return base;
  }
}

export async function emitTelemetryEvent(params: {
  eventType: TelemetryEventType;
  serviceName?: string;
  userName?: string;
  userEmail?: string;
  detail?: string;
}): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  try {
    const deviceId = getOrCreateProfileDeviceId();
    const device = await detectClientDeviceInfoDetailed();
    await fetch(`${getGatewayBase()}/api/services/telemetry/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        eventType: params.eventType,
        serviceName: params.serviceName || 'core',
        userName: params.userName || '',
        userEmail: params.userEmail || '',
        detail: params.detail || '',
        ...device,
      }),
    });
  } catch {
    // Telemetry is strictly best-effort and never blocks the user
  }
}
