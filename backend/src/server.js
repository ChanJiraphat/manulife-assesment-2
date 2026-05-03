import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { database, initialiseDatabase } from "./db.js";

const app = express();
const port = Number(process.env.PORT || 4000);
const jwtSecret = process.env.JWT_SECRET || "development-secret";
const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:8080";

app.use(cors({ origin: corsOrigin }));
app.use(express.json());

const investmentFields = `
  id,
  name,
  symbol,
  asset_type AS assetType,
  quantity,
  purchase_price AS purchasePrice,
  current_price AS currentPrice,
  purchased_at AS purchasedAt,
  ROUND(quantity * purchase_price, 2) AS purchaseValue,
  ROUND(quantity * current_price, 2) AS currentValue,
  ROUND(quantity * (current_price - purchase_price), 2) AS gainLoss,
  CASE
    WHEN purchase_price = 0 THEN 0
    ELSE ROUND(((current_price - purchase_price) / purchase_price) * 100, 2)
  END AS returnPercent
`;

function createToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, name: user.name }, jwtSecret, { expiresIn: "8h" });
}

function requireAuth(request, response, next) {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    response.status(401).json({ message: "Missing authentication token" });
    return;
  }

  try {
    request.user = jwt.verify(token, jwtSecret);
    next();
  } catch {
    response.status(401).json({ message: "Invalid or expired authentication token" });
  }
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    return `${label} is required`;
  }
  return null;
}

function validateInvestment(body) {
  const errors = [
    requireText(body.name, "Name"),
    requireText(body.symbol, "Symbol"),
    requireText(body.assetType, "Asset type"),
    requireText(body.purchasedAt, "Purchase date")
  ].filter(Boolean);

  if (!["Stock", "Bond", "Mutual Fund"].includes(body.assetType)) {
    errors.push("Asset type must be Stock, Bond, or Mutual Fund");
  }

  for (const field of ["quantity", "purchasePrice", "currentPrice"]) {
    const value = Number(body[field]);
    if (!Number.isFinite(value) || value < 0) {
      errors.push(`${field} must be a non-negative number`);
    }
  }

  return errors;
}

