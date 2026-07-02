export type UserRole = 'ADMIN' | 'USER';
export type UserStatus = 'ENABLED' | 'DISABLED';

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string; // Used as username
  role: UserRole;
  status: UserStatus;
  forcePasswordChange: boolean;
  passwordHash: string; // Stored in plain text or simple encoding for local demonstration
  profilePicture?: string; // Base64 data URL or URL
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string; // Lucide icon name
  color: string; // Tailwind color class
}

export interface Group {
  id: string;
  name: string;
  description: string;
  createdBy: string; // User ID
  members: string[]; // User IDs
  createdAt: string;
}

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENTAGE' | 'SHARES';

export interface Split {
  userId: string;
  amount: number; // calculated amount
  percentage?: number; // only if PERCENTAGE
  share?: number; // only if SHARES
}

export interface Expense {
  id: string;
  groupId: string;
  description: string;
  amount: number;
  date: string;
  paidBy: string; // User ID
  splitType: SplitType;
  splits: Split[];
  category: string; // Category name or ID
  receiptUrl?: string; // Base64 or local URL
  receiptName?: string;
  createdBy: string; // User ID
  createdAt: string;
}

export interface Settlement {
  id: string;
  groupId: string;
  fromUserId: string; // User who pays
  toUserId: string; // User who receives
  amount: number;
  date: string;
  receiptUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string; // e.g. "USER_CREATED", "USER_EDITED", "USER_DISABLED", "PASSWORD_RESET", "EXPENSE_CREATED"
  details: string;
  timestamp: string;
}

export interface AppSettings {
  allowUserInvites: boolean;
  defaultCurrency: string;
  enforceStrictSplits: boolean;
  maintenanceMode: boolean;
}

// Helper types for calculations
export interface MemberBalance {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  profilePicture?: string;
  netBalance: number; // positive means they are owed, negative means they owe
}

export interface DebtorCreditor {
  debtorId: string;
  creditorId: string;
  amount: number;
}
