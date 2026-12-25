import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Camera, Plus, ScanBarcode, Search } from 'lucide-react';
import {
  StockItem,
  StockMovementType,
  recordStockMovement,
} from '../../services/stockClient';
import { BottomSheetModal } from '../BottomSheetModal';

interface StockScannerModalProps {
  open: boolean;
  items: StockItem[];
  onClose: () => void;
  onMovementDone: () => Promise<void>;
  onCreateWithSku: (sku: string) => void;
  onNotify?: (message: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

export function StockScannerModal({
  open,
  items,
  onClose,
  onMovementDone,
  onCreateWithSku,
  onNotify,
}: StockScannerModalProps) {
  const [code, setCode] = useState('');
  const [movType, setMovType] = useState<StockMovementType>('out');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCode('');
      setQty('1');
      setReason('');
      setCameraError('');
      setFormError('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => {
      window.clearTimeout(timer);
      stopCamera();
    };
  }, [open, stopCamera]);

  const startCamera = async () => {
    setCameraError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('La caméra n’est pas disponible sur cet appareil.');
      return;
    }
    const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (!DetectorCtor) {
      setCameraError(
        'Le scan caméra automatique n’est pas pris en charge par ce navigateur. Utilisez un lecteur USB/Bluetooth ou saisissez le code ci-dessous.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      const detector = new DetectorCtor({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
      });

