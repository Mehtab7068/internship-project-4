import { Link } from 'react-router-dom';

export function LegalPage({ kind }) {
  return (
    <div className="container section">
      <h1 className="section-title">{kind === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}</h1>
      {kind === 'privacy' ? (
        <>
          <p>
            HOMORA respects your privacy and uses account, enquiry and listing information only to operate the
            marketplace. Passwords are stored as bcrypt hashes. Sessions use secure cookies where HTTPS is enabled.
          </p>
          <p>
            We do not sell personal information. Contact details are disclosed only according to the enquiry and
            owner-privacy rules described in your account area.
          </p>
        </>
      ) : (
        <>
          <p>
            By using HOMORA, you agree to provide accurate listing and account information and to use the service
            lawfully.
          </p>
          <p>
            Listings are subject to review. HOMORA may reject, suspend or remove listings that are inaccurate or violate
            these terms.
          </p>
        </>
      )}
    </div>
  );
}

export function Forbidden() {
  return (
    <div className="container section">
      <h1 className="section-title">403 — Forbidden</h1>
      <p>You do not have permission to access this page.</p>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="container section">
      <h1 className="section-title">404 — Page not found</h1>
      <Link className="btn btn-primary" to="/">
        Return home
      </Link>
    </div>
  );
}
