// Login.jsx: the student enters UGR ID and password.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { login } from "../api";
import Logo from "../components/Logo";

export default function Login() {
  // "state" = values the page remembers. When they change, the page redraws.
  const [ugrId, setUgrId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate(); // lets us jump to another page

  async function handleSubmit(e) {
    e.preventDefault(); // stop the browser from reloading the page
    setError("");

    if (!ugrId.trim() || !password) {
      setError("Enter your UGR ID and password.");
      return;
    }

    setLoading(true);
    try {
      await login(ugrId.trim(), password); // calls api.js
      navigate("/eligibility"); // success: go to the next page
    } catch (err) {
      setError(err.message); // e.g. "Invalid ID or password"
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page">
      <div className="card">
        <Logo className="login-logo" />
        <h1>Student election</h1>
        <p className="muted">Sign in with your UGR ID to check if you can vote.</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="ugr">UGR ID</label>
          <input
            id="ugr"
            placeholder="UGR/0001/15"
            value={ugrId}
            onChange={(e) => setUgrId(e.target.value)}
          />

          <label htmlFor="pw">Password</label>
          <input
            id="pw"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="error">{error}</p>}

          <button className="btn" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <details className="demo-credentials">
          <summary>Demo tester accounts</summary>
          <p>All listed student accounts use password <code>demo123</code>.</p>
          <ul>
            <li><code>UGR/0008/15</code> — male CGPA 3.00 (ineligible)</li>
            <li><code>UGR/0009/15</code> — male CGPA 3.01 (eligible)</li>
            <li><code>UGR/0010/15</code> — female CGPA 2.74 (ineligible)</li>
            <li><code>UGR/0011/15</code> — female CGPA 2.75 (eligible)</li>
            <li><code>UGR/0012/15</code> — cafeteria access inactive (ineligible)</li>
            <li><code>UGR/0006/15</code> — eligible male candidate applicant</li>
            <li><code>UGR/0007/15</code> — eligible female candidate applicant</li>
          </ul>
          <p>Judge — Student Affairs Bureau President: <code>sab_president</code> / <code>judge123</code>.</p>
          <p>Judge — Student Affairs Bureau Vice President: <code>sab_vice_president</code> / <code>judge123</code>.</p>
          <p>Administrator: <code>admin</code> / <code>admin123</code>.</p>
          <p className="muted">These are synthetic demo accounts, not real student records.</p>
        </details>
        <nav className="dashboard-shortcuts" aria-label="Election dashboards">
          <Link to="/judges">Judge dashboard</Link>
          <Link to="/admin">Administrator dashboard</Link>
        </nav>
      </div>
    </main>
  );
}
