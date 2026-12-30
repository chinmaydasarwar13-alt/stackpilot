import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Star, Clock, ArrowRight, LayoutGrid, List } from 'lucide-react';
import { SERVICE_CATALOG, SERVICE_CATEGORIES } from '../data/serviceCatalog';
import { ServiceCategory, ServiceDifficulty } from '../types/services';
import { ServiceIcon } from '../components/layout/ServiceIcon';
import { Pagination } from '../components/common/Pagination';
import { EmptyState } from '../components/common/EmptyState';
import { useDebounce } from '../hooks/useDebounce';
import { useCloudStore } from '../engine/cloudStore';

type SortOption = 'interactive-first' | 'az' | 'za' | 'category';

function mapContextCategoryToCatalog(catParam: string): ServiceCategory[] | 'All' | 'Migration' {
  if (!catParam || catParam === 'All') return 'All';
  if (catParam === 'Developer tools') return ['DevOps', 'Integration'];
  if (catParam === 'AI and Machine Learning') return ['Analytics'];
  if (catParam === 'Migration') return 'Migration';
  return [catParam as ServiceCategory];
}

export const ServiceCatalogPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const catParam = searchParams.get('cat') || 'All';

  const progress = useCloudStore((s) => s.progress);
  const toggleFavoriteService = useCloudStore((s) => s.toggleFavoriteService);
  const favoriteIds = progress.favoriteServiceIds ?? [];

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 180);
  const [difficulty, setDifficulty] = useState<ServiceDifficulty | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'full' | 'favorites'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('interactive-first');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(24);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, catParam, difficulty, statusFilter, sortBy]);

  const recentServices = useMemo(
    () =>
      progress.recentlyPracticed
        .map((id) => SERVICE_CATALOG.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    [progress.recentlyPracticed]
  );

  const favoriteServices = useMemo(
    () =>
      favoriteIds
        .map((id) => SERVICE_CATALOG.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    [favoriteIds]
  );

  const mappedCat = mapContextCategoryToCatalog(catParam);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const list = SERVICE_CATALOG.filter((svc) => {
      if (mappedCat === 'Migration') return false;
      if (mappedCat !== 'All' && !mappedCat.includes(svc.category)) return false;
      if (difficulty !== 'All' && svc.difficulty !== difficulty) return false;
      if (statusFilter === 'full' && svc.status !== 'full') return false;
      if (statusFilter === 'favorites' && !favoriteIds.includes(svc.id)) return false;
      if (
        q &&
        !svc.name.toLowerCase().includes(q) &&
        !svc.shortName.toLowerCase().includes(q) &&
        !svc.description.toLowerCase().includes(q) &&
        !svc.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'az') return a.name.localeCompare(b.name);
      if (sortBy === 'za') return b.name.localeCompare(a.name);
      if (sortBy === 'category') return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      // interactive-first
      if (a.status !== b.status) return a.status === 'full' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [mappedCat, debouncedQuery, difficulty, statusFilter, sortBy, favoriteIds]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedServices = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const fullCount = SERVICE_CATALOG.filter((s) => s.status === 'full').length;

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
      {/* Compact AWS-Style Header Band */}
      <div className="flex flex-col gap-3 border-b border-line pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-[-0.015em] text-ink">
            {catParam === 'All' ? 'AWS Cloud Services Catalog' : catParam}
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Explore and practise simulated AWS infrastructure services locally.{' '}
            <span className="tabular-nums font-medium text-ink">{fullCount}</span> services feature full interactive consoles;{' '}
            <span className="tabular-nums font-medium text-ink">{SERVICE_CATALOG.length - fullCount}</span> provide honest architecture overviews.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link to="/architecture" className="btn-secondary">
            Architecture Builder
          </Link>
          <Link to="/console/ec2" className="btn-primary">
            Launch EC2 Console
          </Link>
        </div>
      </div>

      {/* Prominent Search & Filter Toolbar */}
      <div className="mt-4 card-aws p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search services by name, category, or description (e.g., EC2, S3, Kubernetes, SQL)…"
              className="input-aws pl-9 py-2"
              aria-label="Filter AWS services"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'full' | 'favorites')}
              className="input-aws w-auto py-2 text-[12.5px]"
              aria-label="Filter by availability"
            >
              <option value="all">All ({SERVICE_CATALOG.length})</option>
              <option value="full">Interactive only ({fullCount})</option>
              <option value="favorites">Favourites ({favoriteIds.length})</option>
            </select>

            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as ServiceDifficulty | 'All')}
              className="input-aws w-auto py-2 text-[12.5px]"
              aria-label="Filter by difficulty"
            >
              <option value="All">All levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="input-aws w-auto py-2 text-[12.5px]"
              aria-label="Sort services"
            >
              <option value="interactive-first">Sort: Interactive first</option>
              <option value="az">Sort: Name A → Z</option>
              <option value="za">Sort: Name Z → A</option>
              <option value="category">Sort: Category</option>
            </select>

            <div className="inline-flex rounded-[2px] border border-line-strong bg-panel overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`p-2 transition-colors ${viewMode === 'grid' ? 'bg-active text-link-blue' : 'text-ink-muted hover:bg-elevated'}`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`border-l border-line p-2 transition-colors ${viewMode === 'list' ? 'bg-active text-link-blue' : 'text-ink-muted hover:bg-elevated'}`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Result meta row */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[12px] text-ink-muted">
          <span className="tabular-nums">
            Showing <strong className="font-semibold text-ink">{filtered.length}</strong> of {SERVICE_CATALOG.length} services
            {catParam !== 'All' && <> in <strong className="text-ink">{catParam}</strong></>}
          </span>
          {(query || catParam !== 'All' || difficulty !== 'All' || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDifficulty('All');
                setStatusFilter('all');
                setSearchParams({});
              }}
              className="aws-link text-[12px]"
            >
              Clear all filters
            </button>
          )}
        </div>
      </div>

      {/* Favourites & Recently Visited Strip */}
      {(favoriteServices.length > 0 || recentServices.length > 0) && !query && catParam === 'All' && (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {favoriteServices.length > 0 && (
            <div className="card-aws px-3.5 py-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-ink-secondary">
                <Star className="h-3.5 w-3.5 text-[#ec7211] fill-[#ec7211]" />
                Favourites
              </div>
              <div className="flex flex-wrap gap-1.5">
                {favoriteServices.map((svc) => (
                  <Link
                    key={svc.id}
                    to={svc.consolePath}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-line bg-elevated px-2 py-1 text-[12px] font-medium text-link-blue hover:border-link-blue hover:underline"
                  >
                    <ServiceIcon id={svc.id} className="h-3.5 w-3.5" color={svc.accentColor} />
                    {svc.shortName}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {recentServices.length > 0 && (
            <div className="card-aws px-3.5 py-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-ink-secondary">
                <Clock className="h-3.5 w-3.5 text-ink-muted" />
                Recently visited
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentServices.map((svc) => (
                  <Link
                    key={svc.id}
                    to={svc.consolePath}
                    className="inline-flex items-center gap-1.5 rounded-[2px] border border-line bg-elevated px-2 py-1 text-[12px] font-medium text-ink hover:border-line-strong hover:text-link-blue"
                  >
                    <ServiceIcon id={svc.id} className="h-3.5 w-3.5" color={svc.accentColor} />
                    {svc.shortName}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Structured Service Grid / List */}
      <div className="mt-4">
        {mappedCat === 'Migration' ? (
          <div className="card-aws">
            <EmptyState
              icon={<LayoutGrid className="h-5 w-5" />}
              title="Migration services are planned"
              description="Application Migration Service, DMS, and Snow Family simulators are not implemented yet. Explore our interactive compute, storage, and database consoles."
              action={
                <button type="button" onClick={() => setSearchParams({})} className="btn-secondary">
                  Browse all services
                </button>
              }
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="card-aws">
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No matching services"
              description="Try broadening your search term, switching category, or clearing active filters."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setDifficulty('All');
                    setStatusFilter('all');
                    setSearchParams({});
                  }}
                  className="btn-secondary"
                >
                  Reset filters
                </button>
              }
            />
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedServices.map((svc) => {
              const isFull = svc.status === 'full';
              const isFav = favoriteIds.includes(svc.id);
              const visited = progress.exploredServices.includes(svc.id);
              return (
                <article
                  key={svc.id}
                  className="group flex min-h-[156px] flex-col rounded-[2px] border border-line bg-panel transition-colors hover:border-line-strong"
                >
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-line bg-elevated"
                        >
                          <ServiceIcon id={svc.id} className="h-4 w-4" color={svc.accentColor} />
                        </div>
                        <div className="min-w-0">
                          <Link
                            to={svc.consolePath}
                            className="block truncate text-[14px] font-bold text-link-blue hover:underline"
                          >
                            {svc.name}
                          </Link>
                          <span className="text-[11.5px] text-ink-muted">
                            {svc.category} · {svc.difficulty}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFavoriteService(svc.id)}
                        aria-label={isFav ? `Remove ${svc.name} from favourites` : `Add ${svc.name} to favourites`}
                        title={isFav ? 'Remove from favourites' : 'Bookmark service'}
                        className="shrink-0 rounded-[2px] p-1 text-ink-muted hover:bg-elevated hover:text-[#ec7211]"
                      >
                        <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#ec7211] text-[#ec7211]' : ''}`} />
                      </button>
                    </div>

                    <p className="mt-2.5 flex-1 text-[12.5px] leading-[1.45] text-ink-secondary">
                      {svc.description}
                    </p>
                  </div>

                  {/* Consistent aligned tile footer */}
                  <div className="flex items-center justify-between border-t border-line bg-elevated/50 px-4 py-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className={`h-2 w-2 rounded-full ${isFull ? 'bg-[#037f0c]' : 'bg-[#8a94a1]'}`}
                      />
                      <span className={isFull ? 'text-[#037f0c] dark:text-emerald-400' : 'text-ink-muted'}>
                        {isFull ? 'Interactive simulator' : 'Overview only'}
                      </span>
                      {visited && <span className="text-ink-muted font-normal">· Visited</span>}
                    </span>
                    <Link
                      to={svc.consolePath}
                      className="inline-flex items-center gap-1 font-semibold text-link-blue hover:underline"
                    >
                      {isFull ? 'Open' : 'Details'}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th className="w-8"></th>
                  <th>Service</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Difficulty</th>
                  <th>Availability</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedServices.map((svc) => {
                  const isFull = svc.status === 'full';
                  const isFav = favoriteIds.includes(svc.id);
                  return (
                    <tr key={svc.id}>
                      <td>
                        <button
                          type="button"
                          onClick={() => toggleFavoriteService(svc.id)}
                          aria-label={isFav ? `Remove ${svc.name} from favourites` : `Add ${svc.name} to favourites`}
                          className="text-ink-muted hover:text-[#ec7211]"
                        >
                          <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#ec7211] text-[#ec7211]' : ''}`} />
                        </button>
                      </td>
                      <td className="whitespace-nowrap">
                        <Link to={svc.consolePath} className="inline-flex items-center gap-2 font-semibold text-link-blue hover:underline">
                          <ServiceIcon id={svc.id} className="h-3.5 w-3.5" color={svc.accentColor} />
                          {svc.name}
                        </Link>
                      </td>
                      <td className="text-[12.5px] text-ink-secondary whitespace-nowrap">{svc.category}</td>
                      <td className="text-[12.5px] text-ink-secondary max-w-md">{svc.description}</td>
                      <td className="text-[12px] text-ink-muted whitespace-nowrap">{svc.difficulty}</td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium">
                          <span className={`h-2 w-2 rounded-full ${isFull ? 'bg-[#037f0c]' : 'bg-[#8a94a1]'}`} />
                          <span className={isFull ? 'text-[#037f0c] dark:text-emerald-400' : 'text-ink-muted'}>
                            {isFull ? 'Interactive' : 'Overview'}
                          </span>
                        </span>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <Link to={svc.consolePath} className="aws-link text-[12px]">
                          {isFull ? 'Open console →' : 'View overview →'}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {mappedCat !== 'Migration' && filtered.length > 0 && (
          <div className="mt-4 card-aws overflow-hidden">
            <Pagination
              page={safePage}
              pageSize={pageSize}
              totalItems={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[12, 24, 48, 100]}
            />
          </div>
        )}
      </div>

      {/* Category quick directory footer */}
      <div className="mt-8 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-muted">
          <span className="font-semibold text-ink-secondary">Categories:</span>
          {SERVICE_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSearchParams({ cat: c })}
              className="aws-link font-normal"
            >
              {c}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
