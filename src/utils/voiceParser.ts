import {
  BudgetProject,
  CURRENCY_MAP,
  CurrencyCode,
  CustomCategory,
  ExpenseCategory,
  PaymentMethod,
  ReminderFrequency,
  getAllCategories,
  inferWalletIdFromPayment,
  WalletAccount,
} from '../types/expense';
import { getCurrentTimeString, getTodayKey, shiftDateKey } from './format';

export type VoiceEntryKind = 'expense' | 'income' | 'task';

export interface ParsedVoiceCommand {
  kind: VoiceEntryKind;
  label: string;
  amount?: number;
  category: string;
  paymentMethod: PaymentMethod;
  walletId: string;
  projectId?: string;
  date: string;
  time: string;
  frequency: ReminderFrequency;
}

const NUMBER_WORDS_FR: Record<string, number> = {
  zero: 0,
  zéro: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  cent: 100,
  cents: 100,
  mille: 1000,
  milles: 1000,
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function detectIntent(norm: string): VoiceEntryKind {
  const hasTaskSignal =
    /\b(tache|taches|rappel|rappels|rappeler|alarme|alarmes|penser a|n'oublie pas|noublie pas|a faire|programmer|prevoir)\b/.test(
      norm
    );
  const hasIncomeSignal =
    /\b(revenu|revenus|recette|recettes|salaire|salaires|prime|primes|remboursement|rembourse|recu|gagne|encaissement|encaisse|apport|paie|versement)\b/.test(
      norm
    );
  const hasExpenseSignal =
    /\b(depense|depenses|depense|achat|achats|achete|payer|paye|cout|coute|facture|courses)\b/.test(
      norm
    );

  if (hasTaskSignal && !/\b(recu|salaire|revenu|encaissement)\b/.test(norm)) {
    return 'task';
  }
  if (hasIncomeSignal && !hasExpenseSignal) {
    return 'income';
  }
  if (/\b(revenu|salaire|prime|remboursement)\b/.test(norm)) {
    return 'income';
  }
  return 'expense';
}

function extractAmountAndMatch(
  raw: string,
  decimals: number
): { amount?: number; matchedText?: string } {
  // Match forms like "25,50 €", "1 500 euros", "25 euros 50", "5000 fcfa", "19.90"
  const currencyRegex =
    /(?:^|\s)(\d{1,3}(?:[\s\u00A0]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:€|euros?|eur|fcfa|cfa|francs?|dollars?|\$|chf|dh|dirhams?)?(?:\s+(\d{1,2}))?(?=\s|$|[.,!?])/i;

  // Prefer matches tied to currency or standalone decimals/numbers NOT looking like time (9h30, 14:00) or dates (12/05)
  const sanitized = raw
    .replace(/\b\d{1,2}\s*[h:]\s*\d{0,2}\b/gi, (m) => ' '.repeat(m.length))
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, (m) => ' '.repeat(m.length))
    .replace(/\ble\s+\d{1,2}\b/gi, (m) => ' '.repeat(m.length));

  const explicitCurrencyMatch = sanitized.match(
    /(\d{1,3}(?:[\s\u00A0]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:€|euros?|eur|fcfa|cfa|francs?|dollars?|\$|chf|dh|dirhams?)(?:\s+(\d{1,2}))?/i
  );

  const match = explicitCurrencyMatch || sanitized.match(currencyRegex);
  if (match && match[1]) {
    const whole = Number.parseInt(match[1].replace(/[\s\u00A0]/g, ''), 10);
    const fracStr = match[2] || match[3];
    let val = whole;
    if (fracStr) {
      const padded = fracStr.length === 1 ? `${fracStr}0` : fracStr;
      val += Number.parseInt(padded, 10) / 100;
    }
    if (Number.isFinite(val) && val > 0) {
      return {
        amount: decimals === 0 ? Math.round(val) : Math.round(val * 100) / 100,
        matchedText: match[0].trim(),
      };
    }
  }

  // Fallback for simple spoken French number words with currency
  const words = normalizeText(sanitized).split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w in NUMBER_WORDS_FR) {
      let acc = NUMBER_WORDS_FR[w];
      let endIdx = i;
      if (i + 1 < words.length && words[i + 1] in NUMBER_WORDS_FR) {
        const nextVal = NUMBER_WORDS_FR[words[i + 1]];
        if (nextVal === 100 || nextVal === 1000) {
          acc = (acc || 1) * nextVal;
          endIdx = i + 1;
        } else if (acc >= 20 && nextVal < 20) {
          acc += nextVal;
          endIdx = i + 1;
        }
      }
      if (acc > 0) {
        const matchedPhrase = raw.split(/\s+/).slice(i, endIdx + 2).join(' ');
        return { amount: acc, matchedText: matchedPhrase };
      }
    }
  }

  return {};
}

