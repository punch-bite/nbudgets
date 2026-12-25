import { NBudgetLogo } from './NBudgetLogo';

interface MicroserviceLogoProps {
  size?: number;
  variant?: 'tile' | 'bare';
  className?: string;
}

export function AgenciesLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="agences" className={className} />;
}

export function StockLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="stock" className={className} />;
}

export function FinancesLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="finances" className={className} />;
}

export function SettingsLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="parametres" className={className} />;
}

export function ProfileLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="profile" className={className} />;
}

export function GlobalSuiteLogo({
  size = 32,
  variant = 'tile',
  className = '',
}: MicroserviceLogoProps) {
  return <NBudgetLogo size={size} variant={variant} tone="global" className={className} />;
}
