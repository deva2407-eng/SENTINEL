import { PublicFooter } from '../../components/layout/PublicFooter';
import { PublicNavbar } from '../../components/layout/PublicNavbar';
import { CapabilitiesSection } from './sections/CapabilitiesSection';
import { HeroSection } from './sections/HeroSection';
import { HowItWorksSection } from './sections/HowItWorksSection';
import { HumanLedSection } from './sections/HumanLedSection';
import { ProblemApproachSection } from './sections/ProblemApproachSection';

export function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-navy-900 text-ink-primary">
      <PublicNavbar />
      <main className="flex-1">
        <HeroSection />
        <ProblemApproachSection />
        <HowItWorksSection />
        <CapabilitiesSection />
        <HumanLedSection />
      </main>
      <PublicFooter />
    </div>
  );
}
