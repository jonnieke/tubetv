import React from 'react';

interface MarkProps {
  className?: string;
  size?: number;
}

/**
 * TubeTV Afro-Modern 3D Shield Play Portal (transparent PNG emblem).
 * Glossy metallic gold left crescent framing a ruby-red East African shield
 * with a centered white Play triangle.
 */
export const TubeTVMark: React.FC<MarkProps> = ({ className = '', size = 28 }) => (
  <img
    src="/logo-mark.png"
    alt=""
    aria-hidden="true"
    width={size}
    height={size}
    decoding="async"
    draggable={false}
    style={{ width: size, height: size }}
    className={`shrink-0 object-contain select-none ${className}`}
  />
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
