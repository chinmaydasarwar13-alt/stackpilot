import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Bell,
  ChevronDown,
  ChevronUp,
  Terminal,
  User,
  RotateCcw,
  Sun,
  Moon,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  AlertCircle,
  Menu,
  LogOut,
  ExternalLink,
} from 'lucide-react';
import { AWS_REGIONS, AwsRegion } from '../../types/cloud';
import { useCloudStore } from '../../engine/cloudStore';
import { CliTerminal } from '../cli/CliTerminal';
import { AuthModal } from '../auth/AuthModal';
import { CommandPalette } from '../common/CommandPalette';
import { useTheme } from '../../hooks/useTheme';

export const CONTEXT_NAV_ITEMS: { id: string; label: string }[] = [
  { id: 'All', label: 'All services' },
  { id: 'Compute', label: 'Compute' },
  { id: 'Storage', label: 'Storage' },
  { id: 'Networking', label: 'Networking' },
  { id: 'Databases', label: 'Databases' },
  { id: 'Security', label: 'Security' },
  { id: 'Monitoring', label: 'Monitoring' },
  { id: 'Developer tools', label: 'Developer tools' },
  { id: 'AI and Machine Learning', label: 'AI and Machine Learning' },
  { id: 'Migration', label: 'Migration' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { theme, toggleTheme } = useTheme();

  const activeRegion = useCloudStore((s) => s.activeRegion);
  const setActiveRegion = useCloudStore((s) => s.setActiveRegion);
  const activePrincipal = useCloudStore((s) => s.activePrincipal);
  const setActivePrincipal = useCloudStore((s) => s.setActivePrincipal);
  const iamUsers = useCloudStore((s) => s.iamUsers);
  const iamRoles = useCloudStore((s) => s.iamRoles);
  const auditLog = useCloudStore((s) => s.auditLog);
  const cliDrawerOpen = useCloudStore((s) => s.cliDrawerOpen);
  const setCliDrawerOpen = useCloudStore((s) => s.setCliDrawerOpen);
  const toasts = useCloudStore((s) => s.toasts);
  const dismissToast = useCloudStore((s) => s.dismissToast);
  const user = useCloudStore((s) => s.user);
  const authLoading = useCloudStore((s) => s.authLoading);
  const restoreSession = useCloudStore((s) => s.restoreSession);
  const logoutAccount = useCloudStore((s) => s.logoutAccount);
  const setAuthModalOpen = useCloudStore((s) => s.setAuthModalOpen);
  const resetEnvironment = useCloudStore((s) => s.resetEnvironment);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const showCatalogSubnav =
    location.pathname === '/' || location.pathname.startsWith('/services/');
  const currentCat = searchParams.get('cat') || 'All';

  const isTopActive = (key: string) => {
    if (key === 'services')
      return location.pathname === '/' || location.pathname.startsWith('/console') || location.pathname.startsWith('/services');
    if (key === 'labs') return location.pathname.startsWith('/labs');
    if (key === 'projects')
      return location.pathname.startsWith('/architecture') || location.pathname.startsWith('/devsecops');
    if (key === 'docs') return location.pathname.startsWith('/cli');
    return false;
  };

  return (
    <div ref={menuRef} className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* ══════════════════════════════════════════════════════════════
          LEVEL 1 — GLOBAL DARK CHARCOAL NAVIGATION (AWS #232f3e)
         ══════════════════════════════════════════════════════════════ */}
      <header className="sticky top-0 z-40 h-12 bg-nav-dark text-white border-b border-[#161e2d]">
        <div className="mx-auto flex h-full max-w-[1600px] items-center gap-1 px-3 sm:px-4">
          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="mr-1 rounded-[2px] p-1.5 text-slate-200 hover:bg-nav-darker lg:hidden"
            aria-label="Toggle menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* StackPilot Brand */}
          <Link to="/" className="mr-3 flex shrink-0 items-center gap-2 py-1 pr-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="3" width="20" height="5" fill="#ec7211" />
              <rect x="2" y="10" width="14" height="4.5" fill="#ffffff" />
              <rect x="2" y="16.5" width="9" height="4.5" fill="#aab7b8" />
            </svg>
            <div className="leading-none">
              <span className="text-[14.5px] font-bold tracking-[-0.015em] text-white">
                StackPilot
              </span>
            </div>
          </Link>

          {/* Primary Level-1 Navigation Links */}
          <nav className="hidden lg:flex h-full items-center" aria-label="Global navigation">
            {/* Cloud services dropdown */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'services' ? null : 'services')}
                className={`flex h-full items-center gap-1 border-b-2 px-3 text-[12.5px] font-medium transition-colors ${
                  isTopActive('services')
                    ? 'border-[#ec7211] text-white'
                    : 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
                }`}
              >
                Cloud services
                <ChevronDown className="h-3.5 w-3.5 opacity-75" />
              </button>
              {openMenu === 'services' && (
                <div className="absolute left-0 top-full z-50 w-64 border border-[#323842] bg-nav-darker py-1.5 shadow-lg">
                  <Link
                    to="/"
                    className="flex items-center justify-between px-3.5 py-2 text-[12.5px] font-semibold text-[#ec7211] hover:bg-nav-dark"
                  >
                    <span>All cloud services</span>
                    <span>→</span>
                  </Link>
                  <div className="my-1 border-t border-white/10" />
                  {[
                    { label: 'EC2 — Virtual Servers', to: '/console/ec2' },
                    { label: 'S3 — Object Storage', to: '/console/s3' },
                    { label: 'IAM — Identity & Access', to: '/console/iam' },
                    { label: 'VPC — Virtual Networks', to: '/console/vpc' },
                    { label: 'Lambda — Serverless', to: '/console/lambda' },
                    { label: 'RDS — Relational Databases', to: '/console/rds' },
                    { label: 'SQS & SNS — Messaging', to: '/console/messaging' },
                    { label: 'CloudWatch & CloudTrail', to: '/console/cloudwatch' },
                    { label: 'Secrets Manager', to: '/console/secrets-manager' },
                  ].map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="block px-3.5 py-1.5 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <Link
              to="/labs"
              className={`flex h-full items-center border-b-2 px-3 text-[12.5px] font-medium transition-colors ${
                location.pathname === '/labs' && !searchParams.get('view')
                  ? 'border-[#ec7211] text-white'
                  : 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
              }`}
            >
              Learning paths
            </Link>

            <Link
              to="/labs"
              className={`flex h-full items-center border-b-2 px-3 text-[12.5px] font-medium transition-colors ${
                isTopActive('labs')
                  ? 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
                  : 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
              }`}
            >
              Practice labs
            </Link>

            {/* Projects dropdown */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'projects' ? null : 'projects')}
                className={`flex h-full items-center gap-1 border-b-2 px-3 text-[12.5px] font-medium transition-colors ${
                  isTopActive('projects')
                    ? 'border-[#ec7211] text-white'
                    : 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
                }`}
              >
                Projects
                <ChevronDown className="h-3.5 w-3.5 opacity-75" />
              </button>
              {openMenu === 'projects' && (
                <div className="absolute left-0 top-full z-50 w-56 border border-[#323842] bg-nav-darker py-1.5 shadow-lg">
                  <Link
                    to="/architecture"
                    className="block px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white"
                  >
                    <div className="font-medium text-white">Architecture Builder</div>
                    <div className="text-[11px] text-slate-400">Visual canvas &amp; validator</div>
                  </Link>
                  <Link
                    to="/devsecops"
                    className="block px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white"
                  >
                    <div className="font-medium text-white">DevSecOps Challenges</div>
                    <div className="text-[11px] text-slate-400">8 security scenarios</div>
                  </Link>
                  <Link
                    to="/dashboard"
                    className="block px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white"
                  >
                    <div className="font-medium text-white">Saved Environments</div>
                    <div className="text-[11px] text-slate-400">Snapshots &amp; diagrams</div>
                  </Link>
                </div>
              )}
            </div>

            {/* Documentation dropdown */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'docs' ? null : 'docs')}
                className={`flex h-full items-center gap-1 border-b-2 px-3 text-[12.5px] font-medium transition-colors ${
                  isTopActive('docs')
                    ? 'border-[#ec7211] text-white'
                    : 'border-transparent text-slate-200 hover:bg-nav-darker hover:text-white'
                }`}
              >
                Documentation
                <ChevronDown className="h-3.5 w-3.5 opacity-75" />
              </button>
              {openMenu === 'docs' && (
                <div className="absolute left-0 top-full z-50 w-56 border border-[#323842] bg-nav-darker py-1.5 shadow-lg">
                  <Link to="/cli" className="block px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white">
                    <div className="font-medium text-white">CLI Reference &amp; Terminal</div>
                    <div className="text-[11px] text-slate-400">Live simulated AWS CLI</div>
                  </Link>
                  <Link to="/console/cloudwatch?tab=audit" className="block px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white">
                    <div className="font-medium text-white">CloudTrail Audit Log</div>
                    <div className="text-[11px] text-slate-400">Inspect API activity</div>
                  </Link>
                  <Link to="/services/eks" className="flex items-center justify-between px-3.5 py-2 text-[12.5px] text-slate-200 hover:bg-nav-dark hover:text-white">
                    <span>Service Overviews</span>
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {/* Search trigger */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="ml-auto flex h-8 flex-1 max-w-[260px] items-center justify-between gap-2 rounded-[2px] border border-[#414d5c] bg-[#161e2d] px-2.5 text-[12px] text-slate-300 transition-colors hover:border-[#ec7211] hover:text-white"
            aria-label="Open command palette"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="truncate">Search services…</span>
            </span>
            <kbd className="hidden sm:inline-block rounded-[2px] border border-white/20 bg-white/10 px-1 py-0.5 font-mono text-[10px] leading-none text-slate-300">
              ⌘K
            </kbd>
          </button>

          {/* Region selector */}
          <select
            value={activeRegion}
            onChange={(e) => setActiveRegion(e.target.value as AwsRegion)}
            aria-label="Select AWS Region"
            className="hidden sm:block ml-1 h-8 rounded-[2px] border border-transparent bg-transparent px-2 text-[12px] font-medium text-slate-200 hover:bg-nav-darker focus:border-[#ec7211] focus:outline-none cursor-pointer"
          >
            {AWS_REGIONS.map((r) => (
              <option key={r.id} value={r.id} className="bg-nav-darker text-white">
                {r.id}
              </option>
            ))}
          </select>

          {/* CloudShell quick button */}
          <button
            type="button"
            onClick={() => setCliDrawerOpen(!cliDrawerOpen)}
            className={`hidden md:flex h-8 items-center gap-1 rounded-[2px] px-2 text-[12px] transition-colors ${
              cliDrawerOpen ? 'bg-nav-darker text-[#ec7211]' : 'text-slate-200 hover:bg-nav-darker hover:text-white'
            }`}
            title="Toggle CloudShell CLI drawer"
            aria-label="Toggle CloudShell CLI drawer"
          >
            <Terminal className="h-4 w-4" />
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'notif' ? null : 'notif')}
              className="relative flex h-8 w-8 items-center justify-center rounded-[2px] text-slate-200 hover:bg-nav-darker hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {auditLog.length > 0 && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#ec7211]" />
              )}
            </button>
            {openMenu === 'notif' && (
              <div className="absolute right-0 top-full z-50 w-80 border border-line-strong bg-panel text-ink shadow-lg">
                <div className="flex items-center justify-between border-b border-line bg-elevated px-3.5 py-2">
                  <span className="text-[12px] font-semibold">Recent Activity</span>
                  <Link to="/console/cloudwatch?tab=audit" className="text-[11px] aws-link">
                    View all
                  </Link>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-line">
                  {auditLog.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="px-3.5 py-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{ev.service} · {ev.action}</span>
                        <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                          {ev.timestamp.slice(11, 19)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-ink-secondary line-clamp-2">
                        {ev.message}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
              className="flex h-8 items-center gap-1.5 rounded-[2px] px-2 text-[12px] font-medium text-slate-200 hover:bg-nav-darker hover:text-white"
              aria-label="User profile menu"
            >
              <User className="h-4 w-4 text-slate-300" />
              <span className="hidden xl:inline max-w-[110px] truncate">
                {user ? user.name.split(' ')[0] : activePrincipal.name}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {openMenu === 'profile' && (
              <div className="absolute right-0 top-full z-50 w-64 border border-line-strong bg-panel text-ink shadow-lg">
                <div className="border-b border-line bg-elevated px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-[12.5px] font-semibold text-ink">
                      {user ? user.name : 'Anonymous Sandbox'}
                    </div>
                    {user && (
                      <span className="shrink-0 rounded-[2px] border border-line-strong bg-panel px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-accent">
                        {user.role}
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-ink-muted truncate">
                    {user ? user.email : `Account 123456789012 · ${activePrincipal.type}:${activePrincipal.name}`}
                  </div>
                </div>

                {/* IAM Principal Switcher */}
                <div className="border-b border-line px-3.5 py-2.5">
                  <label className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                    Active IAM Principal
                  </label>
                  <select
                    value={`${activePrincipal.type}:${activePrincipal.name}`}
                    onChange={(e) => {
                      const [type, name] = e.target.value.split(':');
                      if (type === 'root') {
                        setActivePrincipal({
                          type: 'root',
                          name: 'root',
                          arn: 'arn:aws:iam::123456789012:root',
                        });
                      } else if (type === 'user') {
                        const u = iamUsers.find((x) => x.userName === name);
                        if (u) setActivePrincipal({ type: 'user', name: u.userName, arn: u.arn });
                      } else if (type === 'role') {
                        const r = iamRoles.find((x) => x.roleName === name);
                        if (r) setActivePrincipal({ type: 'role', name: r.roleName, arn: r.arn });
                      }
                    }}
                    aria-label="Switch active IAM principal"
                    className="input-aws py-1 text-[12px] font-mono"
                  >
                    <option value="root:root">iam:root (full access)</option>
                    {iamUsers.map((u) => (
                      <option key={u.id} value={`user:${u.userName}`}>
                        user:{u.userName}
                      </option>
                    ))}
                    {iamRoles.map((r) => (
                      <option key={r.id} value={`role:${r.roleName}`}>
                        role:{r.roleName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="py-1 text-[12.5px]">
                  <Link
                    to="/dashboard"
                    className="block px-3.5 py-1.5 text-ink hover:bg-elevated"
                  >
                    Progress &amp; snapshots
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      toggleTheme();
                      setOpenMenu(null);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-1.5 text-ink hover:bg-elevated"
                  >
                    <span>Appearance: {theme === 'light' ? 'Light' : 'Dark'}</span>
                    {theme === 'light' ? <Moon className="h-3.5 w-3.5 text-ink-muted" /> : <Sun className="h-3.5 w-3.5 text-ink-muted" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      if (window.confirm('Reset the simulated environment back to default starter state?')) {
                        resetEnvironment();
                      }
                    }}
                    className="flex w-full items-center gap-2 px-3.5 py-1.5 text-ink hover:bg-elevated"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-ink-muted" />
                    Reset sandbox state
                  </button>
                </div>

                <div className="border-t border-line p-2">
                  {user ? (
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => {
                        void logoutAccount();
                        setOpenMenu(null);
                      }}
                      className="btn-secondary w-full justify-center text-[12px]"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        setAuthModalOpen(true, 'Save environments and sync lab progress with PostgreSQL.');
                      }}
                      className="btn-primary w-full justify-center text-[12px]"
                    >
                      Sign in / Create account
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="border-b border-[#323842] bg-nav-darker px-4 py-3 text-white lg:hidden space-y-3">
          <div className="grid grid-cols-2 gap-1.5 text-[12.5px]">
            <Link to="/" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">Cloud services</Link>
            <Link to="/labs" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">Practice labs</Link>
            <Link to="/architecture" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">Architecture</Link>
            <Link to="/devsecops" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">DevSecOps</Link>
            <Link to="/cli" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">AWS CLI</Link>
            <Link to="/dashboard" className="rounded-[2px] px-2.5 py-2 hover:bg-nav-dark">Progress</Link>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            <select
              value={activeRegion}
              onChange={(e) => setActiveRegion(e.target.value as AwsRegion)}
              aria-label="Mobile region selector"
              className="flex-1 rounded-[2px] border border-white/20 bg-nav-dark px-2 py-1.5 text-[12px] text-white"
            >
              {AWS_REGIONS.map((r) => (
                <option key={r.id} value={r.id}>{r.id}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setCliDrawerOpen(!cliDrawerOpen);
                setMobileOpen(false);
              }}
              className="rounded-[2px] border border-white/20 bg-nav-dark px-3 py-1.5 text-[12px] text-white"
            >
              Shell
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          LEVEL 2 — CONTEXTUAL NAVIGATION (Cloud Services Catalog)
         ══════════════════════════════════════════════════════════════ */}
      {showCatalogSubnav && (
        <nav
          aria-label="Cloud service categories"
          className="border-b border-line bg-chrome"
        >
          <div className="mx-auto flex max-w-[1600px] items-center overflow-x-auto px-3 sm:px-6">
            {CONTEXT_NAV_ITEMS.map((item) => {
              const active = currentCat === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigate(item.id === 'All' ? '/' : `/?cat=${encodeURIComponent(item.id)}`);
                  }}
                  className={`shrink-0 border-b-2 px-3 py-2.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-accent text-ink font-semibold'
                      : 'border-transparent text-ink-secondary hover:text-ink hover:border-line-strong'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Main Content with smooth CSS page transition */}
      <main className={`flex-1 min-w-0 min-h-[calc(100vh-6rem)] ${cliDrawerOpen ? 'pb-72' : ''}`}>
        <div key={location.pathname} className="page-enter">
          {children}
        </div>
      </main>

      {/* Subtle Cloud Console Footer */}
      <footer className="border-t border-line bg-chrome px-4 py-2 text-[11.5px] text-ink-muted sm:px-6">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="font-semibold text-ink-secondary">StackPilot Simulator</strong> — Local browser sandbox. Zero real cloud resources are created or billed.
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-1 hover:text-ink"
            >
              Search <kbd className="kbd-chip">⌘K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setCliDrawerOpen(!cliDrawerOpen)}
              className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-ink"
            >
              {cliDrawerOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              CloudShell
            </button>
          </div>
        </div>
      </footer>

      {/* Persistent CloudShell Bottom Drawer */}
      {cliDrawerOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-30 h-72 border-t-2 border-nav-dark bg-[#16191f] shadow-xl">
          <div className="flex h-8 items-center justify-between border-b border-white/10 bg-nav-dark px-4 text-white">
            <span className="flex items-center gap-2 text-[12px] font-medium">
              <Terminal className="h-3.5 w-3.5 text-[#ec7211]" />
              StackPilot CloudShell · <span className="font-mono text-slate-300">{activePrincipal.name}@{activeRegion}</span>
            </span>
            <div className="flex items-center gap-3">
              <Link
                to="/cli"
                onClick={() => setCliDrawerOpen(false)}
                className="text-[11.5px] text-slate-300 hover:text-white"
              >
                Open full screen
              </Link>
              <button
                type="button"
                onClick={() => setCliDrawerOpen(false)}
                className="text-slate-300 hover:text-white"
                aria-label="Close CloudShell"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="h-[calc(100%-32px)]">
            <CliTerminal compact />
          </div>
        </div>
      )}

      {/* Toast Notifications (AWS Polaris flashbar style) */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => {
          const icon =
            t.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-[#037f0c] shrink-0 mt-0.5" />
            ) : t.type === 'error' ? (
              <AlertCircle className="h-4 w-4 text-[#d91515] shrink-0 mt-0.5" />
            ) : t.type === 'warning' ? (
              <AlertTriangle className="h-4 w-4 text-[#d97706] shrink-0 mt-0.5" />
            ) : (
              <Info className="h-4 w-4 text-[#0972d3] shrink-0 mt-0.5" />
            );
          const bar =
            t.type === 'success'
              ? 'border-l-[#037f0c]'
              : t.type === 'error'
              ? 'border-l-[#d91515]'
              : t.type === 'warning'
              ? 'border-l-[#ec7211]'
              : 'border-l-[#0972d3]';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-[2px] border border-line-strong border-l-4 ${bar} bg-panel px-3.5 py-2.5 shadow-md`}
            >
              {icon}
              <div className="min-w-0 flex-1">
                <div className="text-[12.5px] font-semibold text-ink">{t.title}</div>
                <div className="mt-0.5 text-[12px] text-ink-secondary">{t.message}</div>
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-ink-muted hover:text-ink"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <AuthModal />
    </div>
  );
};
