import React from 'react';

interface MarkProps {
  className?: string;
  size?: number;
}

/**
 * Concept 1 — TubeTV Crimson Play Ribbon "T" Monogram.
 * Folded crimson-red ribbon forming a bold "T" whose top-right wing tapers into a forward Play triangle.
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
      <linearGradient id="tubetv-ribbon-bright" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#ff1e38" />
        <stop offset="100%" stopColor="#e50923" />
      </linearGradient>
      <linearGradient id="tubetv-ribbon-deep" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#b9061b" />
        <stop offset="100%" stopColor="#7f0412" />
      </linearGradient>
    </defs>
    {/* Deep fold shadow (back layer of folded ribbon T) */}
    <path
      d="M 16 28 C 16 20 22 16 30 16 H 78 L 106 36 C 110 39 110 45 106 48 L 78 68 H 72 V 98 C 72 106 66 110 58 110 H 50 C 42 110 38 106 38 98 V 48 H 30 C 22 48 16 44 16 36 Z"
      fill="url(#tubetv-ribbon-deep)"
      opacity="0.92"
    />
    {/* Front bright ribbon bar + forward Play triangle wing */}
    <path
      d="M 16 26 C 16 20 21 16 27 16 H 76 L 104 36 C 109 39.5 109 44.5 104 48 L 76 68 L 76 52 L 90 42 L 76 32 H 28 C 21 32 16 31 16 26 Z"
      fill="url(#tubetv-ribbon-bright)"
    />
    {/* Left-to-stem folded ribbon loop */}
    <path
      d="M 24 30 H 48 C 56 30 60 35 60 44 V 102 C 60 107 56 110 50 110 H 44 C 39 110 36 107 36 102 V 46 H 24 C 19 46 16 43 16 38 C 16 33 19 30 24 30 Z"
      fill="url(#tubetv-ribbon-bright)"
    />
    {/* Inner dark ribbon slit for unmistakable folded 3D depth */}
    <path
      d="M 27 36 H 75 L 84 42 L 75 48 H 60 V 96 C 60 99 57 101 54 101 V 46 C 54 41 51 39 46 39 H 27 Z"
      fill="#080c0d"
      fillOpacity="0.45"
    />
    {/* Crisp forward Play arrowhead highlight */}
    <path
      d="M 78 20 L 105 39 C 108 41 108 43 105 45 L 78 64 Z"
      fill="url(#tubetv-ribbon-bright)"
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
