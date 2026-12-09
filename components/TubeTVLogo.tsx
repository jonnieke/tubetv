import React from 'react';

interface MarkProps {
  className?: string;
  size?: number;
}

/**
 * Concept 3 — TubeTV Afro-Modern Shield Play Portal.
 * East African shield silhouette in crimson red (#E50923) with a centered white Play triangle
 * and a refined warm-gold (#F59E0B) left accent arc.
 */
export const TubeTVMark: React.FC<MarkProps> = ({ className = '', size = 28 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 120 120"
    width={size}
    height={size}
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    <defs>
      <linearGradient id="tubetv-shield-red" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#f0162f" />
        <stop offset="100%" stopColor="#d90720" />
      </linearGradient>
      <linearGradient id="tubetv-shield-gold" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#f59e0b" />
      </linearGradient>
    </defs>
    {/* Warm-gold left accent arc */}
    <path
      d="M 48 10 C 16 37, 16 83, 48 110"
      fill="none"
      stroke="url(#tubetv-shield-gold)"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    {/* Bold crimson East African shield oval-diamond portal */}
    <path
      d="M 65 10 C 102 35, 102 85, 65 110 C 28 85, 28 35, 65 10 Z"
      fill="url(#tubetv-shield-red)"
    />
    {/* Crisp centered white Play triangle */}
    <path
      d="M 57 44 L 82 60 L 57 76 Z"
      fill="#ffffff"
      stroke="#ffffff"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

interface LogoProps {
  iconSize?: number;
  className?: string;
}

export const TubeTVLogo: React.FC<LogoProps> = ({ iconSize = 28, className = '' }) => (
  <span className={`inline-flex items-center gap-1.5 leading-none ${className}`}>
    <TubeTVMark size={iconSize} />
    <span>
      Tube<span>TV</span>
    </span>
  </span>
);

export default TubeTVLogo;
