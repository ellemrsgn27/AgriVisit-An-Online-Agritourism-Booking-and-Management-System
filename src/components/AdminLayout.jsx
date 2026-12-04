import { NavLink, useNavigate } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext.jsx';
import { getAccountInitials, useAuth } from '../context/AuthContext.jsx';
import Icon from './Icon.jsx';
import BrandLogo from './BrandLogo.jsx';
import { LayoutDashboard, ClipboardCheck, Users, Tags, ShieldCheck, BarChart3, Settings, Sun, Moon } from 'lucide-react';
import './AdminLayout.css';

const menu = [
  { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/approvals', label: 'Farm approvals', icon: ClipboardCheck },
  { to: '/admin/users', label: 'Users & roles', icon: Users },
  { to: '/admin/categories', label: 'Categories', icon: Tags },
  { to: '/admin/moderation', label: 'Reviews & moderation', icon: ShieldCheck },
  { to: '/admin/reports', label: 'System reports', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export default function AdminLayout({ title, crumb, children }) {
  const { theme, toggleTheme } = useTheme();
  const { user, account, signOut } = useAuth();
  const navigate = useNavigate();

  const adminName = account
    ? `${account.first_name} ${account.last_name}`.trim()
    : 'Administrator';
  const adminInitials = getAccountInitials(account, user);

  async function handleSignOut() {
    await signOut();
    navigate('/admin/sign-in', { replace: true });
  }

  return (
    <div className="admin">
      <aside className="admin-sidebar">
        <NavLink className="admin-brand" to="/" aria-label="AgriVisit home">
          <BrandLogo size="md" tone="light" showTagline />
        </NavLink>

        <div className="admin-identity">
          <p className="admin-identity__eyebrow">Admin console</p>
          <p className="admin-identity__name">AgriVisit platform</p>
          <p className="admin-identity__context">Platform operations</p>
        </div>

        <nav className="admin-nav" aria-label="Administrator console">
          {menu.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `admin-nav__link${isActive ? ' is-active' : ''}`
              }
            >
              <item.icon className="admin-nav__icon" size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-help">
          <p>Platform status: all systems healthy</p>
          <NavLink to="/admin/reports">View activity log ↗</NavLink>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__account">
            <NavLink className="admin-topbar__site" to="/">View website ↗</NavLink>
            <button
              className="theme-toggle"
              type="button"
              aria-label="Toggle dark mode"
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? (
                <Sun size={18} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Moon size={18} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
            <span className="admin-topbar__bell" aria-hidden="true">
              <Icon name="bell" />
            </span>
            <span className="admin-avatar">{adminInitials}</span>
            <span className="admin-topbar__name">{adminName}</span>
            <button className="admin-topbar__exit" type="button" onClick={handleSignOut}>
              Log out
            </button>
          </div>
        </header>

        <main className="admin-content">
          <h1 className="admin-page-title">{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
