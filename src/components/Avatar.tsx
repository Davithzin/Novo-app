import React, { useState } from 'react';
import type { UserStatus } from '../types/nexus.ts';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  accentColor?: string;
  status?: UserStatus | string;
  showStatus?: boolean;
  speaking?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

const STATUS_COLOR: Record<string, string> = {
  online: 'bg-emerald-500',
  idle: 'bg-amber-400',
  dnd: 'bg-rose-500',
  invisible: 'bg-slate-500',
  offline: 'bg-slate-600',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  accentColor = '#4F7DF3',
  status,
  showStatus = false,
  speaking = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const initials = (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_MAP[size]} overflow-hidden rounded-full flex items-center justify-center font-semibold text-white select-none transition-shadow duration-150 ${
          speaking ? 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-[#0B0E14]' : ''
        }`}
        style={{ backgroundColor: src && !failed ? '#181F2D' : accentColor }}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {showStatus && status && (
        <span
          aria-label={`Status: ${status}`}
          className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#0B0E14] ${
            STATUS_COLOR[status] || STATUS_COLOR.offline
          }`}
        />
      )}
    </div>
  );
};
