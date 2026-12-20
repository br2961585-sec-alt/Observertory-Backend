/**
 * Utility functions for Observatory
 */

/**
 * Convert polar coordinates to Cartesian (x, y) coordinates
 */
export function polarToCartesian(centerX, centerY, radius, angleInRadians) {
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

/**
 * Generate an SVG path string for an annular sector (pie wedge ring)
 */
export function describeArcSector(x, y, innerRadius, outerRadius, startAngle, endAngle) {
  const startInner = polarToCartesian(x, y, innerRadius, startAngle);
  const endInner = polarToCartesian(x, y, innerRadius, endAngle);
  const startOuter = polarToCartesian(x, y, outerRadius, startAngle);
  const endOuter = polarToCartesian(x, y, outerRadius, endAngle);

  const angleDiff = endAngle - startAngle;
  const largeArcFlag = angleDiff <= Math.PI ? '0' : '1';

  return [
    'M', startOuter.x, startOuter.y,
    'A', outerRadius, outerRadius, 0, largeArcFlag, 1, endOuter.x, endOuter.y,
    'L', endInner.x, endInner.y,
    'A', innerRadius, innerRadius, 0, largeArcFlag, 0, startInner.x, startInner.y,
    'Z',
  ].join(' ');
}

/**
 * Format memory sizes in MB or GB
 */
export function formatBytes(mbValue) {
  if (mbValue === undefined || mbValue === null) return '0 MB';
  if (mbValue >= 1024) {
    return `${(mbValue / 1024).toFixed(1)} GB`;
  }
  return `${Math.round(mbValue)} MB`;
}

/**
 * Return risk indicator styling tokens based on severity
 */
export function getRiskColor(riskLevel) {
  switch (riskLevel?.toLowerCase()) {
    case 'critical':
      return {
        bg: 'bg-red-500',
        text: 'text-red-500',
        border: 'border-red-500',
        badgeBg: 'bg-red-50 text-red-700 border-red-500',
        hex: '#ef4444',
      };
    case 'high':
      return {
        bg: 'bg-[#ff4d00]',
        text: 'text-[#ff4d00]',
        border: 'border-[#ff4d00]',
        badgeBg: 'bg-orange-50 text-[#ff4d00] border-[#ff4d00]',
        hex: '#ff4d00',
      };
    case 'medium':
      return {
        bg: 'bg-amber-500',
        text: 'text-amber-600',
        border: 'border-amber-500',
        badgeBg: 'bg-amber-50 text-amber-800 border-amber-500',
        hex: '#f59e0b',
      };
    case 'low':
    case 'optimal':
    default:
      return {
        bg: 'bg-emerald-600',
        text: 'text-emerald-700',
        border: 'border-emerald-600',
        badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-600',
        hex: '#10b981',
      };
  }
}

/**
 * Simple conditional class joiner
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

