import {
  Baby,
  BookOpen,
  Briefcase,
  Car,
  Coffee,
  Dumbbell,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  MoreHorizontal,
  Music,
  PawPrint,
  Phone,
  Plane,
  ShoppingBag,
  Ticket,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  CategoryIconName,
  CustomCategory,
  ExpenseCategory,
  getCategoryMeta,
} from '../types/expense';

interface CategoryIconProps {
  category?: string;
  iconName?: CategoryIconName;
  customCategories?: CustomCategory[];
  className?: string;
  strokeWidth?: number;
}

export function renderCategoryGlyph(
  iconName: CategoryIconName,
  className: string,
  strokeWidth: number
) {
  switch (iconName) {
    case 'utensils':
      return <Utensils className={className} strokeWidth={strokeWidth} />;
    case 'car':
      return <Car className={className} strokeWidth={strokeWidth} />;
    case 'home':
      return <Home className={className} strokeWidth={strokeWidth} />;
    case 'heart':
      return <HeartPulse className={className} strokeWidth={strokeWidth} />;
    case 'ticket':
      return <Ticket className={className} strokeWidth={strokeWidth} />;
    case 'bag':
      return <ShoppingBag className={className} strokeWidth={strokeWidth} />;
    case 'briefcase':
      return <Briefcase className={className} strokeWidth={strokeWidth} />;
    case 'graduation':
      return <GraduationCap className={className} strokeWidth={strokeWidth} />;
    case 'wifi':
      return <Wifi className={className} strokeWidth={strokeWidth} />;
    case 'zap':
      return <Zap className={className} strokeWidth={strokeWidth} />;
    case 'gift':
      return <Gift className={className} strokeWidth={strokeWidth} />;
    case 'plane':
      return <Plane className={className} strokeWidth={strokeWidth} />;
    case 'coffee':
      return <Coffee className={className} strokeWidth={strokeWidth} />;
    case 'dumbbell':
      return <Dumbbell className={className} strokeWidth={strokeWidth} />;
    case 'baby':
      return <Baby className={className} strokeWidth={strokeWidth} />;
    case 'paw':
      return <PawPrint className={className} strokeWidth={strokeWidth} />;
    case 'wrench':
      return <Wrench className={className} strokeWidth={strokeWidth} />;
    case 'wallet':
      return <Wallet className={className} strokeWidth={strokeWidth} />;
    case 'trending':
      return <TrendingUp className={className} strokeWidth={strokeWidth} />;
    case 'music':
      return <Music className={className} strokeWidth={strokeWidth} />;
    case 'phone':
      return <Phone className={className} strokeWidth={strokeWidth} />;
    case 'book':
      return <BookOpen className={className} strokeWidth={strokeWidth} />;
    case 'more':
    default:
      return <MoreHorizontal className={className} strokeWidth={strokeWidth} />;
  }
}

export function CategoryIcon({
  category,
  iconName,
  customCategories,
  className = 'h-5 w-5',
  strokeWidth = 2,
}: CategoryIconProps) {
  if (iconName) {
    return renderCategoryGlyph(iconName, className, strokeWidth);
  }

  switch (category) {
    case ExpenseCategory.Alimentation:
      return <Utensils className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Transport:
      return <Car className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Logement:
      return <Home className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Sante:
      return <HeartPulse className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Loisirs:
      return <Ticket className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Achats:
      return <ShoppingBag className={className} strokeWidth={strokeWidth} />;
    case ExpenseCategory.Autre:
      return <MoreHorizontal className={className} strokeWidth={strokeWidth} />;
    default: {
      const meta = category ? getCategoryMeta(category, customCategories) : undefined;
      return renderCategoryGlyph(meta?.icon || 'more', className, strokeWidth);
    }
  }
}
