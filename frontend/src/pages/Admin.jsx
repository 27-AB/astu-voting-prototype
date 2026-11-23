// Admin.jsx: electoral board dashboard (login + 5 tabs).
import { useCallback, useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from "recharts";
import {
  adminLogin, adminLogout, isAdminLoggedIn, getAdminResults, getJudgingResults, getCandidates,
  addCandidate, updateCandidate, deleteCandidate, getAnnouncements, postAnnouncement,
  deleteAnnouncement, rollover,
} from "../api";
import { useStatus, POSITIONS } from "../useStatus";
import Layout from "../components/Layout";

const TABS = ["Results", "Judging", "Candidates", "Announcements", "New year"];

function AdminLogin({ onDone }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    setError("");
    try { await adminLogin(u.trim(), p); onDone(); } catch (err) { setError(err.message); }
  }
  return (
    <div className="card">
      <h1>Electoral board sign in</h1>
      <form onSubmit={submit}>
        <label htmlFor="au">Username</label>
        <input id="au" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" />
        <label htmlFor="ap">Password</label>
        <input id="ap" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn">Sign in</button>
      </form>
    </div>
  );
}

function ResultsTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { getAdminResults().then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading...</p>;
  const t = data.turnout;
  return (
    <>
      <div className="stats">
        <div className="stat"><span className="muted small">Votes cast</span><strong>{t.votes_cast}</strong></div>
        <div className="stat"><span className="muted small">Registered voters</span><strong>{t.eligible_voters}</strong></div>
        <div className="stat"><span className="muted small">Turnout</span><strong>{t.percent}%</strong></div>
      </div>
      {POSITIONS.map((pos) => {
        const rows = data.results.filter((r) => r.position === pos);
        return (
          <div key={pos} style={{ marginTop: 18 }}>
            <h2>{pos}</h2>
            <div style={{ width: "100%", height: 200 }}>
              <ResponsiveContainer>
                <BarChart data={rows}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip />
                  <Bar dataKey="parliament_votes" name="Votes" fill="#1f3f7a" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Rank</th><th>Candidate</th><th className="num">Votes</th><th className="num">Judges</th><th className="num">Parliament</th><th className="num">Final</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.candidate_id}><td>{r.rank}</td><td>{r.name}</td><td className="num">{r.parliament_votes}</td><td className="num">{r.judge_points}</td><td className="num">{r.parliament_share}</td><td className="num"><strong>{r.final_score}</strong></td></tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        );
      })}
    </>
  );
}