function extractTime(raw: string): { time: string; matchedText?: string } {
  const norm = normalizeText(raw);
  if (/\bmidi\b/.test(norm)) {
    return { time: '12:00', matchedText: 'midi' };
  }
  if (/\bminuit\b/.test(norm)) {
    return { time: '00:00', matchedText: 'minuit' };
  }

  const hMatch = raw.match(/(?:\b[àa]\s*)?(\d{1,2})\s*(?:h|heures?)\s*(\d{1,2})?\b/i);
  if (hMatch) {
    const hh = Number.parseInt(hMatch[1], 10);
    const mm = hMatch[2] ? Number.parseInt(hMatch[2], 10) : 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return {
        time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        matchedText: hMatch[0],
      };
    }
  }

  const colonMatch = raw.match(/(?:\b[àa]\s*)?(\d{1,2}):(\d{2})\b/);
  if (colonMatch) {
    const hh = Number.parseInt(colonMatch[1], 10);
    const mm = Number.parseInt(colonMatch[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return {
        time: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        matchedText: colonMatch[0],
      };
    }
  }

  return { time: getCurrentTimeString() };
}

function extractDate(raw: string, intent: VoiceEntryKind): { date: string; matchedText?: string } {
  const today = getTodayKey();
  const norm = normalizeText(raw);

  if (/\bapres[- ]demain\b/.test(norm)) {
    return { date: shiftDateKey(today, 2), matchedText: 'après-demain' };
  }
  if (/\bdemain\b/.test(norm)) {
    return { date: shiftDateKey(today, 1), matchedText: 'demain' };
  }
  if (/\bhier\b/.test(norm)) {
    return { date: shiftDateKey(today, -1), matchedText: 'hier' };
  }
  if (/\baujourd[' ]?hui\b/.test(norm)) {
    return { date: today, matchedText: "aujourd'hui" };
  }

  const weekdays: { key: string; day: number }[] = [
    { key: 'dimanche', day: 0 },
    { key: 'lundi', day: 1 },
    { key: 'mardi', day: 2 },
    { key: 'mercredi', day: 3 },
    { key: 'jeudi', day: 4 },
    { key: 'vendredi', day: 5 },
    { key: 'samedi', day: 6 },
  ];

  for (const w of weekdays) {
    if (new RegExp(`\\b${w.key}\\b`).test(norm)) {
      const now = new Date();
      const curDay = now.getDay();
      let delta = (w.day - curDay + 7) % 7;
      if (intent === 'task' && delta === 0) delta = 7;
      if (intent !== 'task' && delta > 0) delta -= 7;
      return { date: shiftDateKey(today, delta), matchedText: w.key };
    }
  }

  const slashMatch = raw.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const day = Number.parseInt(slashMatch[1], 10);
    const month = Number.parseInt(slashMatch[2], 10);
    const nowYear = new Date().getFullYear();
    const yearRaw = slashMatch[3] ? Number.parseInt(slashMatch[3], 10) : nowYear;
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        matchedText: slashMatch[0],
      };
    }
  }

  return { date: today };
}

function extractFrequency(norm: string, hasExplicitDate: boolean): ReminderFrequency {
  if (/\b(tous les jours|chaque jour|quotidien|quotidienne)\b/.test(norm)) {
    return ReminderFrequency.Quotidien;
  }
  if (/\b(toutes les semaines|chaque semaine|hebdo|hebdomadaire)\b/.test(norm)) {
    return ReminderFrequency.Semaine;
  }
  if (/\b(tous les mois|chaque mois|mensuel|mensuelle)\b/.test(norm)) {
    return ReminderFrequency.Mensuel;
  }
  return hasExplicitDate ? ReminderFrequency.Unique : ReminderFrequency.Unique;
}

function extractPaymentMethod(norm: string): PaymentMethod {
  if (/\b(espece|especes|cash|liquide|monnaie)\b/.test(norm)) {
    return PaymentMethod.Especes;
  }
  if (/\b(mobile|mobile money|wave|orange money|mtn|moov|om)\b/.test(norm)) {
    return PaymentMethod.MobileMoney;
  }
  if (/\b(virement|virements|banque|prelevement|salaire|remboursement)\b/.test(norm)) {
    return PaymentMethod.Virement;
  }
  return PaymentMethod.Carte;
}