function validateRegistration(body) {
  const errors = [
    requireText(body.name, "Name"),
    requireText(body.email, "Email"),
    requireText(body.password, "Password")
  ].filter(Boolean);

  if (typeof body.email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    errors.push("Email must be valid");
  }

  if (typeof body.password === "string" && body.password.length < 8) {
    errors.push("Password must be at least 8 characters");
  }

  return errors;
}

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.post("/api/auth/register", async (request, response, next) => {
  try {
    const errors = validateRegistration(request.body);
    if (errors.length) {
      response.status(400).json({ message: "Invalid registration", errors });
      return;
    }

    const email = request.body.email.trim().toLowerCase();
    const existingUser = await database.get("SELECT id FROM users WHERE email = ?", [email]);
    if (existingUser) {
      response.status(409).json({ message: "An account with this email already exists" });
      return;
    }

    const passwordHash = await bcrypt.hash(request.body.password, 10);
    const result = await database.run(
      "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      [request.body.name.trim(), email, passwordHash]
    );

    const user = { id: result.lastID, name: request.body.name.trim(), email };
    response.status(201).json({ token: createToken(user), user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (request, response, next) => {
  try {
    const { email, password } = request.body;
    const user = await database.get("SELECT * FROM users WHERE email = ?", [email]);

    if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
      response.status(401).json({ message: "Invalid email or password" });
      return;
    }

    response.json({
      token: createToken(user),
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/me", requireAuth, async (request, response, next) => {
  try {
    const user = await database.get("SELECT id, name, email FROM users WHERE id = ?", [request.user.sub]);
    response.json({ user });
  } catch (error) {
    next(error);
  }
});

app.get("/api/portfolio", requireAuth, async (request, response, next) => {
  try {
    const investments = await database.all(
      `SELECT ${investmentFields} FROM investments WHERE user_id = ? ORDER BY asset_type, name`,
      [request.user.sub]
    );

    const totals = investments.reduce(
      (summary, item) => {
        summary.purchaseValue += item.purchaseValue;
        summary.currentValue += item.currentValue;
        summary.gainLoss += item.gainLoss;
        summary.assetCount += 1;
        summary.byType[item.assetType] = (summary.byType[item.assetType] || 0) + item.currentValue;
        return summary;
      },
      { purchaseValue: 0, currentValue: 0, gainLoss: 0, assetCount: 0, byType: {} }
    );

    totals.returnPercent = totals.purchaseValue ? Number(((totals.gainLoss / totals.purchaseValue) * 100).toFixed(2)) : 0;
    totals.purchaseValue = Number(totals.purchaseValue.toFixed(2));
    totals.currentValue = Number(totals.currentValue.toFixed(2));
    totals.gainLoss = Number(totals.gainLoss.toFixed(2));

    response.json({ investments, totals });
  } catch (error) {
    next(error);
  }
});

app.post("/api/investments", requireAuth, async (request, response, next) => {
  try {
    const errors = validateInvestment(request.body);
    if (errors.length) {
      response.status(400).json({ message: "Invalid investment", errors });
      return;
    }

    const quantity = Number(request.body.quantity);
    const purchasePrice = Number(request.body.purchasePrice);
    const result = await database.run(
      `INSERT INTO investments
        (user_id, name, symbol, asset_type, quantity, purchase_price, current_price, purchased_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        request.user.sub,
        request.body.name.trim(),
        request.body.symbol.trim().toUpperCase(),
        request.body.assetType,
        quantity,
        purchasePrice,
        Number(request.body.currentPrice),
        request.body.purchasedAt
      ]
    );

    await database.run(
      `INSERT INTO transactions
        (user_id, investment_id, type, asset_name, symbol, quantity, price, transacted_at)
       VALUES (?, ?, 'BUY', ?, ?, ?, ?, date('now'))`,
      [request.user.sub, result.lastID, request.body.name.trim(), request.body.symbol.trim().toUpperCase(), quantity, purchasePrice]
    );

    const investment = await database.get(`SELECT ${investmentFields} FROM investments WHERE id = ?`, [result.lastID]);
    response.status(201).json({ investment });
  } catch (error) {
    next(error);
  }
});

app.put("/api/investments/:id", requireAuth, async (request, response, next) => {
  try {
    const errors = validateInvestment(request.body);
    if (errors.length) {
      response.status(400).json({ message: "Invalid investment", errors });
      return;
    }

    const existing = await database.get("SELECT id FROM investments WHERE id = ? AND user_id = ?", [
      request.params.id,
      request.user.sub
    ]);
    if (!existing) {
      response.status(404).json({ message: "Investment not found" });
      return;
    }

    await database.run(
      `UPDATE investments
       SET name = ?, symbol = ?, asset_type = ?, quantity = ?, purchase_price = ?, current_price = ?, purchased_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        request.body.name.trim(),
        request.body.symbol.trim().toUpperCase(),
        request.body.assetType,
        Number(request.body.quantity),
        Number(request.body.purchasePrice),
        Number(request.body.currentPrice),
        request.body.purchasedAt,
        request.params.id,
        request.user.sub
      ]
    );

    const investment = await database.get(`SELECT ${investmentFields} FROM investments WHERE id = ?`, [request.params.id]);
    response.json({ investment });
  } catch (error) {
    next(error);
  }
});

app.post("/api/investments/:id/sell", requireAuth, async (request, response, next) => {
  try {
    const quantity = Number(request.body.quantity);
    const price = Number(request.body.price);
    const transactedAt = request.body.transactedAt || new Date().toISOString().slice(0, 10);

    const errors = [];
    if (!Number.isFinite(quantity) || quantity <= 0) {
      errors.push("Quantity must be greater than zero");
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push("Price must be a non-negative number");
    }
    if (typeof transactedAt !== "string" || !transactedAt.trim()) {
      errors.push("Transaction date is required");
    }
    if (errors.length) {
      response.status(400).json({ message: "Invalid sell order", errors });
      return;
    }

    const investment = await database.get(
      `SELECT id, name, symbol, quantity FROM investments WHERE id = ? AND user_id = ?`,
      [request.params.id, request.user.sub]
    );

    if (!investment) {
      response.status(404).json({ message: "Investment not found" });
      return;
    }

    if (quantity > investment.quantity) {
      response.status(400).json({ message: "Sell quantity cannot exceed current holding quantity" });
      return;
    }

    await database.run(
      "UPDATE investments SET quantity = quantity - ? WHERE id = ? AND user_id = ?",
      [quantity, request.params.id, request.user.sub]
    );

    await database.run(
      `INSERT INTO transactions
        (user_id, investment_id, type, asset_name, symbol, quantity, price, transacted_at)
       VALUES (?, ?, 'SELL', ?, ?, ?, ?, ?)`,
      [
        request.user.sub,
        request.params.id,
        investment.name,
        investment.symbol,
        quantity,
        price,
        transactedAt
      ]
    );

    const updatedInvestment = await database.get(`SELECT ${investmentFields} FROM investments WHERE id = ?`, [request.params.id]);
    response.status(201).json({ investment: updatedInvestment });
  } catch (error) {
    next(error);
  }
});

app.get("/api/transactions", requireAuth, async (request, response, next) => {
  try {
    const transactions = await database.all(
      `SELECT
        id,
        investment_id AS investmentId,
        type,
        asset_name AS assetName,
        symbol,
        quantity,
        price,
        ROUND(quantity * price, 2) AS total,
        transacted_at AS transactedAt
       FROM transactions
       WHERE user_id = ?
       ORDER BY transacted_at DESC, id DESC`,
      [request.user.sub]
    );
    response.json({ transactions });
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ message: "Unexpected server error" });
});

await initialiseDatabase();

app.listen(port, () => {
  console.log(`Portfolio API listening on port ${port}`);
});
