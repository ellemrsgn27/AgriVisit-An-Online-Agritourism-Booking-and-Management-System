import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  Compass,
  FileCheck2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Sprout,
  Star,
} from 'lucide-react';
import Layout from '../components/Layout.jsx';

const TOURIST_STEPS = [
  {
    number: '01',
    icon: Compass,
    title: 'Discover verified farms',
    description:
      'Filter permit-verified Philippine agritourism farms by region, crop or activity category, guest count, and live session availability on the Explore map.',
  },
  {
    number: '02',
    icon: CalendarCheck,
    title: 'Book & receive your non-URL QR pass',
    description:
      'Complete authenticated checkout to reserve your session and receive a unique, non-URL AGV-PASS digital ticket stored in My bookings.',
  },
  {
    number: '03',
    icon: QrCode,
    title: 'Check in at the farm gate & track your Farm Impact',
    description:
      'Show your AGV-PASS on arrival for instant two-step host verification and watch completed farm days add to your personal Farm Impact profile.',
  },
];

const OWNER_STEPS = [
  {
    number: '01',
    icon: FileCheck2,
    title: 'Submit farm profile & verification documents',
    description:
      'Create a partner account and upload your business permit and valid owner ID inside private, tenant-isolated document storage.',
  },
  {
    number: '02',
    icon: BadgeCheck,
    title: 'Admin verification & live listing',
    description:
      'AgriVisit administrators manually inspect permits, verify farm readiness, and record an approval audit trail before your listing goes live.',
  },
  {
    number: '03',
    icon: Sparkles,
    title: 'Manage experiences, scan QR passes & use AVI Insights Copilot',
    description:
      'Publish harvest sessions, verify guests with strict farm-isolated QR scanning, and turn occupancy trends into action with AVI Insights Copilot.',
  },
];

const TRUST_STANDARDS = [
  {
    icon: ShieldCheck,
    title: 'Manual permit verification',
    description:
      'No farm goes public automatically. Every partner application requires business permits, owner identity verification, and human-in-the-loop administrator approval.',
  },
  {
    icon: QrCode,
    title: 'Cryptographic AGV-PASS gate passes',
    description:
      'Each confirmed reservation issues a high-entropy, non-URL AGV-PASS code verified strictly against the host farm’s own active bookings.',
  },
  {
    icon: Star,
    title: 'Verified guest reviews & role isolation',
    description:
      'Reviews can only be submitted after a completed farm visit, while separate tourist, farm owner, and admin portals keep every workspace secure.',
  },
];

export default function HomePage() {
  return (
    <Layout>
      <div className="page-shell about-page">
        <section className="about-hero" aria-labelledby="about-hero-heading">
          <div className="about-hero__copy">
            <span className="about-eyebrow">
              <Sprout size={14} strokeWidth={2.2} aria-hidden="true" />
              About &amp; How AgriVisit Works
            </span>
            <h1 id="about-hero-heading" className="about-hero__title">
              Connecting travelers with permit-verified Philippine agritourism farms.
            </h1>
            <p className="about-hero__lead">
              AgriVisit bridges curious visitors and local growers across the Philippines—making it
              simple to discover authentic harvest sessions, book with transparent capacity limits,
              and check in seamlessly with secure digital QR gate passes.
            </p>
            <div className="about-hero__actions">
              <Link className="button button--primary" to="/">
                <span>Browse verified farms</span>
                <ArrowRight size={16} strokeWidth={2.1} aria-hidden="true" />
              </Link>
              <Link className="button button--ghost" to="/owner/register">
                Partner as a farm owner
              </Link>
            </div>
          </div>

          <div className="about-hero__media">
            <img
              src="/images/story/farm-landscape.jpg"
              alt="Cultivated Philippine farm terraces overlooking lush green hills"
              width="640"
              height="420"
            />
            <div className="about-hero__caption">
              <strong>Verified local partners</strong>
              <span>Permit-checked hosts · Live slot booking · Non-URL QR check-in</span>
            </div>
          </div>
        </section>

        <section className="about-section" aria-labelledby="about-tourists-heading">
          <div className="about-section__header">
            <p className="about-section__kicker">For tourists &amp; families</p>
            <h2 id="about-tourists-heading" className="about-section__title">
              How It Works for Tourists
            </h2>
            <p className="about-section__subtitle">
              Plan a transparent countryside day trip from discovery to arrival in three steps.
            </p>
          </div>

          <div className="about-steps-grid">
            {TOURIST_STEPS.map((step) => {
              const StepIcon = step.icon;
              return (
                <article className="about-step-card" key={step.number}>
                  <div className="about-step-card__head">
                    <span className="about-step-card__icon" aria-hidden="true">
                      <StepIcon size={20} strokeWidth={2} />
                    </span>
                    <span className="about-step-card__num">{step.number}</span>
                  </div>
                  <h3 className="about-step-card__title">{step.title}</h3>
                  <p className="about-step-card__desc">{step.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="about-section about-section--tinted" aria-labelledby="about-owners-heading">
          <div className="about-section__header about-section__header--split">
            <div>
              <p className="about-section__kicker">For farm owners &amp; growers</p>
              <h2 id="about-owners-heading" className="about-section__title">
                Partner Onboarding &amp; Operations
              </h2>
              <p className="about-section__subtitle">
                Everything independent Philippine farms need to welcome guests without inbox chaos.
              </p>
            </div>
            <Link className="button button--primary" to="/owner/register">
              Partner as a farm owner
            </Link>
          </div>

          <div className="about-steps-grid">
            {OWNER_STEPS.map((step) => {
              const StepIcon = step.icon;
              return (
                <article className="about-step-card" key={step.number}>
                  <div className="about-step-card__head">
                    <span className="about-step-card__icon about-step-card__icon--accent" aria-hidden="true">
                      <StepIcon size={20} strokeWidth={2} />
                    </span>
                    <span className="about-step-card__num">{step.number}</span>
                  </div>
                  <h3 className="about-step-card__title">{step.title}</h3>
                  <p className="about-step-card__desc">{step.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="about-section" aria-labelledby="about-trust-heading">
          <div className="about-section__header">
            <p className="about-section__kicker">Platform safeguards</p>
            <h2 id="about-trust-heading" className="about-section__title">
              Trust, Safety &amp; Verification Standards
            </h2>
            <p className="about-section__subtitle">
              Built so guests arrive with confidence and farm hosts retain full control at the gate.
            </p>
          </div>

          <div className="about-trust-grid">
            {TRUST_STANDARDS.map((item) => {
              const TrustIcon = item.icon;
              return (
                <article className="about-trust-card" key={item.title}>
                  <span className="about-trust-card__icon" aria-hidden="true">
                    <TrustIcon size={22} strokeWidth={2} />
                  </span>
                  <h3 className="about-trust-card__title">{item.title}</h3>
                  <p className="about-trust-card__desc">{item.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="about-cta-band" aria-label="Get started with AgriVisit">
          <div className="about-cta-band__copy">
            <h2>Ready to explore Philippine farm life?</h2>
            <p>
              Browse verified farms across Luzon, Visayas, and Mindanao—or register your farm to
              host your next seasonal harvest session.
            </p>
          </div>
          <div className="about-cta-band__actions">
            <Link className="button button--primary" to="/">
              Browse verified farms
            </Link>
            <Link className="about-cta-band__secondary" to="/owner/register">
              Partner as a farm owner
            </Link>
          </div>
        </section>
      </div>
    </Layout>
  );
}