function extractCategory(
  norm: string,
  customCategories: CustomCategory[],
  intent: VoiceEntryKind
): string {
  for (const c of customCategories) {
    const labelNorm = normalizeText(c.label);
    if (labelNorm && norm.includes(labelNorm)) {
      return c.id;
    }
  }

  const rules: { category: ExpenseCategory; pattern: RegExp }[] = [
    {
      category: ExpenseCategory.Alimentation,
      pattern:
        /\b(course|courses|repas|manger|dejeuner|diner|petit[- ]dejeuner|cafe|boulangerie|pain|supermarche|restaurant|pizza|burger|boucherie|epicerie|legumes|fruits|eau)\b/,
    },
    {
      category: ExpenseCategory.Transport,
      pattern:
        /\b(taxi|uber|yango|heetch|bus|metro|train|tram|essence|carburant|gasoil|parking|peage|billet|avion|transport|trajet|moto)\b/,
    },
    {
      category: ExpenseCategory.Logement,
      pattern:
        /\b(loyer|electricite|eau|gaz|internet|wifi|box|telephone|forfait|facture|maison|appartement|menage|charges|assurance habitation)\b/,
    },
    {
      category: ExpenseCategory.Sante,
      pattern:
        /\b(pharmacie|medicament|medecin|docteur|hopital|clinique|dentiste|mutuelle|analyse|sante|soin|ordonnance)\b/,
    },
    {
      category: ExpenseCategory.Loisirs,
      pattern:
        /\b(cinema|film|sport|salle|abonnement|musique|concert|sortie|vacances|voyage|hotel|jeu|livre|loisir)\b/,
    },
    {
      category: ExpenseCategory.Achats,
      pattern:
        /\b(achat|vetement|chaussure|chemise|pantalon|cadeau|electronique|telephone|ordinateur|ecran|meuble|deco|shopping|amazon)\b/,
    },
  ];

  for (const r of rules) {
    if (r.pattern.test(norm)) return r.category;
  }

  if (intent === 'income') {
    return ExpenseCategory.Autre;
  }
  return ExpenseCategory.Alimentation;
}

function extractProjectId(norm: string, projects: BudgetProject[]): string | undefined {
  for (const proj of projects) {
    if (proj.status === 'archive') continue;
    const nameNorm = normalizeText(proj.name);
    if (nameNorm.length >= 3 && norm.includes(nameNorm)) {
      return proj.id;
    }
  }
  return undefined;
}

function cleanLabelFromText(
  raw: string,
  removedFragments: (string | undefined)[],
  fallbackLabel: string
): string {
  let cleaned = raw;

  for (const frag of removedFragments) {
    if (!frag) continue;
    const escaped = frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(escaped, 'gi'), ' ');
  }

  // Strip command prefixes & trailing payment/frequency fillers
  cleaned = cleaned
    .replace(
      /^\s*(?:ajoute|ajouter|enregistre|enregistrer|note|noter|cree|creer|programme|programmer|mets|mettre|fais|faire)\s+/i,
      ' '
    )
    .replace(
      /\b(?:une|un|la|le|les|des|du|de|d'|l')?\s*(?:dépense|depense|revenu|recette|tâche|tache|rappel|alarme|opération|operation)\b/gi,
      ' '
    )
    .replace(
      /\b(?:par\s+carte(?:\s+bancaire)?|en\s+esp[eè]ces?|en\s+liquide|en\s+cash|par\s+mobile(?:\s+money)?|par\s+virement|par\s+cb)\b/gi,
      ' '
    )
    .replace(
      /\b(?:tous\s+les\s+jours|chaque\s+jour|toutes\s+les\s+semaines|chaque\s+semaine|tous\s+les\s+mois|chaque\s+mois)\b/gi,
      ' '
    )
    .replace(/\b(?:aujourd['’]?hui|demain|apr[èe]s-demain|hier)\b/gi, ' ')
    .replace(/\b(?:pour|de|du|des|à|a|en|par|le|la|les)\s*$/gi, ' ')
    .replace(/^\s*(?:de|du|des|d['’]|pour|à|a)\s+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 2) {
    return fallbackLabel;
  }

  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function parseVoiceCommand(
  rawText: string,
  options: {
    currency: CurrencyCode;
    customCategories?: CustomCategory[];
    wallets?: WalletAccount[];
    projects?: BudgetProject[];
  }
): ParsedVoiceCommand {
  const customCategories = options.customCategories || [];
  const wallets = options.wallets || [];
  const projects = options.projects || [];
  const currencyMeta = CURRENCY_MAP[options.currency] || CURRENCY_MAP.EUR;

  const trimmed = rawText.trim();
  const norm = normalizeText(trimmed);

  const kind = detectIntent(norm);
  const { amount, matchedText: amountMatched } = extractAmountAndMatch(
    trimmed,
    currencyMeta.decimals
  );
  const { time, matchedText: timeMatched } = extractTime(trimmed);
  const { date, matchedText: dateMatched } = extractDate(trimmed, kind);
  const hasExplicitDate = Boolean(dateMatched);
  const frequency = extractFrequency(norm, hasExplicitDate);
  const paymentMethod = extractPaymentMethod(norm);
  const walletId = inferWalletIdFromPayment(paymentMethod, wallets);
  const category = extractCategory(norm, customCategories, kind);
  const projectId = extractProjectId(norm, projects);

  const allCats = getAllCategories(customCategories);
  const catMeta = allCats.find((c) => c.id === category);
  const fallbackLabel =
    kind === 'income'
      ? 'Revenu vocal'
      : kind === 'task'
        ? 'Rappel vocal'
        : catMeta?.label || 'Dépense vocale';

  const label = cleanLabelFromText(
    trimmed,
    [amountMatched, timeMatched, dateMatched],
    fallbackLabel
  );

  return {
    kind,
    label,
    amount,
    category,
    paymentMethod,
    walletId,
    projectId,
    date,
    time: timeMatched ? time : kind === 'task' ? '09:00' : getCurrentTimeString(),
    frequency,
  };
}
