import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Navbar, { SidebarToggle } from './components/Navbar.jsx';
import TopNavbar from './components/TopNavbar.jsx';
import NotificationBell from './components/NotificationBell.jsx';
import { isAdmin } from './roles.js';
import Footer from './components/Footer.jsx';
import { ProtectedRoute, ReporterRoute, AdminRoute, SuperadminRoute, CleanerRoute } from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import SubmitReport from './pages/SubmitReport.jsx';
import MapView from './pages/MapView.jsx';
import ReportList from './pages/ReportList.jsx';
import ReportDetail from './pages/ReportDetail.jsx';
import MyReports from './pages/MyReports.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import Escalations from './pages/Escalations.jsx';
import Manage from './pages/Manage.jsx';
import WorkBoard from './pages/WorkBoard.jsx';
import Jobs from './pages/Jobs.jsx';
import Cleaners from './pages/Cleaners.jsx';

// District admins work from their dashboard; they do not use the public home page.
function HomeOrDashboard() {
  const { user } = useAuth();
  if (user?.role === 'admin') return <Navigate to="/admin/board" replace />;
  if (user?.role === 'cleaner') return <Navigate to="/jobs" replace />;
  return <Home />;
}

const DESKTOP = '(min-width: 768px)';
const STORAGE_KEY = 'kwr.sidebarOpen';

function useIsDesktop() {
  const [match, setMatch] = useState(() => window.matchMedia(DESKTOP).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const on = (e) => setMatch(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return match;
}

export default function App() {
  const isDesktop = useIsDesktop();
  const location = useLocation();
  const [desktopOpen, setDesktopOpen] = useState(() => localStorage.getItem(STORAGE_KEY) !== 'false');
  const [mobileOpen, setMobileOpen] = useState(false);
  const open = isDesktop ? desktopOpen : mobileOpen;

  const toggle = () => (isDesktop ? setDesktopOpen((v) => !v) : setMobileOpen((v) => !v));

  useEffect(() => { localStorage.setItem(STORAGE_KEY, String(desktopOpen)); }, [desktopOpen]);
  useEffect(() => { setMobileOpen(false); }, [location.pathname, isDesktop]);

  useEffect(() => {
    if (isDesktop || !mobileOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMobileOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isDesktop, mobileOpen]);

  // Leaflet maps only re-measure on window resize; fire one when the content width has finished changing.
  useEffect(() => {
    if (!isDesktop) return undefined;
    const t = setTimeout(() => window.dispatchEvent(new Event('resize')), 270);
    return () => clearTimeout(t);
  }, [desktopOpen, isDesktop]);

  const { user } = useAuth();
  const sidebar = isAdmin(user);

  return (
    <div className={`flex min-h-screen flex-col transition-[padding] duration-[250ms] ease-[cubic-bezier(0.4,0,0.2,1)] print:pl-0 ${sidebar && isDesktop && desktopOpen ? 'pl-[252px]' : 'pl-0'}`}>
      {sidebar ? <Navbar open={open} isDesktop={isDesktop} onClose={() => setMobileOpen(false)} onToggle={toggle} /> : <TopNavbar />}
      <div className={`print:hidden sticky top-0 z-30 h-14 items-center ${sidebar ? 'flex' : 'hidden'} gap-3 border-b border-line bg-white/75 px-4 backdrop-blur-md sm:px-5 md:px-6 lg:px-8`}>
        {!open && <div className="-ml-1.5"><SidebarToggle open={false} onClick={toggle} /></div>}
        {sidebar && <div className="ml-auto"><NotificationBell user={user} drop="down" /></div>}
      </div>
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 sm:px-5 md:px-6 md:py-6 lg:px-8">
        <Routes>
          <Route path="/" element={<HomeOrDashboard />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/map" element={<MapView />} />
          <Route path="/reports" element={<AdminRoute><ReportList /></AdminRoute>} />
          <Route path="/reports/:id" element={<ProtectedRoute><ReportDetail /></ProtectedRoute>} />
          <Route path="/submit" element={<ReporterRoute><SubmitReport /></ReporterRoute>} />
          <Route path="/my-reports" element={<ReporterRoute><MyReports /></ReporterRoute>} />
          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/jobs" element={<CleanerRoute><Jobs /></CleanerRoute>} />
          <Route path="/admin/cleaners" element={<AdminRoute><Cleaners /></AdminRoute>} />
          <Route path="/admin/board" element={<AdminRoute><WorkBoard /></AdminRoute>} />
          <Route path="/admin/escalations" element={<AdminRoute><Escalations /></AdminRoute>} />
          <Route path="/admin/manage" element={<SuperadminRoute><Manage /></SuperadminRoute>} />
          <Route path="*" element={<p className="p-8 text-center text-slate-500">Page not found.</p>} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
