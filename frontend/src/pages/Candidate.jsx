// Candidate.jsx: a candidate's own dashboard. Results appear only after publication.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getCandidateDashboard } from "../api";
import { POSITIONS } from "../useStatus";
import Layout from "../components/Layout";

export default function Candidate() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    getCandidateDashboard().then(setData).catch((e) => (e.status === 401 ? navigate("/") : setError(e.message)));
  }, [navigate]);

  if (error) return <Layout><div className="card no"><p className="error">{error}</p></div></Layout>;
  if (!data) return <Layout><div className="card"><p className="muted">Loading...</p></div></Layout>;

  const s = data.own_standing;
  return (
    <Layout wide>
      <div className="card">
        <h1>Candidate dashboard</h1>
        {!data.results_published ? (
          <p>Results are not published yet. Standings appear after the election closes and judging is complete.</p>
        ) : s ? (
          <div className="stats">
            <div className="stat"><span className="muted small">Position</span><strong>{s.position}</strong></div>
            <div className="stat"><span className="muted small">Rank</span><strong>#{s.rank}</strong></div>
            <div className="stat"><span className="muted small">Final score</span><strong>{s.final_score}</strong></div>
            <div className="stat"><span className="muted small">Judge points (of 30)</span><strong>{s.judge_points}</strong></div>
            <div className="stat"><span className="muted small">Parliament points (of 70)</span><strong>{s.parliament_share}</strong></div>
            <div className="stat"><span className="muted small">Parliament votes</span><strong>{s.parliament_votes}</strong></div>
          </div>
        ) : <p>Your standing is not available.</p>}
        <p className="small muted" style={{ marginTop: 14 }}>
          You may also be a parliament voter. <Link to="/eligibility">Check my voter eligibility</Link>
        </p>
      </div>

      {data.results_published && POSITIONS.map((pos) => (
        <div className="card flat" key={pos}>
          <h2>{pos}</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Candidate</th><th className="num">Judges</th><th className="num">Parliament</th><th className="num">Final</th></tr></thead>
              <tbody>
                {data.standings.filter((r) => r.position === pos).map((r) => (
                  <tr key={r.candidate_id}>
                    <td>{r.rank}</td><td>{r.name}</td>
                    <td className="num">{r.judge_points}</td><td className="num">{r.parliament_share}</td><td className="num"><strong>{r.final_score}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </Layout>
  );
}
