import { Navigate, useLocation } from 'react-router-dom';
import {
  getDefaultRouteForAccount,
  normalizeAccountRole,
  useAuth,
} from '../context/AuthContext.jsx';

export default function ProtectedRoute({
  allowedRoles = [],
  requireActive = true,
  redirectTo = '/login',
  children,
}) {
  const { user, account, role, status, loading } = useAuth();
  const location = useLocation();
  const normalizedRole = normalizeAccountRole(role || account?.role);
  const normalizedAllowedRoles = allowedRoles.map((entry) => normalizeAccountRole(entry));
  const isOwnerRoute = normalizedAllowedRoles.includes('owner') && !normalizedAllowedRoles.includes('tourist');

  if (loading) {
    return (
      <div className="auth-guard-loading" role="status" aria-live="polite">
        <p>Checking your AgriVisit session…</p>
      </div>
    );
  }

  if (!user) {
    const preferredRole = isOwnerRoute ? 'owner' : undefined;
    const redirectPath = `${location.pathname}${location.search || ''}`;
    const targetUrl =
      redirectTo === '/login' && redirectPath && redirectPath !== '/'
        ? `${redirectTo}?redirect=${encodeURIComponent(redirectPath)}`
        : redirectTo;
    return (
      <Navigate
        to={targetUrl}
        replace
        state={{ from: location, preferredRole }}
      />
    );
  }

  if (!account) {
    return (
      <Navigate
        to={redirectTo}
        replace
        state={{
          from: location,
          notice: 'We could not load your AgriVisit account profile. Please sign in again.',
        }}
      />
    );
  }

  const isAuthorizedRole =
    normalizedAllowedRoles.length === 0 ||
    normalizedAllowedRoles.includes(normalizedRole) ||
    (normalizedAllowedRoles.includes('tourist') && normalizedRole === 'owner') ||
    (isOwnerRoute && normalizedRole === 'admin');

  if (!isAuthorizedRole) {
    return <Navigate to={getDefaultRouteForAccount(account)} replace />;
  }

  if (isOwnerRoute && normalizedRole === 'owner' && status === 'pending') {
    return <Navigate to="/pending" replace />;
  }

  if (requireActive && status !== 'active') {
    const notice =
      status === 'pending'
        ? 'Your account is currently awaiting administrator approval.'
        : 'Your account is currently suspended. Please contact AgriVisit support.';
    return <Navigate to={redirectTo} replace state={{ notice }} />;
  }

  return children;
}