function JudgingTab() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { getJudgingResults().then(setData).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading...</p>;
  return (
    <>
      <p>Judging complete: <strong>{data.judging_complete ? "Yes" : "No"}</strong></p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Candidate</th><th>Position</th>{data.judges.map((j) => <th key={j} className="num">{j}</th>)}<th className="num">Average</th></tr></thead>
          <tbody>{data.candidates.map((c) => (
            <tr key={c.candidate_id}>
              <td>{c.name}</td><td>{c.position}</td>
              {c.scores.map((s) => <td key={s.judge_ugr_id} className="num">{s.score ?? "-"}</td>)}
              <td className="num"><strong>{c.average ?? "-"}</strong></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

const EMPTY = { name: "", position: "President", bio: "", manifesto: "", student_ugr_id: "" };

function CandidatesTab({ phase }) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState("");
  const locked = phase !== "scheduled";

  const load = useCallback(() => {
    if (locked) return;
    getCandidates("admin_token").then(setRows).catch((e) => setError(e.message));
  }, [locked]);
  useEffect(load, [load]);

  if (locked) return <p>Candidates are locked after the election starts.</p>;

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      if (editId) await updateCandidate(editId, form); else await addCandidate(form);
      setForm(EMPTY); setEditId(null); load();
    } catch (err) { setError(err.message); }
  }
  async function remove(id) {
    if (!window.confirm("Remove this candidate?")) return;
    setError("");
    try { await deleteCandidate(id); load(); } catch (err) { setError(err.message); }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <form onSubmit={submit}>
        <h2>{editId ? "Edit candidate" : "Add candidate"}</h2>
        <div className="grid2">
          <div><label htmlFor="cn">Name</label><input id="cn" value={form.name} onChange={set("name")} /></div>
          <div><label htmlFor="cp">Position</label>
            <select id="cp" value={form.position} onChange={set("position")}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div><label htmlFor="cu">Linked student UGR ID</label><input id="cu" placeholder="UGR/0201/15" value={form.student_ugr_id} onChange={set("student_ugr_id")} /></div>
          <div><label htmlFor="cb">Short bio</label><input id="cb" value={form.bio} onChange={set("bio")} /></div>
        </div>
        <label htmlFor="cm">Manifesto</label>
        <textarea id="cm" value={form.manifesto} onChange={set("manifesto")} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn inline">{editId ? "Save changes" : "Add candidate"}</button>
          {editId && <button type="button" className="link" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</button>}
        </div>
      </form>
      <div className="table-wrap" style={{ marginTop: 18 }}>
        <table>
          <thead><tr><th>Name</th><th>Position</th><th>Actions</th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td><td>{c.position}</td>
              <td className="row">
                <button className="link" onClick={() => { setEditId(c.id); setForm({ name: c.name, position: c.position, bio: c.bio, manifesto: c.manifesto, student_ugr_id: "" }); }}>Edit</button>
                <button className="link" onClick={() => remove(c.id)}>Remove</button>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="muted small">When editing, enter the linked student UGR ID again.</p>
    </>
  );
}

function AnnouncementsTab() {
  const [rows, setRows] = useState([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => { getAnnouncements().then(setRows).catch(() => {}); }, []);
  useEffect(load, [load]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    try { await postAnnouncement(title, body); setTitle(""); setBody(""); load(); } catch (err) { setError(err.message); }
  }
  return (
    <>
      <form onSubmit={submit}>
        <label htmlFor="at">Title</label><input id="at" value={title} onChange={(e) => setTitle(e.target.value)} />
        <label htmlFor="ab">Message</label><textarea id="ab" value={body} onChange={(e) => setBody(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn inline" style={{ marginTop: 12 }}>Post announcement</button>
      </form>
      {rows.map((a) => (
        <div className="ann" key={a.id}>
          <h3>{a.title}</h3><p style={{ margin: "0 0 4px" }}>{a.body}</p>
          <time>{a.date}</time>{" "}
          <button className="link" onClick={() => deleteAnnouncement(a.id).then(load)}>Delete</button>
        </div>
      ))}
    </>
  );
}

function RolloverTab() {
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [typed, setTyped] = useState("");
  async function go() {
    setError("");
    try { const r = await rollover(); setMsg(r.message); setTyped(""); } catch (err) { setError(err.message); }
  }
  return (
    <>
      <div className="warning">
        <strong>Start a new academic year.</strong> This permanently deletes registrations, tokens, judge scores and all votes.
      </div>
      <label htmlFor="rt">Type RESET to confirm</label>
      <input id="rt" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <button className="btn danger" disabled={typed !== "RESET"} onClick={go}>Reset the election</button>
      {msg && <p className="success" role="status">{msg}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

export default function Admin() {
  const [authed, setAuthed] = useState(isAdminLoggedIn());
  const [tab, setTab] = useState("Results");
  const { status } = useStatus();

  if (!authed) return <Layout><AdminLogin onDone={() => setAuthed(true)} /></Layout>;

  return (
    <Layout wide>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Electoral board</h1>
        <button className="link" onClick={() => { adminLogout(); setAuthed(false); }}>Sign out of admin</button>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="card flat">
        {tab === "Results" && <ResultsTab />}
        {tab === "Judging" && <JudgingTab />}
        {tab === "Candidates" && <CandidatesTab phase={status?.phase} />}
        {tab === "Announcements" && <AnnouncementsTab />}
        {tab === "New year" && <RolloverTab />}
      </div>
    </Layout>
  );
}
