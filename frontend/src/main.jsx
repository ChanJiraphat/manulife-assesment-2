import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { DollarSign, Edit3, LogOut, Plus, RefreshCw, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import "./styles.css";

const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
const blankInvestment = {
  name: "",
  symbol: "",
  assetType: "Stock",
  quantity: "",
  purchasePrice: "",
  currentPrice: "",
  purchasedAt: new Date().toISOString().slice(0, 10)
};

function currency(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
}

function percent(value) {
  return `${Number(value || 0).toFixed(2)}%`;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("portfolio-token"));
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("portfolio-user") || "null"));
  const [portfolio, setPortfolio] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [selling, setSelling] = useState(null);

  async function api(path, options = {}) {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.message || "Request failed");
    }
    return payload;
  }

  async function loadDashboard() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const [portfolioData, transactionData] = await Promise.all([api("/portfolio"), api("/transactions")]);
      setPortfolio(portfolioData);
      setTransactions(transactionData.transactions);
    } catch (loadError) {
      setError(loadError.message);
      if (loadError.message.toLowerCase().includes("token")) {
        logout();
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, [token]);

  function logout() {
    localStorage.removeItem("portfolio-token");
    localStorage.removeItem("portfolio-user");
    setToken(null);
    setUser(null);
    setPortfolio(null);
    setTransactions([]);
  }

  async function handleLogin(credentials) {
    return authenticate("/auth/login", credentials);
  }

  async function handleRegister(details) {
    return authenticate("/auth/register", details);
  }

  async function authenticate(path, body) {
    setError("");
    const payload = await fetch(`${apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Authentication failed");
      return data;
    });

    localStorage.setItem("portfolio-token", payload.token);
    localStorage.setItem("portfolio-user", JSON.stringify(payload.user));
    setToken(payload.token);
    setUser(payload.user);
  }

  async function saveInvestment(investment) {
    const payload = {
      ...investment,
      quantity: Number(investment.quantity),
      purchasePrice: Number(investment.purchasePrice),
      currentPrice: Number(investment.currentPrice)
    };
    const path = investment.id ? `/investments/${investment.id}` : "/investments";
    const method = investment.id ? "PUT" : "POST";
    await api(path, { method, body: JSON.stringify(payload) });
    setEditing(null);
    await loadDashboard();
  }

  async function sellInvestment(order) {
    await api(`/investments/${order.investmentId}/sell`, {
      method: "POST",
      body: JSON.stringify({
        quantity: Number(order.quantity),
        price: Number(order.price),
        transactedAt: order.transactedAt
      })
    });
    setSelling(null);
    await loadDashboard();
  }

  if (!token) {
    return <AuthScreen onLogin={handleLogin} onRegister={handleRegister} error={error} setError={setError} />;
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Portfolio Management</p>
          <h1>{user?.name || "Investor"} Dashboard</h1>
        </div>
        <div className="topbar-actions">
          <button className="icon-button" onClick={loadDashboard} title="Refresh dashboard" aria-label="Refresh dashboard">
            <RefreshCw size={18} />
          </button>
          <button className="secondary-button" onClick={logout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </header>

      {error && <div className="alert">{error}</div>}

      <Summary totals={portfolio?.totals} loading={loading} />

      <section className="workspace-grid">
        <InvestmentPanel
          investments={portfolio?.investments || []}
          onAdd={() => setEditing(blankInvestment)}
          onEdit={(investment) => setEditing(investment)}
          onSell={(investment) => setSelling(investment)}
        />
        <TransactionPanel transactions={transactions} />
      </section>

      {editing && (
        <InvestmentModal
          investment={editing}
          onClose={() => setEditing(null)}
          onSave={saveInvestment}
        />
      )}

      {selling && (
        <SellModal
          investment={selling}
          onClose={() => setSelling(null)}
          onSell={sellInvestment}
        />
      )}
    </main>
  );
}

function AuthScreen({ onLogin, onRegister, error, setError }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("alex.investor@example.com");
  const [password, setPassword] = useState("Password123!");
  const [submitting, setSubmitting] = useState(false);
  const isRegistering = mode === "register";

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
    if (nextMode === "login") {
      setEmail("alex.investor@example.com");
      setPassword("Password123!");
    } else {
      setName("");
      setEmail("");
      setPassword("");
    }
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      if (isRegistering) {
        await onRegister({ name, email, password });
      } else {
        await onLogin({ email, password });
      }
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="brand-mark">
          <WalletCards size={28} />
        </div>
        <p className="eyebrow">Assessment App</p>
        <h1>Portfolio Management Dashboard</h1>
        <div className="auth-toggle" aria-label="Authentication mode">
          <button type="button" className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Login</button>
          <button type="button" className={mode === "register" ? "active" : ""} onClick={() => switchMode("register")}>Register</button>
        </div>
        <form onSubmit={submit} className="form-stack">
          {isRegistering && (
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
          )}
          <label>
            Email
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
          </label>
          <label>
            Password
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required />
          </label>
          {error && <div className="alert">{error}</div>}
          <button className="primary-button" disabled={submitting}>
            {submitting ? "Please wait..." : isRegistering ? "Create Account" : "Login"}
          </button>
        </form>
      </section>
    </main>
  );
}

function Summary({ totals, loading }) {
  const items = [
    ["Current Value", currency(totals?.currentValue)],
    ["Purchase Value", currency(totals?.purchaseValue)],
    ["Gain / Loss", currency(totals?.gainLoss)],
    ["Return", percent(totals?.returnPercent)]
  ];

  return (
    <section className="summary-grid" aria-busy={loading}>
      {items.map(([label, value]) => (
        <article className="metric-card" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </article>
      ))}
    </section>
  );
}

function InvestmentPanel({ investments, onAdd, onEdit, onSell }) {
  return (
    <section className="panel wide-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Holdings</p>
          <h2>Portfolio Overview</h2>
        </div>
        <button className="primary-button compact" onClick={onAdd}>
          <Plus size={18} />
          Add
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Type</th>
              <th>Qty</th>
              <th>Purchase</th>
              <th>Current</th>
              <th>Performance</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {investments.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.symbol}</strong>
                  <span>{item.name}</span>
                </td>
                <td>{item.assetType}</td>
                <td>{item.quantity}</td>
                <td>{currency(item.purchaseValue)}</td>
                <td>{currency(item.currentValue)}</td>
                <td className={item.gainLoss >= 0 ? "positive" : "negative"}>
                  {item.gainLoss >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                  {currency(item.gainLoss)} ({percent(item.returnPercent)})
                </td>
                <td>
                  <div className="row-actions">
                    <button className="icon-button" onClick={() => onSell(item)} disabled={item.quantity <= 0} title={`Sell ${item.symbol}`} aria-label={`Sell ${item.symbol}`}>
                      <DollarSign size={16} />
                    </button>
                    <button className="icon-button" onClick={() => onEdit(item)} title={`Edit ${item.symbol}`} aria-label={`Edit ${item.symbol}`}>
                      <Edit3 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TransactionPanel({ transactions }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Activity</p>
          <h2>Transaction History</h2>
        </div>
      </div>
      <div className="transaction-list">
        {transactions.map((transaction) => (
          <article key={transaction.id} className="transaction-row">
            <div className={`trade-pill ${transaction.type.toLowerCase()}`}>{transaction.type}</div>
            <div>
              <strong>{transaction.symbol}</strong>
              <span>{transaction.assetName}</span>
            </div>
            <div className="transaction-value">
              <strong>{currency(transaction.total)}</strong>
              <span>{transaction.quantity} @ {currency(transaction.price)}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function SellModal({ investment, onClose, onSell }) {
  const [form, setForm] = useState(() => ({
    investmentId: investment.id,
    quantity: "",
    price: investment.currentPrice,
    transactedAt: new Date().toISOString().slice(0, 10)
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSell(form);
    } catch (sellError) {
      setError(sellError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <form className="modal small-modal" onSubmit={submit}>
        <div className="panel-header">
          <div>
            <p className="eyebrow">Sell Order</p>
            <h2>{investment.symbol}</h2>
          </div>
          <button type="button" className="secondary-button compact" onClick={onClose}>Close</button>
        </div>
        <div className="holding-note">
          <strong>{investment.name}</strong>
          <span>Available: {investment.quantity} units</span>
        </div>
        <div className="form-grid">
          <label>
            Quantity
            <input value={form.quantity} onChange={(event) => update("quantity", event.target.value)} type="number" min="0.01" max={investment.quantity} step="0.01" required />
          </label>
          <label>
            Sell Price
            <input value={form.price} onChange={(event) => update("price", event.target.value)} type="number" min="0" step="0.01" required />
          </label>
          <label>
            Transaction Date
            <input value={form.transactedAt} onChange={(event) => update("transactedAt", event.target.value)} type="date" required />
          </label>
        </div>
        {error && <div className="alert">{error}</div>}
        <button className="primary-button" disabled={saving}>{saving ? "Recording..." : "Record Sell"}</button>
      </form>
    </div>
  );
}

function InvestmentModal({ investment, onClose, onSave }) {
  const [form, setForm] = useState(() => ({ ...investment }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const title = investment.id ? "Edit Investment" : "Add Investment";

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(form);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <form className="modal" onSubmit={submit}>
        <div className="panel-header">
          <div>
            <p className="eyebrow">Investment</p>
            <h2>{title}</h2>
          </div>
          <button type="button" className="secondary-button compact" onClick={onClose}>Close</button>
        </div>
        <div className="form-grid">
          <label>
            Name
            <input value={form.name} onChange={(event) => update("name", event.target.value)} required />
          </label>
          <label>
            Symbol
            <input value={form.symbol} onChange={(event) => update("symbol", event.target.value)} required />
          </label>
          <label>
            Asset Type
            <select value={form.assetType} onChange={(event) => update("assetType", event.target.value)}>
              <option>Stock</option>
              <option>Bond</option>
              <option>Mutual Fund</option>
            </select>
          </label>
          <label>
            Quantity
            <input value={form.quantity} onChange={(event) => update("quantity", event.target.value)} type="number" min="0" step="0.01" required />
          </label>
          <label>
            Purchase Price
            <input value={form.purchasePrice} onChange={(event) => update("purchasePrice", event.target.value)} type="number" min="0" step="0.01" required />
          </label>
          <label>
            Current Price
            <input value={form.currentPrice} onChange={(event) => update("currentPrice", event.target.value)} type="number" min="0" step="0.01" required />
          </label>
          <label>
            Purchase Date
            <input value={form.purchasedAt} onChange={(event) => update("purchasedAt", event.target.value)} type="date" required />
          </label>
        </div>
        {error && <div className="alert">{error}</div>}
        <button className="primary-button" disabled={saving}>{saving ? "Saving..." : "Save Investment"}</button>
      </form>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
