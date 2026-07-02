import { User, Group, Expense, Settlement, Category, AuditLog, AppSettings } from './types';

// Default categories
export const DEFAULT_CATEGORIES: Category[] = [
  { id: '1', name: 'Food & Dining', icon: 'Utensils', color: 'bg-emerald-50 text-emerald-600' },
  { id: '2', name: 'Trips & Travel', icon: 'Plane', color: 'bg-blue-50 text-blue-600' },
  { id: '3', name: 'Utilities & Bills', icon: 'Zap', color: 'bg-amber-50 text-amber-600' },
  { id: '4', name: 'Rent & Living', icon: 'Home', color: 'bg-indigo-50 text-indigo-600' },
  { id: '5', name: 'Entertainment', icon: 'Film', color: 'bg-purple-50 text-purple-600' },
  { id: '6', name: 'Others', icon: 'MoreHorizontal', color: 'bg-gray-50 text-gray-600' },
];

// Helper to generate IDs
export function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

// Local Storage keys
const KEYS = {
  USERS: 'splitwise_users',
  GROUPS: 'splitwise_groups',
  EXPENSES: 'splitwise_expenses',
  SETTLEMENTS: 'splitwise_settlements',
  CATEGORIES: 'splitwise_categories',
  AUDIT_LOGS: 'splitwise_audit_logs',
  SETTINGS: 'splitwise_settings',
};

// Global subscription listeners for real-time reactive re-rendering
const listeners = new Set<() => void>();

