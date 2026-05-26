import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

function getBasicAuthHeader(username, password) {
  return 'Basic ' + btoa(`${username}:${password}`);
}

function LoginForm({ onLogin, error }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  function submit(e) {
    e.preventDefault();
    onLogin(username, password);
  }
  return (
    <div style={styles.loginPage}>
      <form onSubmit={submit} style={styles.loginCard}>
        <h1 style={{ marginTop: 0 }}>Admin Login</h1>
        <p style={{ color: '#64748b', marginBottom: 16 }}>Masuk untuk membuka dashboard Nawala.</p>
        <input style={styles.input} placeholder="Username admin" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input style={styles.input} placeholder="Password admin" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit" style={styles.button}>Login</button>
        {error ? <p style={styles.error}>{error}</p> : null}
      </form>
    </div>
  );
}

function getStatusMeta(status) {
  switch (status) {
    case 'ACCESSIBLE': return { label: 'Accessible', color: '#16a34a', bg: '#dcfce7' };
    case 'BLOCKED_NAWALA': return { label: 'Blocked Nawala', color: '#dc2626', bg: '#fee2e2' };
    case 'POSSIBLY_BLOCKED': return { label: 'Possibly Blocked', color: '#d97706', bg: '#fef3c7' };
    case 'DOMAIN_NOT_FOUND': return { label: 'Not Found', color: '#374151', bg: '#e5e7eb' };
    case 'HTTP_INACCESSIBLE': return { label: 'HTTP Inaccessible', color: '#ca8a04', bg: '#fef9c3' };
    default: return { label: status || 'Unknown', color: '#475569', bg: '#e2e8f0' };
  }
}

function formatDate(v) {
  try { return new Date(v).toLocaleString(); } catch { return v || '-'; }
}

