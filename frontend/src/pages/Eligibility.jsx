// Eligibility.jsx: shows if the student can vote, and handles registration.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getEligibility, registerForElection } from "../api";
import { useStatus, formatDate } from "../useStatus";
import Layout from "../components/Layout";

export default function Eligibility() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const { status } = useStatus();
  const navigate = useNavigate();

  const load = useCallback(() => {
    getEligibility().then(setResult).catch((err) => {
      if (err.status === 401) navigate("/");
      else setError(err.message);
    });
  }, [navigate]);
  useEffect(load, [load]);

  async function handleRegister() {
    setBusy(true);
    setError("");
    try {
      const r = await registerForElection();
      setMsg(r.message);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !result) return <Layout><div className="card no"><p className="error">{error}</p></div></Layout>;
  if (!result || !status) return <Layout><div className="card"><p className="muted">Checking your eligibility...</p></div></Layout>;

  if (!result.eligible) {
    return (
      <Layout>
        <div className="card no">
          <h1>You are not eligible to vote</h1>
          <p><strong>Reason:</strong> {result.reason}</p>
          <p className="muted">Contact the registrar or cafeteria office if you think this is a mistake.</p>
        </div>
      </Layout>
    );
  }

  const registered = result.registered_for_election;
  let body;
  if (status.phase === "scheduled") {
    if (registered) {
      body = <p>You are registered. Your token will be emailed to your student address around <strong>{formatDate(status.registration_deadline)}</strong>.</p>;
    } else if (status.registration_open) {
      body = (
        <>
          <p>Register before <strong>{formatDate(status.registration_deadline)}</strong> to receive a voting token by email.</p>
          <button className="btn" onClick={handleRegister} disabled={busy}>{busy ? "Registering..." : "Register as a voter"}</button>
        </>
      );
    } else {
      body = <p>Registration is closed. You can no longer receive a token for this election.</p>;
    }
  } else if (status.phase === "open") {
    body = registered ? (
      <>
        <p>Voting is open. Your token was sent to your student email.</p>
        <button className="btn" onClick={() => navigate("/token")}>Continue to token check</button>
      </>
    ) : (
      <p>You did not register before the deadline, so you cannot vote in this election.</p>
    );
  } else {
    body = <p>The election is closed. <Link to="/results">See the final results.</Link></p>;
  }

  return (
    <Layout>
      <div className="card ok">
        <h1>You are eligible to vote</h1>
        {body}
        {msg && <p className="success" role="status">{msg}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </Layout>
  );
}
