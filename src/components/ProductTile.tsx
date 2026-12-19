import {
  Camera,
  Headphones,
  Laptop,
  Package,
  Smartphone,
  Usb,
  Watch,
} from 'lucide-react';
import { sanitizeImageUrl } from '../lib/format';

export function CategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: string;
  className?: string;
}) {
  switch (category) {
    case 'Laptops':
      return <Laptop className={className} aria-hidden="true" />;
    case 'Audio':
      return <Headphones className={className} aria-hidden="true" />;
    case 'Cameras':
      return <Camera className={className} aria-hidden="true" />;
    case 'Wearables':
      return <Watch className={className} aria-hidden="true" />;
    case 'Mobiles':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'Accessories':
      return <Usb className={className} aria-hidden="true" />;
    default:
      return <Package className={className} aria-hidden="true" />;
  }
}

export function ProductTile({
  name,
  category,
  imageUrl,
  aspectClass = 'aspect-[4/3]',
  heightClass,
  iconClass = 'w-6 h-6',
}: {
  name: string;
  category: string;
  imageUrl?: string;
  aspectClass?: string;
  heightClass?: string;
  iconClass?: string;
}) {
  const safeSrc = sanitizeImageUrl(imageUrl || '');
  const sizeClass = heightClass || aspectClass;

  if (safeSrc) {
    return (
      <div
        className={`${sizeClass} w-full rounded-lg bg-surface-subtle border border-border overflow-hidden flex items-center justify-center`}
      >
        <img
          src={safeSrc}
          alt={name}
          loading="lazy"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} w-full rounded-lg bg-surface-subtle border border-border flex flex-col items-center justify-center gap-2 text-primary/70 p-4`}
    >
      <div className="w-12 h-12 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
        <CategoryIcon category={category} className={iconClass} />
      </div>
      <span className="text-[11px] font-medium text-on-surface-muted truncate max-w-full">
        {category}
      </span>
    </div>
  );
}
