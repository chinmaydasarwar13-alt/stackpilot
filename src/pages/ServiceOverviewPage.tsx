import React, { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Info, Star } from 'lucide-react';
import { getServiceById, SERVICE_CATALOG } from '../data/serviceCatalog';
import { ServiceIcon } from '../components/layout/ServiceIcon';
import { StatusBadge } from '../components/common/StatusBadge';
import { useCloudStore } from '../engine/cloudStore';

export const ServiceOverviewPage: React.FC = () => {
  const { serviceId } = useParams<{ serviceId: string }>();
  const service = getServiceById(serviceId ?? '');
  const trackServiceVisit = useCloudStore((s) => s.trackServiceVisit);
  const toggleFavoriteService = useCloudStore((s) => s.toggleFavoriteService);
  const favs = useCloudStore((s) => s.progress.favoriteServiceIds ?? []);

  useEffect(() => {
    if (service) trackServiceVisit(service.id);
  }, [service, trackServiceVisit]);

  if (!service) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12 text-center">
        <h1 className="text-[18px] font-bold text-ink">Service not found</h1>
        <Link to="/" className="btn-secondary mt-4">
          Back to service catalog
        </Link>
      </div>
    );
  }

  const isFav = favs.includes(service.id);
  const related = service.relatedServices
    .map((id) => SERVICE_CATALOG.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
      <div className="mb-3 flex items-center gap-2 text-[12px] text-ink-muted">
        <Link to="/" className="inline-flex items-center gap-1 aws-link font-normal">
          <ArrowLeft className="h-3.5 w-3.5" />
          All services
        </Link>
        <span>/</span>
        <span>{service.category}</span>
        <span>/</span>
        <span className="text-ink font-medium">{service.name}</span>
      </div>

      <div className="card-aws">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-elevated/60 px-6 py-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border border-line bg-panel">
              <ServiceIcon id={service.id} className="h-5 w-5" color={service.accentColor} />
            </div>
            <div>
              <h1 className="text-[20px] font-bold text-ink">{service.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[12px] text-ink-secondary">
                <span>{service.category}</span>
                <span>·</span>
                <span>{service.difficulty}</span>
                <span>·</span>
                <StatusBadge status={service.status === 'full' ? 'full' : 'overview'} />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleFavoriteService(service.id)}
            className="btn-secondary"
          >
            <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#ec7211] text-[#ec7211]' : ''}`} />
            {isFav ? 'Bookmarked' : 'Bookmark'}
          </button>
        </div>

        <div className="p-6 space-y-6">
          <p className="text-[13.5px] leading-relaxed text-ink-secondary">{service.description}</p>

          {service.status === 'overview' && (
            <div className="flex items-start gap-2.5 rounded-[2px] border border-[#0972d3]/30 border-l-4 border-l-[#0972d3] bg-[#ebf4fc] dark:bg-[#1a2e44] px-4 py-3 text-[12.5px] text-ink">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0972d3]" />
              <div>
                <span className="font-semibold">Overview only: </span>
                A full interactive simulator for {service.name} has not been implemented yet. StackPilot clearly marks unimplemented services rather than showing fake consoles.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-[2px] border border-line p-4">
              <h2 className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-ink">
                Available Capabilities
              </h2>
              <ul className="space-y-2 text-[12.5px] text-ink-secondary">
                {service.capabilities.map((c, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#037f0c]" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[2px] border border-line p-4">
              <h2 className="mb-2.5 text-[12px] font-bold uppercase tracking-wide text-ink">
                Simulation Limitations
              </h2>
              <ul className="space-y-2 text-[12.5px] text-ink-secondary">
                {service.limitations.map((l, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ec7211]" />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {related.length > 0 && (
            <div className="border-t border-line pt-5">
              <h2 className="mb-3 text-[12px] font-bold uppercase tracking-wide text-ink">
                Related Services
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {related.map((rel) => (
                  <Link
                    key={rel.id}
                    to={rel.consolePath}
                    className="flex items-center justify-between rounded-[2px] border border-line bg-elevated/50 px-3.5 py-2.5 text-[12.5px] hover:border-line-strong hover:bg-elevated"
                  >
                    <div className="flex items-center gap-2.5">
                      <ServiceIcon id={rel.id} className="h-4 w-4" color={rel.accentColor} />
                      <div>
                        <div className="font-semibold text-link-blue">{rel.name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {rel.status === 'full' ? 'Interactive console' : 'Overview only'}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
