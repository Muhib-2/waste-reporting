import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { isAdmin, isSuperadmin, isCleaner, isResident, homeFor } from '../roles.js';

const Forbidden = () => <p className="p-8 text-center text-red-600">You are not allowed to view this page.</p>;

export function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

// Residents only; admins and cleaners have their own start page.
export function ReporterRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return isResident(user) ? children : <Navigate to={homeFor(user)} replace />;
}

// Area admins and the administrator.
export function AdminRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return isAdmin(user) ? children : <Forbidden />;
}

// Cleaners only.
export function CleanerRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return isCleaner(user) ? children : <Forbidden />;
}

// The administrator only.
export function SuperadminRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return isSuperadmin(user) ? children : <Forbidden />;
}
