import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import Layout from '../components/Layout.jsx';

const TERMS_SECTIONS = [
  {
    title: '1. Platform Scope & Verified Farm Listings',
    body: 'AgriVisit connects tourists with independent Philippine agritourism farms for guided harvest sessions, workshops, and farm stays. Every partner farm undergoes manual permit and identity verification by AgriVisit administrators before its listing becomes publicly visible.',
  },
  {
    title: '2. Bookings, Capacity Limits & Pricing',
    body: 'Reservations are subject to live session capacity set by the farm host. Total amounts reflect the per-guest rate published on the experience listing plus the platform service fee shown during checkout. Duplicate active bookings for the same tourist and session slot are prevented automatically.',
  },
  {
    title: '3. Cancellation & Rescheduling Window',
    body: 'Tourists may cancel eligible pending or confirmed bookings from My bookings in accordance with the platform cancellation window (default 48 hours prior to the scheduled session). Once a QR gate pass has been scanned and checked in at the farm gate, the visit can no longer be cancelled.',
  },
  {
    title: '4. Digital AGV-PASS Gate Passes & On-Site Conduct',
    body: 'Confirmed reservations issue a non-URL AGV-PASS ticket verified strictly by the host farm on arrival. Guests agree to follow farm safety guidelines, respect crops and livestock, and arrive within the scheduled session window.',
  },
  {
    title: '5. Reviews & Account Responsibilities',
    body: 'Guest reviews may only be submitted for verified completed or checked-in farm visits. Account holders are responsible for maintaining strong credentials and using separate tourist, farm owner, and administrator portals honestly.',
  },
];

const PRIVACY_SECTIONS = [
  {
    title: '1. Compliance with the Data Privacy Act of 2012 (RA 10173)',
    body: 'AgriVisit processes personal information in accordance with Republic Act No. 10173 (Philippine Data Privacy Act of 2012) and its Implementing Rules and Regulations, applying principles of transparency, legitimate purpose, and proportionality.',
  },
  {
    title: '2. Information We Collect',
    body: 'For tourists, we collect account details (name, email, phone number) and booking preferences needed to issue QR gate passes and coordinate farm arrivals. For farm owners, we collect business profiles, farm coordinates, and verification documents (valid government ID and business or LGU permits).',
  },
  {
    title: '3. Private Verification Document Storage',
    body: 'Owner verification documents are stored inside private, tenant-isolated object storage and accessed only through short-lived signed URLs by the submitting farm owner and authorized AgriVisit administrators during compliance review.',
  },
  {
    title: '4. How Booking Data Is Shared',
    body: 'When you book a farm session, only the guest details required for arrival coordination and QR gate verification (such as guest name, contact phone, headcount, and booking notes) are made visible to the specific host farm.',
  },
  {
    title: '5. Data Retention, Security & Your Rights',
    body: 'We enforce role-based access control, row-level database isolation, and encrypted transport to safeguard your records. You may request access, correction, or account review by contacting the AgriVisit platform administration team.',
  },
];

export default function LegalPage({ section = 'terms' }) {
  const isPrivacy = section === 'privacy';
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Service';
  const lead = isPrivacy
    ? 'How AgriVisit collects, protects, and uses tourist booking records and farm owner verification documents.'
    : 'Platform guidelines covering verified Philippine farm bookings, QR gate passes, cancellations, and partner responsibilities.';
  const sections = isPrivacy ? PRIVACY_SECTIONS : TERMS_SECTIONS;

  return (
    <Layout>
      <div className="page-shell" style={{ maxWidth: '860px', margin: '0 auto', padding: '2.5rem 1.25rem 4rem' }}>
        <div style={{ marginBottom: '1.25rem' }}>
          <Link className="button button--ghost" to="/">
            <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
            <span>Back to Explore farms</span>
          </Link>
        </div>

        <article className="console-card" style={{ padding: '2rem' }}>
          <header style={{ marginBottom: '1.75rem', borderBottom: '1px solid var(--border-subtle, #e2e8e2)', paddingBottom: '1.25rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '0.75rem' }}>
              <span className="about-eyebrow">
                {isPrivacy ? (
                  <ShieldCheck size={14} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <FileText size={14} strokeWidth={2.2} aria-hidden="true" />
                )}
                <span>AgriVisit Legal</span>
              </span>

              <div style={{ display: 'flex', gap: '0.5rem' }} role="tablist" aria-label="Legal documents">
                <Link
                  to="/terms"
                  className={`button ${!isPrivacy ? 'button--primary' : 'button--ghost'}`}
                  aria-current={!isPrivacy ? 'page' : undefined}
                >
                  Terms of Service
                </Link>
                <Link
                  to="/privacy"
                  className={`button ${isPrivacy ? 'button--primary' : 'button--ghost'}`}
                  aria-current={isPrivacy ? 'page' : undefined}
                >
                  Privacy Policy
                </Link>
              </div>
            </div>

            <h1 style={{ margin: '0 0 0.5rem', fontSize: 'clamp(1.65rem, 3vw, 2.15rem)' }}>{title}</h1>
            <p style={{ margin: 0, color: 'var(--text-secondary, #4b5c50)', lineHeight: 1.6 }}>{lead}</p>
          </header>

          <div style={{ display: 'grid', gap: '1.5rem' }}>
            {sections.map((item) => (
              <section key={item.title}>
                <h2 style={{ margin: '0 0 0.45rem', fontSize: '1.1rem' }}>{item.title}</h2>
                <p style={{ margin: 0, color: 'var(--text-secondary, #4b5c50)', lineHeight: 1.68 }}>
                  {item.body}
                </p>
              </section>
            ))}
          </div>

          <footer style={{ marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-subtle, #e2e8e2)', fontSize: '0.9rem', color: 'var(--text-secondary, #5c6b60)' }}>
            Effective 2026 &middot; AgriVisit Philippines &middot; Looking to host guests?{' '}
            <Link to="/register/owner">Register your farm</Link>.
          </footer>
        </article>
      </div>
    </Layout>
  );
}
