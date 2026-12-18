import type { RiskCategory } from '../types/banking';

export function formatNaira(value: number | undefined | null): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₦0';
  const sign = num < 0 ? '-' : '';
  return `${sign}₦${Math.abs(Math.round(num)).toLocaleString('en-NG')}`;
}

export function formatNairaCompact(value: number | undefined | null): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₦0';
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${sign}₦${(abs / 1_000_000_000).toFixed(2)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}₦${(abs / 1_000_000).toFixed(abs >= 100_000_000 ? 1 : 2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}₦${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  }
  return `${sign}₦${Math.round(abs).toLocaleString('en-NG')}`;
}

export function formatNumber(value: number | undefined | null, decimals = 0): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-NG', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatPct(ratioOrPct: number | undefined | null, isAlreadyPct = false, decimals = 1): string {
  const num = Number(ratioOrPct ?? 0);
  if (!Number.isFinite(num)) return '0.0%';
  const val = isAlreadyPct ? num : num * 100;
  return `${val.toFixed(decimals)}%`;
}

export const BRAND_COLORS = {
  navy: '#12304A',
  navyLight: '#1E4A70',
  emerald: '#0B6B53',
  emeraldSoft: '#16876B',
  gold: '#D4A72C',
  amber: '#F59E0B',
  danger: '#DC2626',
  slate: '#64748B',
  border: '#DDE5EE',
  canvas: '#F4F7FA',
};

export function getRiskTextColor(category: RiskCategory): string {
  switch (category) {
    case 'Low Risk':
      return 'text-[#0B6B53]';
    case 'Moderate Risk':
      return 'text-[#B45309]';
    case 'High Risk':
      return 'text-[#C2410C]';
    case 'Very High Risk':
      return 'text-[#DC2626]';
  }
}

export function getRiskBarColor(category: RiskCategory): string {
  switch (category) {
    case 'Low Risk':
      return '#0B6B53';
    case 'Moderate Risk':
      return '#D4A72C';
    case 'High Risk':
      return '#F59E0B';
    case 'Very High Risk':
      return '#DC2626';
  }
}

export function truncateLabel(label: string, maxLen = 18): string {
  if (label.length <= maxLen) return label;
  return `${label.slice(0, maxLen - 1)}…`;
}
