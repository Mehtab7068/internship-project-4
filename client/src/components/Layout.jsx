import { useState, useEffect, useRef } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Menu, X, LogOut, User as UserIcon } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.js';
import { useEffects } from '../hooks/useEffects.js';
import { LIQUID_GLASS_MAP_URI } from '../utils/effects.js';
import { CURRENT_YEAR } from '../utils/format.js';
import { Forbidden } from '../pages/StaticPages.jsx';

// Top navigation bar with Liquid Glass refraction and slide-out mobile drawer
export function Header() {
  const { user, logout } = useAuth();
  const { mode: glassMode } = useEffects();
  const location = useLocation();
  const currentLocationKey = location.pathname + location.search;
  const [openLocationKey, setOpenLocationKey] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const open = openLocationKey === currentLocationKey;
  const closeBtnRef = useRef(null);
  const headerRef = useRef(null);

  // Track scroll position to toggle solid/tinted glass state and shift specular sheen
  useEffect(() => {
    let scrollRaf = 0;
    const syncScroll = () => {
      scrollRaf = 0;
      const y = window.scrollY || 0;
      const nextScrolled = y > 24;
      setScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));
      if (glassMode === 'liquid' && headerRef.current) {
        const shift = (Math.sin(y * 0.012) * 14 + 50).toFixed(2);
        headerRef.current.style.setProperty('--glass-scroll', `${shift}%`);
      }
    };
    const onScroll = () => {
      if (!scrollRaf) scrollRaf = window.requestAnimationFrame(syncScroll);
    };
    syncScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
    };
  }, [glassMode]);

  // Move the Champagne highlight softly under the mouse cursor without triggering React re-renders
  useEffect(() => {
    if (glassMode !== 'liquid') return;
    const headerEl = headerRef.current;
    if (!headerEl) return;

    let pointerRaf = 0;
    let nextX = 50;
    let nextY = 50;

    const commitPointer = () => {
      pointerRaf = 0;
      headerEl.style.setProperty('--glass-x', `${nextX.toFixed(1)}%`);
      headerEl.style.setProperty('--glass-y', `${nextY.toFixed(1)}%`);
    };

    const onPointerMove = (e) => {
      const rect = headerEl.getBoundingClientRect();
      nextX = Math.min(100, Math.max(0, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
      nextY = Math.min(100, Math.max(0, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
      if (!pointerRaf) pointerRaf = window.requestAnimationFrame(commitPointer);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (pointerRaf) window.cancelAnimationFrame(pointerRaf);
    };
  }, [glassMode]);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenLocationKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      {glassMode === 'liquid' && (
        <svg className="liquid-glass-svg" aria-hidden="true" width="0" height="0" focusable="false">
          <defs>
            <filter id="homora-liquid-glass" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={LIQUID_GLASS_MAP_URI} preserveAspectRatio="none" result="lensMap" />
              <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="36" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
      )}
      <header
        ref={headerRef}
        data-glass={glassMode}
        data-scrolled={scrolled ? 'true' : 'false'}
        className={'header ' + (location.pathname === '/' ? 'header-home' : '')}
      >
        <div className="header-glass-bend" aria-hidden="true" />
        <div className="header-glass-refraction" aria-hidden="true" />
        <div className="container header-inner">
          <Link className="wordmark" to="/">
            HOMORA
          </Link>
          <nav className="nav" aria-label="Main navigation">
            <Link to="/properties?listingType=sale">Buy</Link>
            <Link to="/properties?listingType=rent">Rent</Link>
            <Link to="/properties?category=commercial">Commercial</Link>
            <Link to="/properties">Explore</Link>
          </nav>
          <div className="header-actions">
            <Link className="btn btn-outline" to="/owner/properties/new">
              List your property
            </Link>
            {user ? (
              <button className="btn btn-outline" onClick={() => setOpenLocationKey(currentLocationKey)}>
                <UserIcon size={16} />
                {user.name}
              </button>
            ) : (
              <Link className="btn btn-outline" to="/login">
                Log in / Sign up
              </Link>
            )}
            <button
              className="btn btn-outline"
              aria-label="Open menu"
              aria-expanded={open}
              onClick={() => setOpenLocationKey(currentLocationKey)}
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>
      {open && (
        <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setOpenLocationKey(null)}>
          <aside className="sheet" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Link className="wordmark" to="/">
                HOMORA
              </Link>
              <button ref={closeBtnRef} className="btn btn-outline" aria-label="Close menu" onClick={() => setOpenLocationKey(null)}>
                <X size={18} />
              </button>
            </div>
            {user && (
              <div style={{ marginTop: 18, paddingBottom: 14, borderBottom: '1px solid var(--line)' }}>
                <div style={{ fontWeight: 600 }}>{user.name}</div>
                <div className="card-meta">
                  {user.email} · {user.role}
                </div>
              </div>
            )}
            <nav style={{ display: 'grid', gap: 14, marginTop: 24 }} aria-label="Drawer navigation">
              <Link to="/properties?listingType=sale">Buy</Link>
              <Link to="/properties?listingType=rent">Rent</Link>
              <Link to="/properties?category=commercial">Commercial</Link>
              <Link to="/properties">Explore all</Link>
              <Link to="/owner/properties/new">List your property</Link>
              <Link to="/favorites">Favorites</Link>
              <Link to="/enquiries">My enquiries</Link>
              {(user?.role === 'owner' || user?.role === 'admin') && <Link to="/owner/dashboard">Owner dashboard</Link>}
              {user?.role === 'admin' && <Link to="/admin">Admin panel</Link>}
              {user ? (
                <button
                  className="btn btn-outline"
                  onClick={async () => {
                    await logout();
                    setOpenLocationKey(null);
                  }}
                >
                  <LogOut size={16} />
                  Log out
                </button>
              ) : (
                <Link className="btn btn-primary" to="/login">
                  Log in / Sign up
                </Link>
              )}
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="wordmark">HOMORA</div>
            <p>Thoughtfully selected homes and spaces for the way you want to live.</p>
          </div>
          <div>
            <strong>Explore</strong>
            <Link to="/properties?listingType=sale">Homes for sale</Link>
            <Link to="/properties?listingType=rent">Homes for rent</Link>
          </div>
          <div>
            <strong>Company</strong>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms</Link>
          </div>
          <div>
            <strong>Support</strong>
            <a href="mailto:hello@homora.dev">hello@homora.dev</a>
            <a href="tel:+918000000000">+91 80000 00000</a>
          </div>
        </div>
        <div className="footer-bottom">© {CURRENT_YEAR} HOMORA.</div>
      </div>
    </footer>
  );
}

export function Shell({ children }) {
  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer />
    </>
  );
}

// Protects private routes and re-checks /auth/me if the user's role may have been upgraded
export function Guard({ roles, children }) {
  const { user, ready, setUser } = useAuth();
  const [checkedUserId, setCheckedUserId] = useState(null);
  const needsRoleRecheck = Boolean(ready && user && roles && !roles.includes(user.role) && checkedUserId !== user.id);

  useEffect(() => {
    if (!needsRoleRecheck) return;
    let cancelled = false;

    api
      .get('/auth/me')
      .then((res) => {
        if (!cancelled) setUser(res.data.data);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setCheckedUserId(user.id);
      });

    return () => {
      cancelled = true;
    };
  }, [needsRoleRecheck, setUser, user?.id]);

  if (!ready || needsRoleRecheck) return <div className="container section">Loading…</div>;
  if (!user) return <Navigate replace to="/login" />;
  if (roles && !roles.includes(user.role)) return <Forbidden />;
  return children;
}
