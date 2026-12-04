import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import './StoryPage.css';

const IMPACT_METRICS = [
  {
    value: '82 Provinces + NCR',
    label: 'Mapped nationwide across Luzon, Visayas, and Mindanao',
  },
  {
    value: '92% Direct to Growers',
    label: 'Of every booking goes straight to partner farms and families',
  },
  {
    value: 'QR Verified Passes',
    label: 'Instant slot reservations and smooth gate check-ins',
  },
];

const STEPS = [
  {
    number: '01',
    icon: 'pin',
    title: 'Discover something real',
    text: 'Search farms on the map by location, experience type, price, and rating. Read what your host offers and what to bring.',
  },
  {
    number: '02',
    icon: 'calendar',
    title: 'Make room, not overbookings',
    text: 'Choose a date and session with available slots. Your host confirms the request before your unique QR e-ticket is issued.',
  },
  {
    number: '03',
    icon: 'scan',
    title: 'A warm welcome at the gate',
    text: 'Download your pass from My bookings. Your host scans it once on arrival to check your group in smoothly.',
  },
  {
    number: '04',
    icon: 'star',
    title: 'Leave something useful behind',
    text: 'After a completed visit, share a rating and review to help the next visitor and give your host thoughtful feedback.',
  },
];

export default function StoryPage() {
  return (
    <Layout>
      <main className="our-story">
        {/* Section 1 — Cinematic Full-Width Hero */}
        <section className="our-story__hero" aria-labelledby="story-hero-title">
          <img
            className="our-story__hero-bg"
            src="/images/story/farm-landscape.jpg"
            alt="Terraced farm plots across a sunlit countryside landscape"
          />
          <div className="our-story__hero-scrim" aria-hidden="true" />
          <div className="our-story__hero-copy">
            <p className="our-story__hero-pill">ROOTED IN LOCAL. GROWING TOGETHER.</p>
            <h1 className="our-story__headline" id="story-hero-title">
              Good days for visitors. Better possibilities for growers.
            </h1>
            <p className="our-story__lead">
              AgriVisit brings local farms and curious people together — with authentic experiences and a simpler
              way to organize every visit.
            </p>
            <Link className="our-story__button our-story__button--solid" to="/discovery">
              Find your farm day →
            </Link>
          </div>
        </section>

        {/* Section 2 — Editorial Mission + Dark Forest Impact Strip */}
        <section className="our-story__mission-band" aria-labelledby="story-why-title">
          <div className="our-story__why">
            <div className="our-story__why-intro">
              <p className="our-story__label">MORE TIME IN THE FIELD. LESS TIME IN THE INBOX.</p>
              <h2 className="our-story__section-title" id="story-why-title">
                Why we built AgriVisit
              </h2>
            </div>
            <div className="our-story__why-text">
              <p className="our-story__body">
                An orchard walk, a first seedling, or a seasonal meal offers small farms steady income while helping
                visitors connect with the land behind their food. Yet manual social media inquiries and handwritten logs
                leave hosts juggling double bookings, missed visits, and scattered income records.
              </p>
              <p className="our-story__body">
                AgriVisit brings farm discovery, live session slots, digital QR day passes, and grower operations into
                one organized platform — making authentic rural tourism easier to find, book, and run.
              </p>
            </div>
          </div>

          <div className="our-story__impact-strip" aria-label="Platform reach and grower model">
            {IMPACT_METRICS.map((metric) => (
              <div className="our-story__impact-item" key={metric.value}>
                <p className="our-story__impact-value">{metric.value}</p>
                <p className="our-story__impact-label">{metric.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 3 — Clean 4-Step Journey + Borderless Host Split */}
        <section className="our-story__journey" aria-labelledby="story-steps-title">
          <div className="our-story__steps-block">
            <div className="our-story__steps-header">
              <p className="our-story__label">HOW AGRIVISIT WORKS</p>
              <h2 className="our-story__section-title" id="story-steps-title">
                From a little curiosity to a day well spent.
              </h2>
            </div>

            <div className="our-story__cards">
              {STEPS.map((step) => (
                <article className="our-story__card" key={step.number}>
                  <div className="our-story__card-top">
                    <div className="our-story__card-icon-wrap" aria-hidden="true">
                      <Icon name={step.icon} className="our-story__card-icon" />
                    </div>
                    <span className="our-story__step-num">{step.number}</span>
                  </div>
                  <h3 className="our-story__card-title">{step.title}</h3>
                  <p className="our-story__card-text">{step.text}</p>
                </article>
              ))}
            </div>
          </div>

          <div className="our-story__growers">
            <div className="our-story__growers-media">
              <img
                className="our-story__photo--growers"
                src="/images/story/farm-growers.jpg"
                alt="A grower leading visitors through the farm"
              />
            </div>
            <div className="our-story__growers-copy">
              <p className="our-story__label">FOR THE PEOPLE WHO GROW</p>
              <h2 className="our-story__section-title">The farm comes first.</h2>
              <p className="our-story__body">
                Hosts decide what to share, what each experience costs, when to welcome visitors, and how many guests
                they can comfortably accommodate.
              </p>
              <p className="our-story__body">
                A clear booking list and arrival check-in help a working farm prepare, while revenue records show
                which experiences work best — without replacing the craft that makes their farm special.
              </p>
              <Link className="our-story__button our-story__button--solid" to="/register/owner">
                Become a host →
              </Link>
            </div>
          </div>
        </section>

        {/* Section 4 — Dark Emerald Closing CTA & Credits Banner */}
        <section className="our-story__closing" aria-labelledby="story-closing-title">
          <div className="our-story__closing-main">
            <div className="our-story__closing-copy">
              <p className="our-story__closing-pill">BUILT FOR TOURISTS, HOSTS, AND ADMINISTRATORS</p>
              <h2 className="our-story__closing-title" id="story-closing-title">
                Ready to explore or host?
              </h2>
              <p className="our-story__closing-body">
                AgriVisit pairs an interactive farm map, digital QR day passes, and operational dashboards tailored to
                each role. Browse verified farm experiences or submit your farm for listing.
              </p>
            </div>
            <div className="our-story__closing-buttons">
              <Link className="our-story__button our-story__button--solid" to="/experiences">
                Explore experiences →
              </Link>
              <Link className="our-story__button our-story__button--ghost" to="/register/owner">
                Register your farm
              </Link>
            </div>
          </div>

          <div className="our-story__credits">
            <span>PROJECT PROPONENTS · Buenviaje, Lance T. · Lunar, Von Andrei G. · Silla, Jisselle Mae M.</span>
          </div>
        </section>
      </main>
    </Layout>
  );
}
