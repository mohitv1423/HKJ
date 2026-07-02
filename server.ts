import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";

const PORT = 3000;

// Setup directories and file paths
const DATA_DIR = path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const SQLITE_DB_FILE = path.join(DATA_DIR, "db.sqlite");
const LEGACY_JSON_DB_FILE = path.join(process.cwd(), "db.json");

// Default initial seed data to match client-side db.ts perfectly
const DEFAULT_CATEGORIES = [
  { id: '1', name: 'Food & Dining', icon: 'Utensils', color: 'bg-emerald-50 text-emerald-600' },
  { id: '2', name: 'Trips & Travel', icon: 'Plane', color: 'bg-blue-50 text-blue-600' },
  { id: '3', name: 'Utilities & Bills', icon: 'Zap', color: 'bg-amber-50 text-amber-600' },
  { id: '4', name: 'Rent & Living', icon: 'Home', color: 'bg-indigo-50 text-indigo-600' },
  { id: '5', name: 'Entertainment', icon: 'Film', color: 'bg-purple-50 text-purple-600' },
  { id: '6', name: 'Others', icon: 'MoreHorizontal', color: 'bg-gray-50 text-gray-600' },
];

const INITIAL_USERS = [
  {
    id: 'u-admin',
    firstName: 'System',
    lastName: 'Administrator',
    email: 'admin@splitwise.com',
    role: 'ADMIN',
    status: 'ENABLED',
    forcePasswordChange: false,
    passwordHash: 'admin123',
    profilePicture: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
    createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

const INITIAL_GROUPS: any[] = [];

const INITIAL_EXPENSES: any[] = [];

const INITIAL_SETTLEMENTS: any[] = [];

const INITIAL_AUDIT_LOGS = [
  {
    id: 'log-init',
    userId: 'SYSTEM',
    userName: 'System Installer',
    action: 'SYSTEM_INITIALIZED',
    details: 'Application SQLite database and tables bootstrapped successfully.',
    timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  }
];

const INITIAL_SETTINGS = {
  allowUserInvites: true,
  defaultCurrency: 'INR',
  enforceStrictSplits: false,
  maintenanceMode: false,
};

// Initialize SQLite database
const db = new Database(SQLITE_DB_FILE);
db.pragma("journal_mode = WAL");

// Setup Schema Tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    firstName TEXT,
    lastName TEXT,
    email TEXT UNIQUE,
    role TEXT,
    status TEXT,
    forcePasswordChange INTEGER,
    passwordHash TEXT,
    profilePicture TEXT,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT,
    description TEXT,
    createdBy TEXT,
    members TEXT, -- JSON array of strings
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    groupId TEXT,
    description TEXT,
    amount REAL,
    date TEXT,
    paidBy TEXT,
    splitType TEXT,
    splits TEXT, -- JSON array of splits
    category TEXT,
    createdBy TEXT,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS settlements (
    id TEXT PRIMARY KEY,
    groupId TEXT,
    fromUserId TEXT,
    toUserId TEXT,
    amount REAL,
    date TEXT,
    createdBy TEXT,
    createdAt TEXT
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT,
    icon TEXT,
    color TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    userId TEXT,
    userName TEXT,
    action TEXT,
    details TEXT,
    timestamp TEXT
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Seeding and Migrations
function bootstrapDatabase() {
  const userCount = (db.prepare("SELECT COUNT(*) as count FROM users").get() as any).count;
  if (userCount === 0) {
    if (fs.existsSync(LEGACY_JSON_DB_FILE)) {
      try {
        console.log("[SQLite] Found legacy JSON database file. Running auto-migration...");
        const rawJson = fs.readFileSync(LEGACY_JSON_DB_FILE, "utf-8");
        const data = JSON.parse(rawJson);

        db.transaction(() => {
          if (Array.isArray(data.users)) {
            const stmt = db.prepare(`
              INSERT INTO users (id, firstName, lastName, email, role, status, forcePasswordChange, passwordHash, profilePicture, createdAt)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const u of data.users) {
              stmt.run(u.id, u.firstName, u.lastName, u.email, u.role, u.status, u.forcePasswordChange ? 1 : 0, u.passwordHash, u.profilePicture, u.createdAt);
            }
          }
          if (Array.isArray(data.groups)) {
            const stmt = db.prepare(`
              INSERT INTO groups (id, name, description, createdBy, members, createdAt)
              VALUES (?, ?, ?, ?, ?, ?)
            `);
            for (const g of data.groups) {
              stmt.run(g.id, g.name, g.description, g.createdBy, JSON.stringify(g.members), g.createdAt);
            }
          }
          if (Array.isArray(data.expenses)) {
            const stmt = db.prepare(`
              INSERT INTO expenses (id, groupId, description, amount, date, paidBy, splitType, splits, category, createdBy, createdAt)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const e of data.expenses) {
              stmt.run(e.id, e.groupId, e.description, e.amount, e.date, e.paidBy, e.splitType, JSON.stringify(e.splits), e.category, e.createdBy, e.createdAt);
            }
          }
          if (Array.isArray(data.settlements)) {
            const stmt = db.prepare(`
              INSERT INTO settlements (id, groupId, fromUserId, toUserId, amount, date, createdBy, createdAt)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `);
            for (const s of data.settlements) {
              stmt.run(s.id, s.groupId, s.fromUserId, s.toUserId, s.amount, s.date, s.createdBy, s.createdAt);
            }
          }
          if (Array.isArray(data.categories)) {
            const stmt = db.prepare(`
              INSERT INTO categories (id, name, icon, color)
              VALUES (?, ?, ?, ?)
            `);
            for (const c of data.categories) {
              stmt.run(c.id, c.name, c.icon, c.color);
            }
          }
          if (Array.isArray(data.audit_logs)) {
            const stmt = db.prepare(`
              INSERT INTO audit_logs (id, userId, userName, action, details, timestamp)
              VALUES (?, ?, ?, ?, ?, ?)
            `);
            for (const log of data.audit_logs) {
              stmt.run(log.id, log.userId, log.userName, log.action, log.details, log.timestamp);
            }
          }
          if (data.settings) {
            const stmt = db.prepare(`
              INSERT OR REPLACE INTO settings (key, value)
              VALUES (?, ?)
            `);
            for (const [key, value] of Object.entries(data.settings)) {
              stmt.run(key, JSON.stringify(value));
            }
          }
        })();
        console.log("[SQLite] Legacy data auto-migration completed successfully!");
      } catch (err) {
        console.error("[SQLite] Migration failed, falling back to clean seed data:", err);
        cleanSeed();
      }
    } else {
      cleanSeed();
    }
  }
}

function cleanSeed() {
  console.log("[SQLite] Bootstrapping clean initial seeds...");
  db.transaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, firstName, lastName, email, role, status, forcePasswordChange, passwordHash, profilePicture, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of INITIAL_USERS) {
      insertUser.run(u.id, u.firstName, u.lastName, u.email, u.role, u.status, u.forcePasswordChange ? 1 : 0, u.passwordHash, u.profilePicture, u.createdAt);
    }

    const insertGroup = db.prepare(`
      INSERT INTO groups (id, name, description, createdBy, members, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const g of INITIAL_GROUPS) {
      insertGroup.run(g.id, g.name, g.description, g.createdBy, JSON.stringify(g.members), g.createdAt);
    }

    const insertExpense = db.prepare(`
      INSERT INTO expenses (id, groupId, description, amount, date, paidBy, splitType, splits, category, createdBy, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of INITIAL_EXPENSES) {
      insertExpense.run(e.id, e.groupId, e.description, e.amount, e.date, e.paidBy, e.splitType, JSON.stringify(e.splits), e.category, e.createdBy, e.createdAt);
    }

    const insertSettlement = db.prepare(`
      INSERT INTO settlements (id, groupId, fromUserId, toUserId, amount, date, createdBy, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of INITIAL_SETTLEMENTS) {
      insertSettlement.run(s.id, s.groupId, s.fromUserId, s.toUserId, s.amount, s.date, s.createdBy, s.createdAt);
    }

    const insertCategory = db.prepare(`
      INSERT INTO categories (id, name, icon, color)
      VALUES (?, ?, ?, ?)
    `);
    for (const c of DEFAULT_CATEGORIES) {
      insertCategory.run(c.id, c.name, c.icon, c.color);
    }

    const insertAuditLog = db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, details, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const log of INITIAL_AUDIT_LOGS) {
      insertAuditLog.run(log.id, log.userId, log.userName, log.action, log.details, log.timestamp);
    }

    const insertSetting = db.prepare(`
      INSERT OR REPLACE INTO settings (key, value)
      VALUES (?, ?)
    `);
    for (const [key, value] of Object.entries(INITIAL_SETTINGS)) {
      insertSetting.run(key, JSON.stringify(value));
    }
  })();
  console.log("[SQLite] Seed completed successfully!");
}

// Data Writers helper functions
function saveUsers(usersList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM users").run();
    const insert = db.prepare(`
      INSERT INTO users (id, firstName, lastName, email, role, status, forcePasswordChange, passwordHash, profilePicture, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of usersList) {
      insert.run(u.id, u.firstName, u.lastName, u.email, u.role, u.status, u.forcePasswordChange ? 1 : 0, u.passwordHash, u.profilePicture, u.createdAt);
    }
  })();
}

function saveGroups(groupsList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM groups").run();
    const insert = db.prepare(`
      INSERT INTO groups (id, name, description, createdBy, members, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const g of groupsList) {
      insert.run(g.id, g.name, g.description, g.createdBy, JSON.stringify(g.members), g.createdAt);
    }
  })();
}

function saveExpenses(expensesList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM expenses").run();
    const insert = db.prepare(`
      INSERT INTO expenses (id, groupId, description, amount, date, paidBy, splitType, splits, category, createdBy, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of expensesList) {
      insert.run(e.id, e.groupId, e.description, e.amount, e.date, e.paidBy, e.splitType, JSON.stringify(e.splits), e.category, e.createdBy, e.createdAt);
    }
  })();
}

function saveSettlements(settlementsList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM settlements").run();
    const insert = db.prepare(`
      INSERT INTO settlements (id, groupId, fromUserId, toUserId, amount, date, createdBy, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of settlementsList) {
      insert.run(s.id, s.groupId, s.fromUserId, s.toUserId, s.amount, s.date, s.createdBy, s.createdAt);
    }
  })();
}

function saveCategories(categoriesList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM categories").run();
    const insert = db.prepare(`
      INSERT INTO categories (id, name, icon, color)
      VALUES (?, ?, ?, ?)
    `);
    for (const c of categoriesList) {
      insert.run(c.id, c.name, c.icon, c.color);
    }
  })();
}

function saveAuditLogs(auditLogsList: any[]) {
  db.transaction(() => {
    db.prepare("DELETE FROM audit_logs").run();
    const insert = db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, details, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const log of auditLogsList) {
      insert.run(log.id, log.userId, log.userName, log.action, log.details, log.timestamp);
    }
  })();
}

function saveSettings(settingsObj: any) {
  db.transaction(() => {
    db.prepare("DELETE FROM settings").run();
    const insert = db.prepare(`
      INSERT INTO settings (key, value)
      VALUES (?, ?)
    `);
    for (const [key, value] of Object.entries(settingsObj)) {
      insert.run(key, JSON.stringify(value));
    }
  })();
}

async function startServer() {
  // Ensure the database is loaded and bootstrapped
  bootstrapDatabase();

  const app = express();
  
  // High payload limit for receipt image uploads (base64)
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // --- API ROUTES ---
  
  // Get all data
  app.get("/api/db", (req, res) => {
    try {
      const users = db.prepare("SELECT * FROM users").all().map((u: any) => ({
        ...u,
        forcePasswordChange: !!u.forcePasswordChange,
      }));

      const groups = db.prepare("SELECT * FROM groups").all().map((g: any) => ({
        ...g,
        members: JSON.parse(g.members),
      }));

      const expenses = db.prepare("SELECT * FROM expenses").all().map((e: any) => ({
        ...e,
        splits: JSON.parse(e.splits),
      }));

      const settlements = db.prepare("SELECT * FROM settlements").all().map((s: any) => ({
        ...s,
      }));

      const categories = db.prepare("SELECT * FROM categories").all();

      const audit_logs = db.prepare("SELECT * FROM audit_logs").all();

      const settingsRows = db.prepare("SELECT * FROM settings").all() as { key: string; value: string }[];
      const settings: Record<string, any> = {};
      for (const r of settingsRows) {
        settings[r.key] = JSON.parse(r.value);
      }

      res.json({
        users,
        groups,
        expenses,
        settlements,
        categories,
        audit_logs,
        settings,
      });
    } catch (error) {
      console.error("Error reading SQLite database:", error);
      res.status(500).json({ error: "Failed to read database" });
    }
  });

  // Save/Update specific collection/settings or full database
  app.post("/api/db", (req, res) => {
    try {
      const payload = req.body;

      if (payload.key) {
        if (payload.key === "users") {
          saveUsers(payload.data);
        } else if (payload.key === "groups") {
          saveGroups(payload.data);
        } else if (payload.key === "expenses") {
          saveExpenses(payload.data);
        } else if (payload.key === "settlements") {
          saveSettlements(payload.data);
        } else if (payload.key === "categories") {
          saveCategories(payload.data);
        } else if (payload.key === "audit_logs") {
          saveAuditLogs(payload.data);
        } else if (payload.key === "settings") {
          saveSettings(payload.data);
        }
      } else {
        // Full database state update
        if (payload.users) saveUsers(payload.users);
        if (payload.groups) saveGroups(payload.groups);
        if (payload.expenses) saveExpenses(payload.expenses);
        if (payload.settlements) saveSettlements(payload.settlements);
        if (payload.categories) saveCategories(payload.categories);
        if (payload.audit_logs) saveAuditLogs(payload.audit_logs);
        if (payload.settings) saveSettings(payload.settings);
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Error writing SQLite database:", error);
      res.status(500).json({ error: "Failed to update database" });
    }
  });

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // --- VITE DEV / PRODUCTION HANDLER ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Hisab Kr Jaldi] Server running on http://localhost:${PORT}`);
  });
}

startServer();
