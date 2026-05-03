import fs from "fs";
import path from "path";
import sqlite3 from "sqlite3";
import bcrypt from "bcryptjs";

const sqlite = sqlite3.verbose();
const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "portfolio.db");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new sqlite.Database(dbPath);

const run = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) reject(error);
      else resolve(this);
    });
  });

const get = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) reject(error);
      else resolve(row);
    });
  });

const all = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) reject(error);
      else resolve(rows);
    });
  });

export const database = { run, get, all };

export async function initialiseDatabase() {
  await run("PRAGMA foreign_keys = ON");

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS investments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      asset_type TEXT NOT NULL CHECK(asset_type IN ('Stock', 'Bond', 'Mutual Fund')),
      quantity REAL NOT NULL CHECK(quantity >= 0),
      purchase_price REAL NOT NULL CHECK(purchase_price >= 0),
      current_price REAL NOT NULL CHECK(current_price >= 0),
      purchased_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      investment_id INTEGER,
      type TEXT NOT NULL CHECK(type IN ('BUY', 'SELL')),
      asset_name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      quantity REAL NOT NULL CHECK(quantity > 0),
      price REAL NOT NULL CHECK(price >= 0),
      transacted_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY(investment_id) REFERENCES investments(id) ON DELETE SET NULL
    )
  `);

  let user = await get("SELECT id FROM users WHERE email = ?", ["alex.investor@example.com"]);

  if (!user) {
    const passwordHash = await bcrypt.hash("Password123!", 10);
    const result = await run(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      ["Alex Investor", "alex.investor@example.com", passwordHash]
    );
    user = { id: result.lastID };
  }

  const userId = user.id;
  const investments = [
    ["Apple Inc.", "AAPL", "Stock", 18, 154.25, 188.8, "2024-03-12"],
    ["US Treasury 10Y", "UST10Y", "Bond", 12, 980.0, 1006.5, "2023-09-01"],
    ["Vanguard Global Equity", "VGEQX", "Mutual Fund", 45, 31.4, 36.75, "2024-01-19"],
    ["Microsoft Corp.", "MSFT", "Stock", 10, 305.2, 418.4, "2023-11-08"]
  ];

  const ensureAppleSellTransaction = async () => {
    const apple = await get("SELECT id FROM investments WHERE user_id = ? AND symbol = 'AAPL'", [userId]);
    const appleSell = await get(
      "SELECT id FROM transactions WHERE user_id = ? AND symbol = 'AAPL' AND type = 'SELL' LIMIT 1",
      [userId]
    );
    if (apple && !appleSell) {
      await run(
        `INSERT INTO transactions
          (user_id, investment_id, type, asset_name, symbol, quantity, price, transacted_at)
         VALUES (?, ?, 'SELL', ?, ?, ?, ?, ?)`,
        [userId, apple.id, "Apple Inc.", "AAPL", 4, 181.3, "2025-02-14"]
      );
    }
  };

  const existingInvestments = await get("SELECT COUNT(*) AS total FROM investments WHERE user_id = ?", [userId]);
  if (existingInvestments.total >= investments.length) {
    await ensureAppleSellTransaction();
    return;
  }
  if (existingInvestments.total > 0) {
    await run("DELETE FROM transactions WHERE user_id = ?", [userId]);
    await run("DELETE FROM investments WHERE user_id = ?", [userId]);
  }

  let appleInvestmentId = null;
  for (const investment of investments) {
    const inserted = await run(
      `INSERT INTO investments
        (user_id, name, symbol, asset_type, quantity, purchase_price, current_price, purchased_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, ...investment]
    );
    await run(
      `INSERT INTO transactions
        (user_id, investment_id, type, asset_name, symbol, quantity, price, transacted_at)
       VALUES (?, ?, 'BUY', ?, ?, ?, ?, ?)`,
      [userId, inserted.lastID, investment[0], investment[1], investment[3], investment[4], investment[6]]
    );
    if (investment[1] === "AAPL") {
      appleInvestmentId = inserted.lastID;
    }
  }

  await ensureAppleSellTransaction();
}
