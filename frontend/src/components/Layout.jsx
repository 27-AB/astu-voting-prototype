// Layout.jsx: header (brand, live countdown, user), page body, footer.
import { Link, useNavigate } from "react-router-dom";
import { useStatus, formatCountdown } from "../useStatus";
import { getStudent, logout } from "../api";

export default function Layout({ children, wide = false }) {
  const { status, error, serverNow } = useStatus();
  const student = getStudent();
  const navigate = useNavigate();

  let label = "";
  let target = null;
  if (status) {
    if (status.phase === "scheduled") {
      if (status.registration_open) {
        label = "Registration closes in";
        target = status.registration_deadline;
      } else {
        label = "Voting opens in";
        target = status.election_start_time;
      }
    } else if (status.phase === "open") {
      label = "Voting closes in";
      target = status.election_end_time;
    } else {
      label = "Election closed";
    }
  }

  function signOut() {
    logout();
    navigate("/");
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="logo">ASTU</span>
          <span className="brand-text">Student Parliament Election</span>
        </Link>
        <div className="topbar-right">
          {status && (
            <div className={`phase phase-${status.phase}`} aria-live="polite">
              <span>{label}</span>
              {target && <strong>{formatCountdown(Date.parse(target) - serverNow)}</strong>}
            </div>
          )}
          {student && (
            <button className="link light" onClick={signOut}>
              Sign out {student.name.split(" ")[0]}
            </button>
          )}
        </div>
      </header>

      {error && <div className="banner">Election service unavailable: {error}</div>}

      <main className={wide ? "page wide" : "page"}>{children}</main>

      <footer className="footer">
        <span>Adama Science and Technology University</span>
        <Link to="/results">Final results</Link>
        <Link to="/admin">Electoral board</Link>
      </footer>
    </div>
  );
}
