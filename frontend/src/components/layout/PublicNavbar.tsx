import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Menu, Shield, X } from 'lucide-react';
import { Button } from '../ui/Button';

const NAV_LINKS = [
  { label: 'Overview', href: '/#overview', sectionId: 'overview' },
  { label: 'How It Works', href: '/#how-it-works', sectionId: 'how-it-works' },
  { label: 'Capabilities', href: '/#capabilities', sectionId: 'capabilities' },
  { label: 'Human Oversight', href: '/#human-led', sectionId: 'human-led' },
];

export function PublicNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  function handleSectionNav(sectionId: string) {
    setMobileOpen(false);
    if (location.pathname !== '/') {
      navigate(`/#${sectionId}`);
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <header
      className={`sticky top-0 z-40 transition-colors duration-page border-b ${
        scrolled
          ? 'bg-navy-950/90 backdrop-blur-md border-white/[0.09]'
          : 'bg-navy-950/55 backdrop-blur-sm border-white/[0.07]'
      }`}
    >
      <div className="mx-auto max-w-[1380px] h-[82px] px-6 sm:px-10 lg:px-14 flex items-center justify-between gap-6">
        {/* Brand Wordmark */}
        <Link
          to="/"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="inline-flex items-center gap-3 group"
          aria-label="SENTINEL home"
        >
          <span className="grid place-items-center w-9 h-9 rounded-[10px] border border-lime-signal/45 bg-lime-signal/[0.07] text-lime-signal transition-colors duration-micro group-hover:border-lime-signal">
            <Shield size={19} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="font-display text-[19px] font-bold tracking-[0.20em] text-ink-primary">
            SENTINEL<span className="text-lime-signal">.</span>
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-8"
        >
          {NAV_LINKS.map((item) => (
            <button
              key={item.sectionId}
              type="button"
              onClick={() => handleSectionNav(item.sectionId)}
              className="text-sm font-medium text-ink-secondary hover:text-cyan-electric transition-colors duration-micro cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Right Utility & Actions */}
        <div className="hidden md:flex items-center gap-6">
          <div className="hidden xl:inline-flex items-center gap-2.5 font-mono text-[13px] tracking-[0.12em] text-ink-muted">
            <span
              className="w-2 h-2 rounded-full bg-lime-signal shadow-[0_0_10px_rgba(183,244,90,0.8)] animate-sentinel-pulse"
              aria-hidden="true"
            />
            <span>PLATFORM READY</span>
          </div>

          <Link
            to="/sign-in"
            className="text-sm font-medium text-ink-secondary hover:text-lime-signal transition-colors duration-micro"
          >
            Sign in
          </Link>

          <Link to="/sign-in?mode=explore">
            <Button variant="primary" size="sm">
              <span>Explore SENTINEL</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </Link>
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden grid place-items-center w-10 h-10 rounded-btn border border-white/15 text-ink-primary hover:border-cyan-electric/50 transition-colors"
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-white/10 bg-navy-950/98 px-6 py-6 space-y-5">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
            {NAV_LINKS.map((item) => (
              <button
                key={item.sectionId}
                type="button"
                onClick={() => handleSectionNav(item.sectionId)}
                className="text-left py-2 text-[15px] font-medium text-ink-secondary hover:text-cyan-electric transition-colors"
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
            <Link to="/sign-in" className="w-full">
              <Button variant="secondary" size="md" className="w-full">
                Sign in to Workspace
              </Button>
            </Link>
            <Link to="/sign-in?mode=explore" className="w-full">
              <Button variant="primary" size="md" className="w-full">
                <span>Explore SENTINEL</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
