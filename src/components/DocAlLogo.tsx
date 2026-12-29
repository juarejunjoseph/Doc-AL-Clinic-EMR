import React from 'react';

interface DocAlLogoProps {
  compact?: boolean;
  size?: 'compact' | 'md' | 'lg';
  className?: string;
}

export const DocAlLogo: React.FC<DocAlLogoProps> = ({
  compact = false,
  size,
  className = '',
}) => {
  const resolvedSize = size ?? (compact ? 'compact' : 'md');
  const sizeClass =
    resolvedSize === 'lg'
      ? 'h-36 w-36 object-contain shrink-0'
      : resolvedSize === 'compact'
        ? 'h-20 w-20 object-contain shrink-0'
        : 'h-28 w-28 object-contain shrink-0';

  return (
    <div className={`inline-flex items-center bg-white ${className}`}>
      <img
        src="/assets/aistudio/image_0c7018f8.png"
        alt="Doc AL — Your health is a priority."
        referrerPolicy="no-referrer"
        className={sizeClass}
      />
    </div>
  );
};
