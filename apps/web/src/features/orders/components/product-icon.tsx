import {
  Mouse,
  Keyboard,
  Headphones,
  Cable,
  Camera,
  HardDrive,
  Speaker,
  Monitor,
  PlugZap,
  BatteryCharging,
  Layers3,
  Laptop,
} from 'lucide-react';
const icons: Record<string, typeof Mouse> = {
  'WM-001': Mouse,
  'MK-002': Keyboard,
  'WH-005': Headphones,
  'UC-006': Cable,
  'WC-007': Camera,
  'SS-008': HardDrive,
  'BS-011': Speaker,
  'MA-009': Monitor,
  'UH-003': PlugZap,
  'PB-010': BatteryCharging,
  'DM-012': Layers3,
  'LS-004': Laptop,
};
export function ProductIcon({ sku, small = false }: { sku: string; small?: boolean }) {
  const Icon = icons[sku] ?? Layers3;
  return (
    <span className={`product-icon ${small ? 'product-icon-small' : ''}`}>
      <Icon size={small ? 19 : 24} strokeWidth={1.5} />
    </span>
  );
}
