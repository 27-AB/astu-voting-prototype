import { useNavigate } from "react-router-dom";
import { logout } from "../api";
import Layout from "../components/Layout";

export default function Done() {
  const navigate = useNavigate();
  return (
    <Layout>
      <div className="card ok">
        <h1>Vote recorded</h1>
        <p>Thank you. Your ballot was saved anonymously and your token can no longer be used.</p>
        <button className="btn" onClick={() => { logout(); navigate("/"); }}>Sign out</button>
      </div>
    </Layout>
  );
}