export const db = {
  // --- REAL-TIME REACTION SYSTEM ---
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  notify() {
    listeners.forEach(fn => {
      try {
        fn();
      } catch (err) {
        console.error("Error in db listener notification:", err);
      }
    });
  },

  // --- SERVER-SIDE SYNC SYSTEM ---
  async pushToServer(key: string, data: any): Promise<void> {
    try {
      await fetch('/api/db', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ key, data }),
      });
    } catch (error) {
      console.warn('Network write deferred: local copy persisted.', error);
    }
  },

  async syncWithServer(): Promise<boolean> {
    try {
      const res = await fetch('/api/db');
      if (!res.ok) return false;
      const serverData = await res.json();
      
      // Prevent data loss if server database was restarted/reseeded (which happens because container is ephemeral)
      // but client browser still has local storage containing custom users, groups, or expenses.
      const localUsers = this.getUsers();
      const localGroups = this.getGroups();
      const localExpenses = this.getExpenses();
      const localSettlements = this.getSettlements();
      const localAuditLogs = this.getAuditLogs();
      const localSettings = this.getSettings();

      const serverUsers = serverData.users || [];
      const serverGroups = serverData.groups || [];
      const serverExpenses = serverData.expenses || [];
      const serverSettlements = serverData.settlements || [];
      const serverAuditLogs = serverData.audit_logs || [];

      // If the server has no groups or only has the single seeded admin user, but the browser has custom users/groups,
      // it means the server SQLite has been wiped/reset. Restore the server from the browser's persistent localStorage!
      const serverIsReset = 
        (serverGroups.length === 0 && localGroups.length > 0) || 
        (serverUsers.length <= 1 && localUsers.length > 1) ||
        (serverExpenses.length === 0 && localExpenses.length > 0);

      if (serverIsReset) {
        console.log('[Sync] Server database appears to be empty/reset. Restoring server data from client persistent localStorage...');
        // Sync everything up to the server
        await this.pushToServer('users', localUsers);
        await this.pushToServer('groups', localGroups);
        await this.pushToServer('expenses', localExpenses);
        await this.pushToServer('settlements', localSettlements);
        await this.pushToServer('audit_logs', localAuditLogs);
        if (localSettings) {
          await this.pushToServer('settings', localSettings);
        }
        return false;
      }

      let changed = false;
      
      // Compare and update local storage for each table if different
      const mapping = [
        { key: KEYS.USERS, serverKey: 'users' },
        { key: KEYS.GROUPS, serverKey: 'groups' },
        { key: KEYS.EXPENSES, serverKey: 'expenses' },
        { key: KEYS.SETTLEMENTS, serverKey: 'settlements' },
        { key: KEYS.CATEGORIES, serverKey: 'categories' },
        { key: KEYS.AUDIT_LOGS, serverKey: 'audit_logs' },
        { key: KEYS.SETTINGS, serverKey: 'settings' },
      ];

      for (const item of mapping) {
        if (serverData[item.serverKey] !== undefined) {
          const currentLocalRaw = localStorage.getItem(item.key);
          const incomingServerRaw = JSON.stringify(serverData[item.serverKey]);
          
          if (currentLocalRaw !== incomingServerRaw) {
            localStorage.setItem(item.key, incomingServerRaw);
            changed = true;
          }
        }
      }

      if (changed) {
        this.notify();
      }
      return changed;
    } catch (error) {
      console.warn('Backend server unreachable, running in local-offline mode.', error);
      return false;
    }
  },

  // --- USERS ---
  getUsers(): User[] {
    const raw = localStorage.getItem(KEYS.USERS);
    return raw ? JSON.parse(raw) : [];
  },
  saveUsers(users: User[]): void {
    localStorage.setItem(KEYS.USERS, JSON.stringify(users));
    this.pushToServer('users', users);
    this.notify();
  },
  getUserByEmail(email: string): User | undefined {
    return this.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  },
  getUserById(id: string): User | undefined {
    return this.getUsers().find(u => u.id === id);
  },

  // --- GROUPS ---
  getGroups(): Group[] {
    const raw = localStorage.getItem(KEYS.GROUPS);
    return raw ? JSON.parse(raw) : [];
  },
  saveGroups(groups: Group[]): void {
    localStorage.setItem(KEYS.GROUPS, JSON.stringify(groups));
    this.pushToServer('groups', groups);
    this.notify();
  },
  getGroupById(id: string): Group | undefined {
    return this.getGroups().find(g => g.id === id);
  },

  // --- EXPENSES ---
  getExpenses(): Expense[] {
    const raw = localStorage.getItem(KEYS.EXPENSES);
    return raw ? JSON.parse(raw) : [];
  },
  saveExpenses(expenses: Expense[]): void {
    localStorage.setItem(KEYS.EXPENSES, JSON.stringify(expenses));
    this.pushToServer('expenses', expenses);
    this.notify();
  },
  getExpensesByGroup(groupId: string): Expense[] {
    return this.getExpenses().filter(e => e.groupId === groupId);
  },

  // --- SETTLEMENTS ---
  getSettlements(): Settlement[] {
    const raw = localStorage.getItem(KEYS.SETTLEMENTS);
    return raw ? JSON.parse(raw) : [];
  },
  saveSettlements(settlements: Settlement[]): void {
    localStorage.setItem(KEYS.SETTLEMENTS, JSON.stringify(settlements));
    this.pushToServer('settlements', settlements);
    this.notify();
  },
  getSettlementsByGroup(groupId: string): Settlement[] {
    return this.getSettlements().filter(s => s.groupId === groupId);
  },

  // --- CATEGORIES ---
  getCategories(): Category[] {
    const raw = localStorage.getItem(KEYS.CATEGORIES);
    return raw ? JSON.parse(raw) : [];
  },
  saveCategories(categories: Category[]): void {
    localStorage.setItem(KEYS.CATEGORIES, JSON.stringify(categories));
    this.pushToServer('categories', categories);
    this.notify();
  },

  // --- AUDIT LOGS ---
  getAuditLogs(): AuditLog[] {
    const raw = localStorage.getItem(KEYS.AUDIT_LOGS);
    const logs: AuditLog[] = raw ? JSON.parse(raw) : [];
    // Sort logs descending by timestamp
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  },
  saveAuditLogs(logs: AuditLog[]): void {
    localStorage.setItem(KEYS.AUDIT_LOGS, JSON.stringify(logs));
    this.pushToServer('audit_logs', logs);
    this.notify();
  },
  logAction(userId: string, userName: string, action: string, details: string): void {
    const logs = this.getAuditLogs();
    const newLog: AuditLog = {
      id: generateId(),
      userId,
      userName,
      action,
      details,
      timestamp: new Date().toISOString(),
    };
    logs.push(newLog);
    this.saveAuditLogs(logs);
  },

  // --- SETTINGS ---
  getSettings(): AppSettings {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    return raw ? JSON.parse(raw) : {
      allowUserInvites: true,
      defaultCurrency: 'INR',
      enforceStrictSplits: false,
      maintenanceMode: false,
    };
  },
  getCurrencySymbol(): string {
    const settings = this.getSettings();
    switch (settings.defaultCurrency) {
      case 'INR': return '₹';
      case 'EUR': return '€';
      case 'GBP': return '£';
      case 'USD':
      case 'CAD':
      case 'AUD':
      default: return '$';
    }
  },
  saveSettings(settings: AppSettings): void {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
    this.pushToServer('settings', settings);
    this.notify();
  },

  // --- INITIAL SEEDING ---
  seed(): void {
    // 1. Seed Users
    if (!localStorage.getItem(KEYS.USERS)) {
      const initialUsers: User[] = [
        {
          id: 'u-admin',
          firstName: 'System',
          lastName: 'Administrator',
          email: 'admin@splitwise.com',
          role: 'ADMIN',
          status: 'ENABLED',
          forcePasswordChange: false,
          passwordHash: 'admin123', // Simple plain text match for custom authentication demo
          profilePicture: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
          createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        }
      ];
      this.saveUsers(initialUsers);
    }

    // 2. Seed Categories
    if (!localStorage.getItem(KEYS.CATEGORIES)) {
      this.saveCategories(DEFAULT_CATEGORIES);
    }

    // 3. Seed Groups
    if (!localStorage.getItem(KEYS.GROUPS)) {
      this.saveGroups([]);
    }

    // 4. Seed Expenses
    if (!localStorage.getItem(KEYS.EXPENSES)) {
      this.saveExpenses([]);
    }

    // 5. Seed Settlements
    if (!localStorage.getItem(KEYS.SETTLEMENTS)) {
      this.saveSettlements([]);
    }

    // 6. Seed Audit Logs
    if (!localStorage.getItem(KEYS.AUDIT_LOGS)) {
      const initialLogs: AuditLog[] = [
        {
          id: generateId(),
          userId: 'SYSTEM',
          userName: 'System Installer',
          action: 'SYSTEM_INITIALIZED',
          details: 'Application standard schemas and local directories bootstrapped successfully.',
          timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
        {
          id: generateId(),
          userId: 'SYSTEM',
          userName: 'System Installer',
          action: 'USER_CREATED',
          details: 'Default Administrator account (admin@splitwise.com) created.',
          timestamp: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        }
      ];
      this.saveAuditLogs(initialLogs);
    }

    // 7. Seed Settings
    const existingSettings = localStorage.getItem(KEYS.SETTINGS);
    if (!existingSettings) {
      this.saveSettings({
        allowUserInvites: true,
        defaultCurrency: 'INR',
        enforceStrictSplits: false,
        maintenanceMode: false,
      });
    } else {
      try {
        const parsed = JSON.parse(existingSettings);
        if (parsed.defaultCurrency === 'USD') {
          parsed.defaultCurrency = 'INR';
          this.saveSettings(parsed);
        }
      } catch (e) {
        // Ignore JSON parse errors
      }
    }
  }
};

// Auto seed on import
db.seed();
