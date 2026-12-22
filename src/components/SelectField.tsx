import { ReactNode, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  leadingIcon?: ReactNode;
  compact?: boolean;
  children: ReactNode;
}

/**
 * Borderless tonal select with symmetrical left/right icon insets
 * and a custom chevron replacing inconsistent native browser arrows.
 */
export function SelectField({
  leadingIcon,
  compact = false,
  className = '',
  children,
  ...props
}: SelectFieldProps) {
  return (
    <div className="relative flex w-full min-w-0 items-center">
      {leadingIcon && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center text-[#71717A] dark:text-[#9CA3AF]"
        >
          {leadingIcon}
        </span>
      )}
      <select
        {...props}
        className={`w-full min-w-0 cursor-pointer appearance-none truncate rounded-md bg-[#F2F2F5] font-medium text-[#111113] transition-colors focus:bg-[#E9E9EE] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111113]/20 dark:bg-[#1F1F26] dark:text-[#F4F4F5] dark:focus:bg-[#272730] dark:focus-visible:ring-[#F4F4F5]/20 ${
          compact ? 'h-10 text-[11px] sm:h-11 sm:text-[12px]' : 'h-11 text-[12.5px]'
        } ${leadingIcon ? 'pl-10 pr-10' : 'pl-3.5 pr-10'} ${className}`}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A] dark:text-[#9CA3AF]"
        strokeWidth={2}
      />
    </div>
  );
}
