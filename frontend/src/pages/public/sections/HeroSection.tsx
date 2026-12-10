import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Network, Shield } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SectionKicker } from '../../../components/ui/SectionKicker';
import { NetworkGlobe } from '../../../components/visual/NetworkGlobe';

export function HeroSection() {
  function scrollToHowItWorks() {
    document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden sentinel-hero-canvas min-h-[calc(100vh-82px)] flex flex-col justify-center"
    >
      {/* Subtle architectural grid overlay */}
      <div
        className="pointer-events-none absolute inset-0 sentinel-grid-overlay opacity-70"
        aria-hidden="true"
      />

      {/* Ambient controlled depth glows */}
      <div
        className="pointer-events-none absolute top-[14%] right-[10%] w-[520px] h-[520px] rounded-full bg-cyan-electric/[0.08] blur-[120px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 left-[14%] w-[440px] h-[440px] rounded-full bg-lime-signal/[0.05] blur-[120px]"
        aria-hidden="true"
      />

      {/* 3D Signature Network Globe — positioned right on desktop, seamless vignette */}
      <div className="pointer-events-auto lg:pointer-events-auto absolute inset-y-0 right-[-8%] w-full lg:w-[64%] xl:w-[62%] opacity-30 sm:opacity-40 lg:opacity-95 z-[1]">
        <NetworkGlobe />
        {/* Soft horizontal edge mask so text legibility is never compromised */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, #061019 0%, rgba(6,16,25,0.72) 22%, transparent 46%, transparent 86%, #061019 100%)',
          }}
          aria-hidden="true"
        />
      </div>

      {/* Main Hero Content Container */}
      <div className="relative z-10 mx-auto w-full max-w-[1380px] px-6 sm:px-10 lg:px-14 pt-12 pb-20 lg:py-16">
        <div className="max-w-[600px] animate-sentinel-fade-up">
          <SectionKicker
            label="INTELLIGENCE FOR A CONNECTED WORLD"
            accent="lime"
            className="mb-7"
          />

          <h1
            id="hero-heading"
            className="font-display font-bold text-ink-primary text-[48px] sm:text-[62px] lg:text-[72px] xl:text-[76px] leading-[1.01] tracking-[-0.045em]"
          >
            See beyond
            <br />
            the <span className="sentinel-gradient-alert">alert.</span>
            <br />
            Understand
            <br />
            the threat<span className="text-lime-signal">.</span>
          </h1>

          <p className="mt-7 max-w-[490px] text-[16px] leading-[1.78] text-ink-secondary">
            Turn scattered security alerts into clear, contextual intelligence.
            SENTINEL helps security teams understand suspicious activity,
            investigate evidence, and make better-informed decisions.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-5">
            <Link to="/sign-in?mode=explore">
              <Button variant="primary" size="lg">
                <span>Explore SENTINEL</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Button>
            </Link>

            <Button
              variant="ghost"
              size="lg"
              onClick={scrollToHowItWorks}
              className="px-2 text-ink-primary/90 hover:text-cyan-electric"
            >
              See How It Works
            </Button>
          </div>

          {/* Hairline-separated proof pillars (exact reference cadence) */}
          <div className="mt-14 pt-6 border-t border-white/[0.11] flex flex-wrap items-center gap-x-7 gap-y-3">
            <div className="inline-flex items-center gap-2.5 text-sm text-ink-secondary">
              <Activity size={16} className="text-cyan-electric shrink-0" aria-hidden="true" />
              <span>Context-driven analysis</span>
            </div>
            <div className="inline-flex items-center gap-2.5 text-sm text-ink-secondary">
              <Network size={16} className="text-cyan-electric shrink-0" aria-hidden="true" />
              <span>Connected intelligence</span>
            </div>
            <div className="inline-flex items-center gap-2.5 text-sm text-ink-secondary">
              <Shield size={16} className="text-cyan-electric shrink-0" aria-hidden="true" />
              <span>Human-led decisions</span>
            </div>
          </div>
        </div>

        {/* Bottom-right Network Visualization Caption */}
        <div className="mt-12 lg:mt-0 lg:absolute lg:right-14 lg:bottom-8 inline-flex items-center gap-2.5 font-mono text-[13px] tracking-[0.13em] text-ink-muted">
          <span
            className="w-2 h-2 rounded-full bg-lime-signal shadow-[0_0_10px_rgba(183,244,90,0.85)] animate-sentinel-pulse"
            aria-hidden="true"
          />
          <span>NETWORK VISUALIZATION</span>
          <span className="text-ink-subtle" aria-hidden="true">
            /
          </span>
          <span>CONCEPTUAL ENVIRONMENT</span>
        </div>
      </div>
    </section>
  );
}
