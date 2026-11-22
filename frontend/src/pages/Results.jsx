// Results.jsx: public final results (only exists after the election ends).
import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Legend } from "recharts";
import { getFinalResults } from "../api";
import { POSITIONS } from "../useStatus";
import Layout from "../components/Layout";

export default function Results() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    getFinalResults().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <Layout><div className="card"><h1>Results not available</h1><p>{error}</p></div></Layout>;
  if (!data) return <Layout><div className="card"><p className="muted">Loading...</p></div></Layout>;

  return (
    <Layout wide>
      <div className="card">
        <h1>Final results</h1>
        <p className="muted small">Final score = judge points (max 30) + parliament points (max 70).</p>
        <div className="grid2">
          {data.winners.map((w) => (
            <div className="card flat winner" key={w.candidate_id}>
              <span className="pill">{w.position}</span>
              <h2 style={{ marginTop: 8 }}>{w.name}</h2>
              <p className="muted" style={{ margin: 0 }}>Final score {w.final_score} out of 100</p>
            </div>
          ))}
        </div>
      </div>

      {POSITIONS.map((pos) => {
        const rows = data.results.filter((r) => r.position === pos);
        return (
          <div className="card flat" key={pos}>
            <h2>{pos}</h2>
            <div style={{ width: "100%", height: 220 }}>
              <ResponsiveContainer>
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="judge_points" name="Judges" stackId="a" fill="#c9972b" />
                  <Bar dataKey="parliament_share" name="Parliament" stackId="a" fill="#1f3f7a" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Rank</th><th>Candidate</th><th className="num">Votes</th><th className="num">Judges</th><th className="num">Parliament</th><th className="num">Final</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.candidate_id}>
                      <td>{r.rank}</td><td>{r.name}</td><td className="num">{r.parliament_votes}</td>
                      <td className="num">{r.judge_points}</td><td className="num">{r.parliament_share}</td><td className="num"><strong>{r.final_score}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </Layout>
  );
}