      const scanLoop = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const results = await detector.detect(videoRef.current);
            const raw = results[0]?.rawValue?.trim();
            if (raw) {
              setCode(raw.toUpperCase());
              stopCamera();
              onNotify?.(`Code détecté : ${raw}`);
              return;
            }
          }
        } catch {
          // ignore transient frame errors
        }
        rafRef.current = window.requestAnimationFrame(() => void scanLoop());
      };

      rafRef.current = window.requestAnimationFrame(() => void scanLoop());
    } catch {
      stopCamera();
      setCameraError('Autorisation caméra refusée. Vous pouvez saisir ou scanner le code au clavier.');
    }
  };

  const matchedItem = useMemo(() => {
    const clean = code.trim().toLowerCase();
    if (!clean) return null;
    return (
      items.find((i) => i.sku.trim().toLowerCase() === clean) ||
      items.find((i) => i.name.trim().toLowerCase() === clean) ||
      items.find(
        (i) =>
          (i.sku && i.sku.toLowerCase().includes(clean)) || i.name.toLowerCase().includes(clean)
      ) ||
      null
    );
  }, [code, items]);

  const handleApplyMovement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!matchedItem) return;
    const parsedQty = Number(qty.replace(',', '.'));
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setFormError('Indiquez une quantité supérieure à 0.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await recordStockMovement(matchedItem.id, {
        type: movType,
        quantity: parsedQty,
        reason:
          reason.trim() ||
          (movType === 'in' ? 'Entrée via scanner' : 'Sortie via scanner'),
      });
      onNotify?.(
        `${movType === 'in' ? 'Entrée' : 'Sortie'} de ${parsedQty} ${matchedItem.unit} enregistrée (${matchedItem.name}).`
      );
      await onMovementDone();
      setCode('');
      setQty('1');
      setReason('');
      inputRef.current?.focus();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Mouvement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheetModal
      open={open}
      onClose={onClose}
      title="Scanner code-barres / QR"
    >
      <div className="space-y-4">
        {/* Camera preview area */}
        <div className="overflow-hidden rounded-lg border border-black/[0.08] bg-[#111113] dark:border-white/[0.1]">
          {cameraActive ? (
            <div className="relative aspect-[16/10] w-full">
              <video
                ref={videoRef}
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-28 w-56 rounded-lg border-2 border-[#34D399]/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]" />
              </div>
              <button
                type="button"
                onClick={stopCamera}
                className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-3 py-1.5 text-[11.5px] font-semibold text-white"
              >
                Arrêter
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-7 text-center text-white">
              <ScanBarcode className="h-8 w-8 text-[#34D399]" />
              <p className="max-w-xs text-[12px] text-white/75">
                Utilisez votre caméra, un lecteur code-barres, ou tapez simplement le code ou le nom.
              </p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-white px-3.5 text-[12px] font-semibold text-[#111113]"
              >
                <Camera className="h-4 w-4" />
                Activer la caméra
              </button>
            </div>
          )}
        </div>

        {cameraError && (
          <p className="rounded-md bg-[#FEF3C7] px-3 py-2 text-[11.5px] font-medium text-[#92400E] dark:bg-[#2B2110] dark:text-[#FCD34D]">
            {cameraError}
          </p>
        )}

        {/* Code input (also catches keyboard-emulated USB barcode scanners) */}
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#6E6E77] dark:text-[#A1A1AA]">
            Code-barres, code article ou nom
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E96]" />
            <input
              ref={inputRef}
              type="text"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setFormError('');
              }}
              placeholder="Scannez ou tapez un code (ex. ART-001)…"
              className="h-11 w-full rounded-md bg-[#F2F2F5] pl-9 pr-3 font-mono text-[13px] uppercase text-[#111113] focus:outline-none focus:ring-2 focus:ring-[#111113] dark:bg-[#1E1E24] dark:text-[#F4F4F5]"
            />
          </div>
        </div>

        {/* Result */}
        {code.trim() && matchedItem ? (
          <form
            onSubmit={(e) => void handleApplyMovement(e)}
            className="space-y-3 rounded-lg border border-black/[0.08] bg-[#FAFAFC] p-3.5 dark:border-white/[0.09] dark:bg-[#1B1B22]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-bold text-[#111113] dark:text-[#F4F4F5]">
                  {matchedItem.name}
                </div>
                <div className="truncate font-mono text-[11px] text-[#6E6E77] dark:text-[#A1A1AA]">
                  {matchedItem.sku || 'Sans code'} · Reste : {matchedItem.quantity} {matchedItem.unit}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMovType('in')}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                  movType === 'in'
                    ? 'bg-[#047857] text-white'
                    : 'bg-white text-[#52525B] dark:bg-[#121217] dark:text-[#A1A1AA]'
                }`}
              >
                <ArrowDownLeft className="h-4 w-4" />
                Entrée (+)
              </button>
              <button
                type="button"
                onClick={() => setMovType('out')}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                  movType === 'out'
                    ? 'bg-[#D97706] text-white'
                    : 'bg-white text-[#52525B] dark:bg-[#121217] dark:text-[#A1A1AA]'
                }`}
              >
                <ArrowUpRight className="h-4 w-4" />
                Sortie (−)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                step="any"
                min="0.01"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                aria-label="Quantité"
                className="h-10 rounded-md bg-white px-3 font-mono text-[13.5px] font-bold text-[#111113] tabular-nums dark:bg-[#121217] dark:text-[#F4F4F5]"
              />
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Motif (optionnel)"
                className="col-span-2 h-10 rounded-md bg-white px-3 text-[12px] text-[#111113] dark:bg-[#121217] dark:text-[#F4F4F5]"
              />
            </div>

            {formError && (
              <p className="rounded bg-[#FFF1F2] px-2.5 py-1.5 text-[11.5px] font-medium text-[#BE123C] dark:bg-[#4C0519]/40 dark:text-[#FDA4AF]">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="nb-btn-accent h-10 w-full rounded-md text-[12.5px] font-semibold disabled:opacity-50"
            >
              {saving
                ? 'Validation…'
                : movType === 'in'
                  ? `Valider l’entrée (+${qty || '0'})`
                  : `Valider la sortie (−${qty || '0'})`}
            </button>
          </form>
        ) : code.trim() ? (
          <div className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-black/[0.12] px-4 py-5 text-center dark:border-white/[0.12]">
            <p className="text-[12.5px] text-[#52525B] dark:text-[#A1A1AA]">
              Aucun article ne correspond au code{' '}
              <strong className="font-mono text-[#111113] dark:text-[#F4F4F5]">
                {code.trim().toUpperCase()}
              </strong>
              .
            </p>
            <button
              type="button"
              onClick={() => {
                const sku = code.trim().toUpperCase();
                stopCamera();
                onClose();
                onCreateWithSku(sku);
              }}
              className="nb-btn-accent inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12px] font-semibold"
            >
              <Plus className="h-4 w-4" />
              Créer un article avec ce code
            </button>
          </div>
        ) : null}
      </div>
    </BottomSheetModal>
  );
}
