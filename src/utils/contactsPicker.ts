export interface PickedContact {
  name: string;
  companyName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  notes: string;
}

interface NativeContactAddress {
  addressLine?: string[];
  city?: string;
  region?: string;
  postalCode?: string;
  country?: string;
}

interface NativeContactResult {
  name?: string[];
  tel?: string[];
  email?: string[];
  address?: NativeContactAddress[];
}

interface ContactsManagerLike {
  select: (
    properties: string[],
    options?: { multiple?: boolean }
  ) => Promise<NativeContactResult[]>;
  getProperties?: () => Promise<string[]>;
}

function getContactsManager(): ContactsManagerLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as unknown as { contacts?: ContactsManagerLike };
  if (nav.contacts && typeof nav.contacts.select === 'function') {
    return nav.contacts;
  }
  return null;
}

export function isContactPickerSupported(): boolean {
  return getContactsManager() !== null;
}

function mapNativeContact(raw: NativeContactResult): PickedContact {
  const addrObj = raw.address?.[0];
  const addressParts = [
    ...(Array.isArray(addrObj?.addressLine) ? addrObj.addressLine : []),
    addrObj?.postalCode || '',
    addrObj?.region || '',
  ]
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    name: (raw.name?.[0] || '').trim(),
    companyName: '',
    phone: (raw.tel?.[0] || '').trim(),
    email: (raw.email?.[0] || '').trim().toLowerCase(),
    address: addressParts.join(', '),
    city: (addrObj?.city || '').trim(),
    notes: '',
  };
}

export async function pickDeviceContacts(options?: {
  multiple?: boolean;
}): Promise<PickedContact[]> {
  const manager = getContactsManager();
  if (!manager) {
    throw new Error('UNSUPPORTED');
  }

  let requestedProps = ['name', 'tel', 'email'];
  if (typeof manager.getProperties === 'function') {
    try {
      const supported = await manager.getProperties();
      const desired = ['name', 'tel', 'email', 'address'];
      const filtered = desired.filter((p) => supported.includes(p));
      if (filtered.length > 0) requestedProps = filtered;
    } catch {
      // keep safe default properties
    }
  }

  const results = await manager.select(requestedProps, {
    multiple: Boolean(options?.multiple),
  });
  return results
    .map(mapNativeContact)
    .filter((c) => Boolean(c.name || c.phone || c.email));
}

function decodeQuotedPrintable(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '=' && i + 2 < input.length) {
      const hex = input.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    bytes.push(input.charCodeAt(i) & 0xff);
  }
  try {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  } catch {
    return input;
  }
}

function unescapeVCardValue(raw: string): string {
  return raw
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

export function parseVCardText(text: string): PickedContact[] {
  // Unfold soft-wrapped lines per RFC 6350
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalized
    .replace(/=\n/g, '') // quoted-printable soft breaks
    .replace(/\n[ \t]/g, '');

  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const contacts: PickedContact[] = [];

  for (const block of blocks) {
    const endIdx = block.search(/END:VCARD/i);
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const lines = body.split('\n');

    let fn = '';
    let nFallback = '';
    let companyName = '';
    let phone = '';
    let email = '';
    let address = '';
    let city = '';
    let notes = '';

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) continue;
      const keyPart = line.slice(0, colonIdx).trim();
      const rawVal = line.slice(colonIdx + 1);
      const segments = keyPart.split(';');
      const propName = (segments[0] || '').split('.').pop()?.toUpperCase() || '';
      const isQP = segments.some((s) => s.toUpperCase().includes('QUOTED-PRINTABLE'));
      const decoded = unescapeVCardValue(isQP ? decodeQuotedPrintable(rawVal) : rawVal);

      if (!decoded) continue;

      if (propName === 'FN' && !fn) {
        fn = decoded;
      } else if (propName === 'N' && !nFallback) {
        const parts = decoded.split(';').map((p) => p.trim());
        // N:Last;First;Middle;Prefix;Suffix
        nFallback = [parts[1], parts[0]].filter(Boolean).join(' ');
      } else if (propName === 'ORG' && !companyName) {
        companyName = decoded.split(';').map((p) => p.trim()).filter(Boolean).join(' · ');
      } else if (propName === 'TEL' && !phone) {
        phone = decoded.replace(/^tel:/i, '').trim();
      } else if (propName === 'EMAIL' && !email) {
        email = decoded.trim().toLowerCase();
      } else if (propName === 'ADR' && !address && !city) {
        // ADR:PO;Ext;Street;City;Region;Postal;Country
        const parts = decoded.split(';').map((p) => p.trim());
        const street = [parts[2], parts[1]].filter(Boolean).join(', ');
        city = parts[3] || '';
        const extra = [parts[4], parts[5], parts[6]].filter(Boolean).join(' ');
        address = [street, extra].filter(Boolean).join(', ');
      } else if (propName === 'NOTE' && !notes) {
        notes = decoded;
      }
    }

    const finalName = fn || nFallback || companyName;
    if (finalName || phone || email) {
      contacts.push({
        name: finalName || phone || email,
        companyName,
        phone,
        email,
        address,
        city,
        notes,
      });
    }
  }

  return contacts;
}

export async function pickContactsFromVcfFile(file: File): Promise<PickedContact[]> {
  const text = await file.text();
  return parseVCardText(text);
}
