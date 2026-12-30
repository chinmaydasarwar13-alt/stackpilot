import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  compact?: boolean;
}

/**
 * Consistent AWS Cloudscape empty state panel with clear guidance and direct recovery action.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
}) => (
  <div
    className={`flex flex-col items-center justify-center text-center ${
      compact ? 'py-7 px-4' : 'py-11 px-6'
    }`}
  >
    {icon && (
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[2px] border border-line bg-elevated text-ink-muted">
        {icon}
      </div>
    )}
    <h3 className="text-[14px] font-bold text-ink">{title}</h3>
    <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-ink-secondary">
      {description}
    </p>
    {(action || secondaryAction) && (
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {action}
        {secondaryAction}
      </div>
    )}
  </div>
);
