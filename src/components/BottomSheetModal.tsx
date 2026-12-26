import { ReactNode, useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface BottomSheetModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: 'md' | 'lg' | 'xl';
  children: ReactNode;
}

const MODAL_SIZE_CLASS: Record<'md' | 'lg' | 'xl', string> = {
  md: 'sm:max-w-[460px]',
  lg: 'sm:max-w-[600px]',
  xl: 'sm:max-w-[740px]',
};

export function BottomSheetModal({
  open,
  onClose,
  title,
  size = 'md',
  children,
}: BottomSheetModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="nb-backdrop-enter fixed inset-0 bg-[#111113]/45 backdrop-blur-[3px] transition-opacity dark:bg-black/65"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`nb-modal-3d relative z-10 flex max-h-[92dvh] w-full flex-col rounded-t-lg bg-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] dark:bg-[#16161A] ${MODAL_SIZE_CLASS[size]} sm:rounded-lg`}
      >
        <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-[#D4D4D8] dark:bg-[#32323A] sm:hidden" />
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 id={titleId} className="text-[14px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F5]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-9 w-9 items-center justify-center rounded bg-[#F2F2F5] text-[#52525B] transition-colors hover:bg-[#E7E7EC] hover:text-[#111113] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111113] dark:bg-[#222228] dark:text-[#A1A1AA] dark:hover:bg-[#2C2C34] dark:hover:text-[#F4F4F5] dark:focus-visible:ring-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}
