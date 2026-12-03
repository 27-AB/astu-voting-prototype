import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminLogin, finalizeElectionSection, logout } from "../api";
import Logo from "../components/Logo";

export default function RepresentativeAdmin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sectionId, setSectionId] = useState("SE-2A");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const navigate = useNavigate();

  async function signIn(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adminLogin(username, password);
      setAuthenticated(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function finalize(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      setResult(await finalizeElectionSection(sectionId.trim()));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    logout();
    navigate("/");
  }

  return (
    <main className="page">
      <section className="card selection-card">
        <Logo className="login-logo" />
        <p className="eyebrow">Administrator</p>
        <h1>Finalize class representatives</h1>
        {!authenticated ? (
          <form onSubmit={signIn}>
            <label htmlFor="admin-username">Admin username</label>
            <input
              id="admin-username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Signing in…" : "Admin sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={finalize}>
            <p className="notice">
              Finalizing permanently closes registration for the section. Only the
              selected male and female representatives’ identities are revealed.
            </p>
            <label htmlFor="section-id">Section ID</label>
            <input
              id="section-id"
              value={sectionId}
              onChange={(event) => setSectionId(event.target.value)}
              required
              maxLength={128}
            />
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Finalizing…" : "Finalize section selection"}
            </button>
            {result && (
              <div className="winner-results" role="status">
                <h2>Section selection finalized</h2>
                <p>{result.totalMaleRegistered} male and {result.totalFemaleRegistered} female registrants.</p>
                <Winner title="#1 Male representative" winner={result.maleWinner} />
                <Winner title="#1 Female representative" winner={result.femaleWinner} />
              </div>
            )}
          </form>
        )}
        <button className="link" onClick={signOut}>Sign out</button>
      </section>
    </main>
  );
}

function Winner({ title, winner }) {
  return (
    <section className="winner">
      <h3>{title}</h3>
      {winner ? (
        <>
          <p><strong>{winner.fullName}</strong></p>
          <p>{winner.studentId} · {winner.sectionId}</p>
          <p>Score: {Number(winner.totalScore).toFixed(2)}</p>
        </>
      ) : <p>No registered candidate.</p>}
    </section>
  );
}