export default function App() {
  const [history, setHistory] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastLive, setLastLive] = useState(null);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [authHeader, setAuthHeader] = useState('');
  const [authError, setAuthError] = useState('');

  const stats = useMemo(() => ({
    total: history.length,
    accessible: history.filter(x => x.status === 'ACCESSIBLE').length,
    blocked: history.filter(x => x.status === 'BLOCKED_NAWALA' || x.status === 'POSSIBLY_BLOCKED').length,
    notFound: history.filter(x => x.status === 'DOMAIN_NOT_FOUND').length,
  }), [history]);

  function handleLogin(username, password) {
    const header = getBasicAuthHeader(username, password);
    axios.get(`${API_BASE_URL}/api/history`, { headers: { Authorization: header } })
      .then((r) => {
        setAuthHeader(header);
        setHistory(Array.isArray(r.data) ? r.data : []);
        setAuthError('');
      })
      .catch(() => setAuthError('Username atau password admin salah'));
  }

  useEffect(() => {
    if (!authHeader) return;
    const socket = io(API_BASE_URL, { auth: { basicAuth: authHeader }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    const onResult = (result) => {
      setLastLive(result);
      setHistory((prev) => [{ hostname: result.hostname, status: result.status, nawala: result.nawala, google: result.google, http: result.http, created_at: new Date().toISOString() }, ...prev].slice(0, 100));
    };
    socket.on('nawala:result', onResult);
    return () => { socket.off('nawala:result', onResult); socket.disconnect(); };
  }, [authHeader]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!input.trim() || !authHeader) return;
    setLoading(true); setError('');
    try {
      await axios.post(`${API_BASE_URL}/api/check`, { input: input.trim() }, { headers: { Authorization: authHeader } });
      setInput('');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Gagal cek domain');
    } finally { setLoading(false); }
  }

  if (!authHeader) return <LoginForm onLogin={handleLogin} error={authError} />;

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <div>
            <h1 style={styles.title}>🇮🇩 Nawala Checker Admin Dashboard</h1>
            <p style={styles.subtitle}>Hosting-ready version untuk Vercel + Render/Railway.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ ...styles.badge2, background: connected ? '#dcfce7' : '#fee2e2', color: connected ? '#16a34a' : '#dc2626' }}>
              {connected ? '🟢 Socket Connected' : '🔴 Socket Disconnected'}
            </span>
            <button onClick={() => window.location.reload()} style={{ ...styles.button, padding: '10px 14px' }}>Logout</button>
          </div>
        </header>

        <div style={styles.statsGrid}>
          {[['Total', stats.total, '#6366f1'], ['Accessible', stats.accessible, '#16a34a'], ['Blocked', stats.blocked, '#dc2626'], ['Not Found', stats.notFound, '#64748b']].map(([t, v, c]) => (
            <div key={t} style={styles.statCard}><div style={styles.statTitle}>{t}</div><div style={{ ...styles.statValue, color: c }}>{v}</div></div>
          ))}
        </div>

        <div style={styles.card}>
          <h2 style={styles.sectionTitle}>🔍 Cek Domain</h2>
          <form onSubmit={handleSubmit} style={styles.form}>
            <input type="text" placeholder="Masukkan domain: reddit.com / https://example.com" value={input} onChange={(e) => setInput(e.target.value)} style={styles.input} />
            <button type="submit" style={{ ...styles.button, opacity: loading ? 0.7 : 1 }} disabled={loading}>{loading ? '⏳ Checking...' : '🚀 Check Now'}</button>
          </form>
          {error ? <p style={styles.error}>⚠️ {error}</p> : null}
        </div>

        {lastLive && <div style={styles.card}><h2 style={styles.sectionTitle}>⚡ Live Result</h2><div style={styles.liveBox}><div><div style={styles.liveDomain}>{lastLive.hostname}</div><div style={styles.liveTime}>Update: {formatDate(new Date().toISOString())}</div></div><StatusBadge status={lastLive.status} /></div><div style={styles.detailGrid}><DetailItem label="Nawala DNS" value={lastLive.nawala?.success ? lastLive.nawala.addresses.join(', ') : `Gagal: ${lastLive.nawala?.error || '-'}`} /><DetailItem label="Google DNS" value={lastLive.google?.success ? lastLive.google.addresses.join(', ') : `Gagal: ${lastLive.google?.error || '-'}`} /><DetailItem label="HTTP" value={lastLive.http?.accessible ? `${(lastLive.http.protocol || 'http').toUpperCase()} ${lastLive.http.statusCode}` : 'Tidak bisa diakses'} /></div></div>}

        <div style={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}><h2 style={{ ...styles.sectionTitle, margin: 0 }}>📋 History</h2><span style={{ color: '#64748b', fontSize: '14px' }}>{history.length} data</span></div>
          <div style={{ overflowX: 'auto' }}><table style={styles.table}><thead><tr>{['Domain', 'Status', 'Waktu'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead><tbody>{history.length > 0 ? history.map((item, i) => <tr key={i} style={styles.tr}><td style={{ ...styles.td, fontFamily: 'Consolas,monospace' }}>{item.hostname}</td><td style={styles.td}><StatusBadge status={item.status} /></td><td style={styles.td}>{formatDate(item.created_at)}</td></tr>) : <tr><td colSpan="3" style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>Belum ada history.</td></tr>}</tbody></table></div>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const m = getStatusMeta(status);
  return <span style={{ display: 'inline-flex', alignItems: 'center', padding: '6px 12px', borderRadius: '999px', fontSize: '13px', fontWeight: 700, color: m.color, background: m.bg }}>{m.label}</span>;
}

function DetailItem({ label, value }) {
  return <div style={{ background: '#f8fafc', borderRadius: '14px', padding: '14px' }}><div style={{ fontSize: '13px', color: '#64748b', marginBottom: '6px' }}>{label}</div><div style={{ fontSize: '14px', fontWeight: 600, wordBreak: 'break-word' }}>{value}</div></div>;
}

const styles = {
  loginPage: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(180deg,#f8fafc,#eef2ff)', fontFamily: 'Inter,Arial,sans-serif', padding: 24 },
  loginCard: { width: '100%', maxWidth: 420, background: '#fff', borderRadius: 20, padding: 24, boxShadow: '0 4px 20px rgba(15,23,42,.08)', display: 'flex', flexDirection: 'column', gap: 12 },
  page: { minHeight: '100vh', background: 'linear-gradient(180deg,#f8fafc,#eef2ff)', fontFamily: 'Inter,Arial,sans-serif', padding: '24px', color: '#0f172a' },
  container: { maxWidth: '1200px', margin: '0 auto' },
  header: { display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '24px' },
  title: { margin: 0, fontSize: '28px', fontWeight: 800 },
  subtitle: { marginTop: '8px', marginBottom: 0, color: '#475569', lineHeight: 1.6 },
  badge2: { padding: '10px 14px', borderRadius: '12px', fontSize: '13px', fontWeight: 700 },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '16px', marginBottom: '24px' },
  statCard: { background: '#fff', borderRadius: '18px', padding: '20px', boxShadow: '0 4px 20px rgba(15,23,42,.08)' },
  statTitle: { color: '#64748b', fontSize: '14px', marginBottom: '8px' },
  statValue: { fontSize: '28px', fontWeight: 800 },
  card: { background: '#fff', borderRadius: '20px', padding: '20px', boxShadow: '0 4px 20px rgba(15,23,42,.08)', marginBottom: '24px' },
  sectionTitle: { marginTop: 0, marginBottom: '16px', fontSize: '20px' },
  form: { display: 'flex', gap: '12px', flexWrap: 'wrap' },
  input: { flex: 1, minWidth: '260px', padding: '14px 16px', borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '15px', outline: 'none' },
  button: { padding: '14px 20px', borderRadius: '12px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '15px' },
  error: { marginTop: '12px', color: '#dc2626', fontSize: '14px' },
  liveBox: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', padding: '16px', borderRadius: '16px', background: '#f8fafc', marginBottom: '16px' },
  liveDomain: { fontSize: '20px', fontWeight: 800 },
  liveTime: { marginTop: '4px', color: '#64748b', fontSize: '14px' },
  detailGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: '12px' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: '14px 12px', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '14px' },
  tr: { borderBottom: '1px solid #f1f5f9' },
  td: { padding: '14px 12px', fontSize: '14px', verticalAlign: 'top' }
};
