import { Navigate, useLocation } from 'react-router-dom';
import { getDefaultRouteForAccount, useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({
  allowedRoles = [],
  requireActive = true,
  redirectTo = '/login',
  children,
}) {
  const { user, account, role, status, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-guard-loading" role="status" aria-live="polite">
        <p>Checking your AgriVisit session…</p>
      </div>
    );
  }

  if (!user) {
    const preferredRole = allowedRoles.length === 1 && allowedRoles[0] === 'owner' ? 'owner' : undefined;
    return (
      <Navigate
        to={redirectTo}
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

  if (allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return <Navigate to={getDefaultRouteForAccount(account)} replace />;
  }

  if (role === 'owner' && status === 'pending') {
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
