import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-[2px] bg-elevated border border-line/60 ${className}`}
  />
);

/**
 * Matches ServiceCatalogPage header + toolbar + rectangular tile grid geometry to prevent CLS.
 */
export const CatalogSkeleton: React.FC = () => (
  <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6" role="status" aria-label="Loading services">
    <div className="flex flex-col gap-3 border-b border-line pb-4 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2">
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-8 w-36" />
      </div>
    </div>
    <div className="mt-4 card-aws p-3 space-y-2.5">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-4 w-44" />
    </div>
    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="rounded-[2px] border border-line bg-panel min-h-[156px] p-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <Skeleton className="h-8 w-8 shrink-0" />
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
          <div className="mt-4 flex justify-between border-t border-line pt-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-12" />
          </div>
        </div>
      ))}
    </div>
    <span className="sr-only">Loading StackPilot console…</span>
  </div>
);

/**
 * Matches ConsoleLayout sidebar + header + resource table geometry to eliminate layout shift during lazy chunk load.
 */
export const ConsoleSkeleton: React.FC = () => (
  <div className="flex min-h-[calc(100vh-3rem)] flex-col lg:flex-row" role="status" aria-label="Loading console">
    <aside className="hidden lg:block w-[220px] shrink-0 border-r border-line bg-chrome p-4 space-y-3">
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-3 w-36" />
      <div className="pt-4 space-y-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-full" />
        ))}
      </div>
    </aside>
    <div className="flex-1 min-w-0">
      <div className="border-b border-line bg-panel px-4 py-3 sm:px-6 space-y-2">
        <Skeleton className="h-3.5 w-56" />
        <div className="flex justify-between items-center">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-8 w-32" />
        </div>
      </div>
      <div className="p-4 sm:p-5 space-y-3">
        <Skeleton className="h-12 w-full" />
        <div className="card-aws p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
    </div>
    <span className="sr-only">Loading service console…</span>
  </div>
);
