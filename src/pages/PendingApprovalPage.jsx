import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { readPendingOwnerFarmDraft } from '../lib/owner.js';
import '../register.css';

export default function PendingApprovalPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, account, role, status, loading, refreshAccount, signOut } = useAuth();
  const [checking, setChecking] = useState(false);

  const submitted = location.state?.submitted || null;
  const needsEmailConfirmation = Boolean(location.state?.needsEmailConfirmation);

  useEffect(() => {
    if (loading || !user || !account) return;
    if (role === 'owner' && status === 'active') {
      navigate('/owner/overview', { replace: true });
    }
  }, [loading, user, account, role, status, navigate]);

  const ownerName = account
    ? `${account.first_name} ${account.last_name}`.trim()
    : submitted
      ? `${submitted.firstName} ${submitted.lastName}`.trim()
      : 'Farm owner';
  const ownerEmail = account?.email || submitted?.email || user?.email || '';
  const savedDraft = readPendingOwnerFarmDraft(ownerEmail);
  const meta = user?.user_metadata || {};
  const farmTitle =
    submitted?.farmName ||
    savedDraft?.name ||
    meta.farm_name ||
    'Farm owner account';
  const resolvedCity =
    submitted?.farmCity || savedDraft?.city || meta.farm_city || meta.city || '';
  const resolvedProvince =
    submitted?.farmProvince || savedDraft?.province || meta.farm_province || meta.province || '';
  const farmLocation =
    resolvedCity || resolvedProvince
      ? [resolvedCity, resolvedProvince].filter(Boolean).join(', ')
      : 'Pending farm verification';
  const submittedDate = account?.created_at
    ? new Date(account.created_at).toLocaleDateString('en-PH', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'Submitted today';

  async function handleCheckStatus() {
    setChecking(true);
    const updated = await refreshAccount();
    setChecking(false);
    if (updated?.role === 'owner' && updated?.status === 'active') {
      navigate('/owner/overview', { replace: true });
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  return (
    <Layout>
      <div className="reg-shell">
        <div className="reg-split">
          <aside className="reg-story">
            <img
              className="reg-story__photo"
              src="/images/story/farm-landscape.jpg"
              alt=""
              aria-hidden="true"
            />
            <span className="reg-badge">Good days grow here</span>
            <div className="reg-story__body">
              <p className="reg-story__eyebrow">Real farms · Real connections</p>
              <h2 className="reg-story__heading">
                Discover &amp; manage local farm visits.
              </h2>
              <p className="reg-story__text">
                Connect directly with verified farms and manage your bookings in one place.
              </p>
            </div>
          </aside>

          <section className="reg-panel">
            <p className="reg-panel__eyebrow">Farm registration · Under review</p>
            <h1 className="reg-panel__heading">Your next chapter is taking root.</h1>
            <p className="reg-panel__text">
              Your owner account is created and awaiting administrator review. An administrator must approve
              your account before you can access the farm owner workspace.
            </p>

            {needsEmailConfirmation && (
              <div className="auth-alert auth-alert--warning" role="status">
                <strong>Confirm your email address</strong>
                <span>
                  Please check {ownerEmail || 'your inbox'} to confirm your email before logging in again.
                </span>
              </div>
            )}

            {submitted?.uploadWarning && (
              <div className="auth-alert auth-alert--warning" role="status">
                <strong>Additional farm setup needed</strong>
                <span>{submitted.uploadWarning}</span>
              </div>
            )}

            <div className="reg-pending-card">
              <p className="reg-pending-card__status">Pending administrator approval</p>
              <h2 className="reg-pending-card__name">{farmTitle}</h2>
              <p>Account status: {status || 'pending'} · {submittedDate}</p>
              <p>{ownerName} · {farmLocation}</p>
              {ownerEmail && <p>Decision updates: {ownerEmail}</p>}
              {submitted?.uploadedDocuments?.length > 0 && (
                <p>Documents uploaded: {submitted.uploadedDocuments.join(', ')}</p>
              )}
            </div>

            <div className="reg-step">
              <h3>01 · Submission received</h3>
              <p>Owner account details and verification submission are recorded for review.</p>
            </div>
            <div className="reg-step is-current">
              <h3>02 · Administrator review · Current step</h3>
              <p>An administrator checks your registration and may request corrections or more information.</p>
            </div>
            <div className="reg-step">
              <h3>03 · Approval &amp; publication · Not yet available</h3>
              <p>Once approved, your farm joins discovery and you can create experiences and open sessions.</p>
            </div>

            <h3 className="reg-section-title">Your farm is not public yet.</h3>
            <p className="reg-panel__text">
              Experience publishing and accepting bookings stay unavailable while approval is pending.
            </p>
            <p className="reg-hint">
              If changes are requested, the decision notice will explain what to update. Verification documents remain
              restricted to administrators.
            </p>

            {user ? (
              <>
                <button
                  className="reg-button reg-button--primary"
                  type="button"
                  onClick={handleCheckStatus}
                  disabled={checking}
                >
                  {checking ? 'Checking approval status…' : 'Check approval status →'}
                </button>
                <button
                  className="reg-button reg-button--ghost"
                  type="button"
                  onClick={handleSignOut}
                >
                  Log out
                </button>
              </>
            ) : (
              <Link className="reg-button reg-button--ghost" to="/login">
                Return to log in
              </Link>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
