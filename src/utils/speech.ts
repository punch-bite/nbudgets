export interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

export interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

export interface BrowserSpeechRecognitionResultList {
  length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

export interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: BrowserSpeechRecognitionResultList;
}

export interface BrowserSpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((this: BrowserSpeechRecognition, ev: Event) => void) | null;
  onend: ((this: BrowserSpeechRecognition, ev: Event) => void) | null;
  onerror:
    | ((this: BrowserSpeechRecognition, ev: BrowserSpeechRecognitionErrorEvent) => void)
    | null;
  onresult: ((this: BrowserSpeechRecognition, ev: BrowserSpeechRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

const TTS_PREF_KEY = 'nbudget_tts_enabled_v1';

export function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function loadTtsEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(TTS_PREF_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveTtsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(TTS_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function pickFrenchVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    const exactFr = voices.find((v) => v.lang.toLowerCase() === 'fr-fr');
    if (exactFr) return exactFr;
    const anyFr = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
    return anyFr || null;
  } catch {
    return null;
  }
}

let lastSpokenText = '';
let lastSpokenAt = 0;

export function stopSpeaking(): void {
  lastSpokenText = '';
  lastSpokenAt = 0;
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech cancel errors
  }
}

export function speakFrench(
  text: string,
  options?: { rate?: number; pitch?: number; onEnd?: () => void }
): boolean {
  const clean = text.trim();
  if (!clean || !isSpeechSynthesisSupported()) return false;
  const now = Date.now();
  if (
    clean === lastSpokenText &&
    now - lastSpokenAt < 500 &&
    window.speechSynthesis.speaking
  ) {
    return true;
  }
  try {
    window.speechSynthesis.cancel();
    lastSpokenText = clean;
    lastSpokenAt = now;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'fr-FR';
    utterance.rate = options?.rate ?? 1.02;
    utterance.pitch = options?.pitch ?? 1;
    const voice = pickFrenchVoice();
    if (voice) {
      utterance.voice = voice;
    }
    if (options?.onEnd) {
      utterance.onend = () => options.onEnd?.();
      utterance.onerror = () => options.onEnd?.();
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function getSpeechErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Accès au microphone refusé. Autorisez le micro dans votre navigateur ou saisissez votre phrase ci-dessous.';
    case 'no-speech':
      return 'Aucune voix détectée. Parlez plus près du micro ou réessayez.';
    case 'audio-capture':
      return 'Aucun microphone détecté sur cet appareil.';
    case 'network':
      return 'La reconnaissance vocale du navigateur nécessite une connexion. Vous pouvez dicter avec le clavier ou saisir le texte.';
    case 'aborted':
      return '';
    default:
      return 'Reconnaissance vocale indisponible pour le moment. Saisissez votre phrase ci-dessous.';
  }
}
