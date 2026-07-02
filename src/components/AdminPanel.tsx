import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Users, Layers, Settings, FileText, UserPlus, ToggleLeft, ToggleRight, 
  Key, Edit2, Search, Sliders, Save, Plus, HelpCircle, Eye, Trash2, Check, Copy, FolderPlus,
  Utensils, Plane, Zap, Home, Film, MoreHorizontal, ShoppingBag, Coffee, Heart, Activity, Car, Gift,
  DollarSign, Hash, Percent, UserCheck
} from 'lucide-react';
import { User, Category, Group, Expense, AuditLog, AppSettings, UserRole, UserStatus } from '../types';
import { db } from '../db';
import { useNotification } from './Notification';
import { ThemeToggle } from './ThemeContext';

interface AdminPanelProps {
  currentUser: User;
  onLogout: () => void;
}

// Icon mapper for Category icons
export const LucideIconSelector: React.FC<{ name: string; className?: string }> = ({ name, className = 'w-5 h-5' }) => {
  switch (name) {
    case 'Utensils': return <Utensils className={className} />;
    case 'Plane': return <Plane className={className} />;
    case 'Zap': return <Zap className={className} />;
    case 'Home': return <Home className={className} />;
    case 'Film': return <Film className={className} />;
    case 'ShoppingBag': return <ShoppingBag className={className} />;
    case 'Coffee': return <Coffee className={className} />;
    case 'Heart': return <Heart className={className} />;
    case 'Activity': return <Activity className={className} />;
    case 'Car': return <Car className={className} />;
    case 'Gift': return <Gift className={className} />;
    default: return <MoreHorizontal className={className} />;
  }
};

export const AdminPanel: React.FC<AdminPanelProps> = ({ currentUser, onLogout }) => {
  const { showNotification } = useNotification();
  const [activeTab, setActiveTab] = useState<'users' | 'oversight' | 'categories' | 'logs' | 'settings'>('users');

  // Database States
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(db.getSettings());

  const getAdminCurrencySymbol = () => {
    switch (settings.defaultCurrency) {
      case 'INR': return '₹';
      case 'EUR': return '€';
      case 'GBP': return '£';
      case 'USD':
      case 'CAD':
      case 'AUD':
      default: return '$';
    }
  };
  const cs = getAdminCurrencySymbol();

  // Reload data from DB
  const reloadData = () => {
    setUsers(db.getUsers());
    setGroups(db.getGroups());
    setExpenses(db.getExpenses());
    setCategories(db.getCategories());
    setAuditLogs(db.getAuditLogs());
    setSettings(db.getSettings());
  };

  useEffect(() => {
    reloadData();

    // Subscribe to server-side background sync updates
    const unsubscribe = db.subscribe(() => {
      reloadData();
    });
    return unsubscribe;
  }, []);

  // Form states - Create User
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [userRole, setUserRole] = useState<UserRole>('USER');

  // Form states - Edit User
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editEmail, setEditEmail] = useState('');

  // Form states - Reset Password
  const [generatedTempPassword, setGeneratedTempPassword] = useState<{ userId: string; pass: string } | null>(null);

  // Form states - Categories
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Utensils');
  const [newCatColor, setNewCatColor] = useState('bg-emerald-50 text-emerald-600');

  // Filters / Searches
  const [userSearch, setUserSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState('ALL');

  // --- ACTIONS: USER MANAGEMENT ---
  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName || !lastName || !email || !tempPassword) {
      showNotification('Please fill in all user details', 'error');
      return;
    }

    const existing = db.getUserByEmail(email);
    if (existing) {
      showNotification('A user with this email address already exists', 'error');
      return;
    }

    const newUser: User = {
      id: 'u-' + Math.random().toString(36).substring(2, 11),
      firstName,
      lastName,
      email: email.trim().toLowerCase(),
      role: userRole,
      status: 'ENABLED',
      forcePasswordChange: true, // Required by prompt specification
      passwordHash: tempPassword,
      createdAt: new Date().toISOString(),
    };

    const updated = [...db.getUsers(), newUser];
    db.saveUsers(updated);
    
    // Log the action
    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'USER_CREATED',
      `Created user account ${newUser.firstName} ${newUser.lastName} (${newUser.email}) with temporary password.`
    );

    showNotification(`Successfully created user: ${firstName} ${lastName}`, 'success');
    
    // Reset form
    setFirstName('');
    setLastName('');
    setEmail('');
    setTempPassword('');
    setUserRole('USER');
    setIsCreatingUser(false);
    reloadData();
  };

  const handleEditUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editFirstName || !editLastName || !editEmail) {
      showNotification('Please fill in all fields', 'error');
      return;
    }

    // Check duplicate email
    const duplicate = db.getUsers().find(u => u.email.toLowerCase() === editEmail.trim().toLowerCase() && u.id !== editingUser.id);
    if (duplicate) {
      showNotification('Another user with this email already exists', 'error');
      return;
    }

    const updated = db.getUsers().map(u => {
      if (u.id === editingUser.id) {
        return {
          ...u,
          firstName: editFirstName,
          lastName: editLastName,
          email: editEmail.trim().toLowerCase()
        };
      }
      return u;
    });

    db.saveUsers(updated);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'USER_EDITED',
      `Modified details for user ID ${editingUser.id}. New: ${editFirstName} ${editLastName} (${editEmail})`
    );

    showNotification('User profile updated successfully', 'success');
    setEditingUser(null);
    reloadData();
  };

  const toggleUserStatus = (targetUser: User) => {
    if (targetUser.id === currentUser.id) {
      showNotification('You cannot disable your own administrator account', 'error');
      return;
    }

    const newStatus: UserStatus = targetUser.status === 'ENABLED' ? 'DISABLED' : 'ENABLED';
    const updated = db.getUsers().map(u => {
      if (u.id === targetUser.id) {
        return { ...u, status: newStatus };
      }
      return u;
    });

    db.saveUsers(updated);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      newStatus === 'DISABLED' ? 'USER_DISABLED' : 'USER_ENABLED',
      `Toggled state for user ${targetUser.firstName} ${targetUser.lastName} (${targetUser.email}) to ${newStatus}.`
    );

    showNotification(`User account is now ${newStatus.toLowerCase()}`, 'success');
    reloadData();
  };

  const resetUserPassword = (targetUser: User) => {
    const freshTempPassword = 'temp' + Math.floor(1000 + Math.random() * 9000);
    
    const updated = db.getUsers().map(u => {
      if (u.id === targetUser.id) {
        return {
          ...u,
          passwordHash: freshTempPassword,
          forcePasswordChange: true, // Forces change password workflow on their next login!
        };
      }
      return u;
    });

    db.saveUsers(updated);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'PASSWORD_RESET',
      `Reset password for ${targetUser.firstName} ${targetUser.lastName} (${targetUser.email}). Generated new temporary credentials.`
    );

    setGeneratedTempPassword({ userId: targetUser.id, pass: freshTempPassword });
    showNotification(`Password has been reset for ${targetUser.firstName}`, 'success');
    reloadData();
  };

  // --- ACTIONS: CATEGORY MANAGEMENT ---
  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName) {
      showNotification('Please enter a category name', 'error');
      return;
    }

    const duplicate = db.getCategories().find(c => c.name.toLowerCase() === newCatName.trim().toLowerCase());
    if (duplicate) {
      showNotification('Category already exists', 'error');
      return;
    }

    const newCategory: Category = {
      id: 'cat-' + Math.random().toString(36).substring(2, 9),
      name: newCatName.trim(),
      icon: newCatIcon,
      color: newCatColor,
    };

    const updated = [...db.getCategories(), newCategory];
    db.saveCategories(updated);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'CATEGORY_CREATED',
      `Created custom splitwise category: "${newCategory.name}"`
    );

    showNotification(`Category "${newCatName}" added`, 'success');
    setNewCatName('');
    setIsCreatingCategory(false);
    reloadData();
  };

  // --- ACTIONS: SETTINGS MANAGEMENT ---
  const handleSaveSettings = () => {
    db.saveSettings(settings);
    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'SETTINGS_UPDATED',
      `Updated application configurations. Invites: ${settings.allowUserInvites}, Currency: ${settings.defaultCurrency}, Strict Splits: ${settings.enforceStrictSplits}`
    );
    showNotification('System application configurations updated', 'success');
    reloadData();
  };

  const handlePurgeAllData = () => {
    if (window.confirm("CRITICAL WARNING: This will completely wipe all registered users, billing groups, transactions, settlements, and activity history in SQLite and LocalStorage. Only the System Administrator account (admin@splitwise.com) will be preserved as a clean seed. Are you absolutely sure you want to proceed?")) {
      if (window.confirm("LAST CONFIRMATION: Are you 100% sure? All your previous logged items will be permanently deleted.")) {
        // Clear LocalStorage keys
        localStorage.removeItem('splitwise_users');
        localStorage.removeItem('splitwise_groups');
        localStorage.removeItem('splitwise_expenses');
        localStorage.removeItem('splitwise_settlements');
        localStorage.removeItem('splitwise_audit_logs');
        
        // Trigger seed which will seed ONLY the clean admin-only defaults
        db.seed();
        
        showNotification('Database successfully purged! All data has been reset to default clean seed.', 'success');
        reloadData();
      }
    }
  };

  // Filters Users List
  const filteredUsers = users.filter(u => {
    const search = userSearch.toLowerCase();
    return (
      u.firstName.toLowerCase().includes(search) ||
      u.lastName.toLowerCase().includes(search) ||
      u.email.toLowerCase().includes(search) ||
      u.role.toLowerCase().includes(search)
    );
  });

  // Filters Audit Logs
  const filteredLogs = auditLogs.filter(log => {
    const matchesSearch = 
      log.userName.toLowerCase().includes(logSearch.toLowerCase()) ||
      log.details.toLowerCase().includes(logSearch.toLowerCase()) ||
      log.action.toLowerCase().includes(logSearch.toLowerCase());
    
    const matchesFilter = logActionFilter === 'ALL' || log.action === logActionFilter;

    return matchesSearch && matchesFilter;
  });

  // Get distinct log actions for filtering dropdown
  const logActions = ['ALL', ...Array.from(new Set(auditLogs.map(l => l.action)))];

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Top Admin Navigation Header */}
      <header className="bg-slate-900 text-white shadow-md border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-emerald-500 text-slate-900 font-bold p-1 rounded-md text-sm w-7 h-7 flex items-center justify-center">
              AD
            </div>
            <div>
              <h1 className="font-sans font-bold text-lg tracking-tight flex items-center gap-1.5 text-slate-100">
                Administration Console
              </h1>
              <p className="text-xs text-slate-400">Security & Operational Overlord Overview</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <ThemeToggle className="bg-slate-800 border-slate-700 hover:bg-slate-750 text-slate-300 dark:bg-slate-800 dark:border-slate-700 dark:hover:bg-slate-750 dark:text-slate-300" />
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-emerald-400">ADMINISTRATOR</p>
              <p className="text-xs text-slate-300">{currentUser.firstName} {currentUser.lastName}</p>
            </div>
            <button
              onClick={onLogout}
              className="px-3.5 py-1.5 border border-slate-700 hover:bg-slate-800 rounded-xl text-xs font-medium transition text-slate-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Grid Interface */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col md:flex-row gap-8">
        {/* Sidebar Tabs */}
        <aside className="w-full md:w-64 shrink-0">
          <div className="bg-white rounded-2xl border border-gray-150 p-3 space-y-1">
            <p className="px-3 py-2 text-xxs font-bold uppercase tracking-wider text-gray-400">Modules</p>
            
            <button
              onClick={() => { setActiveTab('users'); setGeneratedTempPassword(null); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === 'users' ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>User Accounts</span>
            </button>

            <button
              onClick={() => setActiveTab('oversight')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === 'oversight' ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>System Oversight</span>
            </button>

            <button
              onClick={() => setActiveTab('categories')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === 'categories' ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <FolderPlus className="w-4 h-4" />
              <span>Split Categories</span>
            </button>

            <button
              onClick={() => setActiveTab('logs')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === 'logs' ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>System Audit Logs</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === 'settings' ? 'bg-emerald-50 text-emerald-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Global Settings</span>
            </button>
          </div>
        </aside>

        {/* Content Panel */}
        <main className="flex-1 min-w-0">
          <div className="bg-white rounded-2xl border border-gray-150 p-6 min-h-[500px]">
            {/* ========================================================= */}
            {/* TAB: USER MANAGEMENT */}
            {/* ========================================================= */}
            {activeTab === 'users' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-xl font-bold font-sans text-gray-900">User Directory</h2>
                    <p className="text-sm text-gray-500">Create, configure, enable, disable, or reset passwords for system users.</p>
                  </div>
                  
                  {!isCreatingUser && !editingUser && (
                    <button
                      onClick={() => setIsCreatingUser(true)}
                      className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-xs transition shrink-0"
                    >
                      <UserPlus className="w-4 h-4" />
                      Create User account
                    </button>
                  )}
                </div>

                {/* Password display banner from resets */}
                {generatedTempPassword && (
                  <motion.div
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3"
                  >
                    <div className="bg-amber-100 p-2 rounded-lg text-amber-800">
                      <Key className="w-4 h-4" />
                    </div>
                    <div className="flex-1 text-sm text-amber-950">
                      <p className="font-bold">Temporary Password Generated</p>
                      <p className="text-xs text-amber-800 mt-0.5">Provide this credential to the user. They will be forced to change it upon their next sign-in.</p>
                      <div className="flex items-center gap-2 mt-2 bg-white/70 border border-amber-200 p-2 rounded-lg w-fit">
                        <span className="font-mono font-bold tracking-wider text-amber-900 select-all">{generatedTempPassword.pass}</span>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(generatedTempPassword.pass);
                            showNotification('Password copied to clipboard', 'success');
                          }}
                          className="hover:text-emerald-700 p-1 transition"
                          title="Copy to clipboard"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <button onClick={() => setGeneratedTempPassword(null)} className="text-amber-500 hover:text-amber-700 text-xs font-semibold">Dismiss</button>
                  </motion.div>
                )}

                {/* VIEW: CREATE USER FORM */}
                {isCreatingUser && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="border border-gray-150 rounded-2xl p-5 mb-8 bg-gray-50/50"
                  >
                    <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                      <UserPlus className="w-4.5 h-4.5 text-emerald-600" /> New Account Information
                    </h3>
                    <form onSubmit={handleCreateUser} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">First Name</label>
                          <input
                            type="text"
                            required
                            value={firstName}
                            onChange={e => setFirstName(e.target.value)}
                            placeholder="John"
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">Last Name</label>
                          <input
                            type="text"
                            required
                            value={lastName}
                            onChange={e => setLastName(e.target.value)}
                            placeholder="Doe"
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">Email Address (Username)</label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="john.doe@splitwise.com"
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">Temporary Password</label>
                          <div className="mt-1 flex gap-2">
                            <input
                              type="text"
                              required
                              value={tempPassword}
                              onChange={e => setTempPassword(e.target.value)}
                              placeholder="temporary123"
                              className="block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => setTempPassword('temp' + Math.floor(1000 + Math.random() * 9000))}
                              className="px-3 border border-gray-200 bg-white hover:bg-gray-50 text-gray-600 rounded-xl text-xs font-medium shrink-0 transition"
                            >
                              Auto
                            </button>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">User Authorization Role</label>
                        <div className="flex gap-4">
                          <label className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                              type="radio"
                              name="role"
                              checked={userRole === 'USER'}
                              onChange={() => setUserRole('USER')}
                              className="text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>Standard <strong>USER</strong> (Split, Settle, Manage Expense)</span>
                          </label>
                          <label className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                              type="radio"
                              name="role"
                              checked={userRole === 'ADMIN'}
                              onChange={() => setUserRole('ADMIN')}
                              className="text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>Administrator <strong>ADMIN</strong> (Access Controls, Audit Logs)</span>
                          </label>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-150">
                        <button
                          type="button"
                          onClick={() => setIsCreatingUser(false)}
                          className="px-4 py-2 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 rounded-xl text-sm font-semibold transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition shadow-xs"
                        >
                          Save Account
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}

                {/* VIEW: EDIT USER FORM */}
                {editingUser && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="border border-gray-150 rounded-2xl p-5 mb-8 bg-gray-50/50"
                  >
                    <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                      <Edit2 className="w-4.5 h-4.5 text-emerald-600" /> Edit Profile Details
                    </h3>
                    <form onSubmit={handleEditUser} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">First Name</label>
                          <input
                            type="text"
                            required
                            value={editFirstName}
                            onChange={e => setEditFirstName(e.target.value)}
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">Last Name</label>
                          <input
                            type="text"
                            required
                            value={editLastName}
                            onChange={e => setEditLastName(e.target.value)}
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase">Email Address (Username)</label>
                        <input
                          type="email"
                          required
                          value={editEmail}
                          onChange={e => setEditEmail(e.target.value)}
                          className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </div>

                      <div className="p-3 bg-gray-100 border border-gray-200 rounded-xl text-xs text-gray-500">
                        Roles and credentials must be edited from their respective direct controls on the dashboard card list. Accounts cannot be deleted; utilize the <strong>Enable/Disable</strong> toggles.
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-150">
                        <button
                          type="button"
                          onClick={() => setEditingUser(null)}
                          className="px-4 py-2 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 rounded-xl text-sm font-semibold transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition shadow-xs"
                        >
                          Save Changes
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}

                {/* SEARCH BAR */}
                <div className="relative mb-5">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Search className="h-4 w-4" />
                  </div>
                  <input
                    type="text"
                    placeholder="Search accounts by name, email, or authorization level..."
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    className="block w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                {/* USERS TABLE */}
                <div className="overflow-x-auto border border-gray-150 rounded-xl">
                  <table className="min-w-full divide-y divide-gray-150 text-left text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3.5 font-semibold text-gray-600">User Identity</th>
                        <th className="px-4 py-3.5 font-semibold text-gray-600">Authorization</th>
                        <th className="px-4 py-3.5 font-semibold text-gray-600">Status</th>
                        <th className="px-4 py-3.5 font-semibold text-gray-600">Password Flow</th>
                        <th className="px-4 py-3.5 font-semibold text-gray-600 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 bg-white">
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                            No user records found matching the search filters.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map(user => (
                          <tr key={user.id} className="hover:bg-gray-50/50">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                {user.profilePicture ? (
                                  <img
                                    src={user.profilePicture}
                                    alt={user.firstName}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-full object-cover border border-gray-200"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
                                    {user.firstName[0]}
                                  </div>
                                )}
                                <div>
                                  <p className="font-semibold text-gray-900 leading-tight">
                                    {user.firstName} {user.lastName}
                                  </p>
                                  <p className="text-xs text-gray-400 font-mono mt-0.5">{user.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                user.role === 'ADMIN' ? 'bg-slate-100 text-slate-800 border border-slate-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}>
                                {user.role}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                user.status === 'ENABLED' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                              }`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${user.status === 'ENABLED' ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
                                {user.status}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {user.forcePasswordChange ? (
                                <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                                  <Key className="w-3.5 h-3.5" /> Temporary (Forced)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                                  <Check className="w-3.5 h-3.5" /> Permanent Set
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => {
                                    setEditingUser(user);
                                    setEditFirstName(user.firstName);
                                    setEditLastName(user.lastName);
                                    setEditEmail(user.email);
                                    setGeneratedTempPassword(null);
                                    setIsCreatingUser(false);
                                  }}
                                  className="p-1.5 text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition"
                                  title="Edit profile details"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                
                                <button
                                  onClick={() => resetUserPassword(user)}
                                  className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition"
                                  title="Generate new temporary password"
                                >
                                  <Key className="w-4 h-4" />
                                </button>

                                <button
                                  onClick={() => toggleUserStatus(user)}
                                  disabled={user.id === currentUser.id}
                                  className={`p-1.5 rounded-lg transition ${
                                    user.id === currentUser.id 
                                      ? 'text-gray-200 cursor-not-allowed' 
                                      : user.status === 'ENABLED' 
                                        ? 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700' 
                                        : 'text-rose-600 hover:bg-rose-50 hover:text-rose-700'
                                  }`}
                                  title={user.status === 'ENABLED' ? 'Disable Account' : 'Enable Account'}
                                >
                                  {user.status === 'ENABLED' ? <ToggleRight className="w-5 h-5" /> : <ToggleLeft className="w-5 h-5" />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB: SYSTEM OVERSIGHT */}
            {/* ========================================================= */}
            {activeTab === 'oversight' && (
              <div>
                <h2 className="text-xl font-bold font-sans text-gray-900 mb-2">Global System Oversight</h2>
                <p className="text-sm text-gray-500 mb-6">Read-only structural oversight of all financial groups and expenses logged in Hisab Kr Jaldi.</p>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* Groups Oversight */}
                  <div>
                    <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Users className="w-4.5 h-4.5 text-indigo-600" /> Active Groups ({groups.length})
                    </h3>
                    <div className="space-y-3 max-h-[450px] overflow-y-auto pr-2">
                      {groups.length === 0 ? (
                        <p className="text-sm text-gray-500 italic p-4 border border-dashed border-gray-200 rounded-xl text-center bg-gray-50">No groups registered.</p>
                      ) : (
                        groups.map(g => (
                          <div key={g.id} className="p-4 border border-gray-150 rounded-xl bg-white hover:border-indigo-200 transition">
                            <div className="flex justify-between items-start gap-2">
                              <h4 className="font-semibold text-gray-900">{g.name}</h4>
                              <span className="text-xxs font-mono bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded">ID: {g.id}</span>
                            </div>
                            <p className="text-xs text-gray-500 mt-1 leading-relaxed">{g.description}</p>
                            
                            <div className="mt-3 flex items-center gap-1">
                              <span className="text-xxs font-bold text-gray-400 uppercase shrink-0">Members:</span>
                              <div className="flex flex-wrap gap-1.5">
                                {g.members.map(mid => {
                                  const mObj = users.find(u => u.id === mid);
                                  return (
                                    <span key={mid} className="text-xxs font-medium bg-gray-100 text-gray-700 px-2 py-0.5 rounded-sm">
                                      {mObj ? `${mObj.firstName} ${mObj.lastName[0]}.` : 'Unknown'}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Expenses Oversight */}
                  <div>
                    <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Layers className="w-4.5 h-4.5 text-indigo-600" /> System-wide Expenses ({expenses.length})
                    </h3>
                    <div className="space-y-3 max-h-[450px] overflow-y-auto pr-2">
                      {expenses.length === 0 ? (
                        <p className="text-sm text-gray-500 italic p-4 border border-dashed border-gray-200 rounded-xl text-center bg-gray-50">No expenses recorded.</p>
                      ) : (
                        expenses.map(e => {
                          const grp = groups.find(g => g.id === e.groupId);
                          const payer = users.find(u => u.id === e.paidBy);
                          return (
                            <div key={e.id} className="p-4 border border-gray-150 rounded-xl bg-white hover:border-emerald-200 transition text-sm">
                              <div className="flex justify-between items-start gap-2">
                                <div>
                                  <h4 className="font-bold text-gray-900 leading-tight">{e.description}</h4>
                                  <p className="text-xxs text-gray-400 font-mono mt-0.5">Group: {grp ? grp.name : 'Unknown'}</p>
                                </div>
                                <span className="font-bold text-emerald-600 font-mono text-base">{cs}{e.amount.toFixed(2)}</span>
                              </div>
                              
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 pt-2.5 border-t border-gray-100 text-xs text-gray-500">
                                <div>Paid By: <strong className="text-gray-700">{payer ? `${payer.firstName} ${payer.lastName}` : 'Unknown'}</strong></div>
                                <div>Category: <strong className="text-gray-700">{e.category}</strong></div>
                                <div>Date: <span className="font-mono">{e.date}</span></div>
                                <div>Split System: <span className="font-semibold text-emerald-700 font-mono text-xxs bg-emerald-50 border border-emerald-100 px-1.5 py-0.5 rounded">{e.splitType}</span></div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB: CATEGORY MANAGEMENT */}
            {/* ========================================================= */}
            {activeTab === 'categories' && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-xl font-bold font-sans text-gray-900">Custom Split Categories</h2>
                    <p className="text-sm text-gray-500">Organize and tag transactions for clean breakdown reports.</p>
                  </div>

                  {!isCreatingCategory && (
                    <button
                      onClick={() => setIsCreatingCategory(true)}
                      className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-xs transition shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      Add Custom Category
                    </button>
                  )}
                </div>

                {isCreatingCategory && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="border border-gray-150 rounded-2xl p-5 mb-8 bg-gray-50/50"
                  >
                    <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                      <FolderPlus className="w-4.5 h-4.5 text-emerald-600" /> New Category Details
                    </h3>
                    <form onSubmit={handleCreateCategory} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase">Category Name</label>
                          <input
                            type="text"
                            required
                            value={newCatName}
                            onChange={e => setNewCatName(e.target.value)}
                            placeholder="e.g. Subscriptions"
                            className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase mb-1">Select Icon Symbol</label>
                          <div className="grid grid-cols-6 gap-2 p-1.5 bg-white border border-gray-200 rounded-xl">
                            {['Utensils', 'Plane', 'Zap', 'Home', 'Film', 'ShoppingBag', 'Coffee', 'Heart', 'Activity', 'Car', 'Gift', 'MoreHorizontal'].map(ico => (
                              <button
                                key={ico}
                                type="button"
                                onClick={() => setNewCatIcon(ico)}
                                className={`p-2 rounded-lg flex items-center justify-center transition border ${
                                  newCatIcon === ico ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-transparent text-gray-500 hover:bg-gray-50'
                                }`}
                              >
                                <LucideIconSelector name={ico} className="w-4.5 h-4.5" />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase mb-1.5">Color theme pairing</label>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { class: 'bg-emerald-50 text-emerald-600', name: 'Emerald' },
                            { class: 'bg-blue-50 text-blue-600', name: 'Blue' },
                            { class: 'bg-amber-50 text-amber-600', name: 'Amber' },
                            { class: 'bg-indigo-50 text-indigo-600', name: 'Indigo' },
                            { class: 'bg-purple-50 text-purple-600', name: 'Purple' },
                            { class: 'bg-rose-50 text-rose-600', name: 'Rose' },
                            { class: 'bg-gray-100 text-gray-700', name: 'Gray' }
                          ].map(colorTheme => (
                            <button
                              key={colorTheme.class}
                              type="button"
                              onClick={() => setNewCatColor(colorTheme.class)}
                              className={`px-3 py-1.5 rounded-full text-xs font-medium border flex items-center gap-1.5 transition ${colorTheme.class} ${
                                newCatColor === colorTheme.class ? 'border-gray-900 ring-2 ring-gray-900/10' : 'border-gray-200'
                              }`}
                            >
                              <span className="w-2 h-2 rounded-full currentColor bg-current"></span>
                              {colorTheme.name}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-150">
                        <button
                          type="button"
                          onClick={() => setIsCreatingCategory(false)}
                          className="px-4 py-2 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 rounded-xl text-sm font-semibold transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition shadow-xs"
                        >
                          Create Category
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {categories.map(cat => (
                    <div key={cat.id} className="p-4 rounded-2xl border border-gray-150 bg-white flex flex-col items-center justify-center text-center">
                      <div className={`p-3 rounded-2xl mb-3 ${cat.color}`}>
                        <LucideIconSelector name={cat.icon} className="w-6 h-6" />
                      </div>
                      <h4 className="font-bold text-gray-900 text-sm leading-tight">{cat.name}</h4>
                      <p className="text-xxs text-gray-400 font-mono mt-1">ID: {cat.id}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB: AUDIT LOGS */}
            {/* ========================================================= */}
            {activeTab === 'logs' && (
              <div>
                <h2 className="text-xl font-bold font-sans text-gray-900 mb-2">Security Audit Trails</h2>
                <p className="text-sm text-gray-500 mb-5">Full chronological ledger of administrator and user security events recorded inside the system.</p>

                {/* LOG FILTERS */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
                  <div className="relative col-span-1 sm:col-span-2">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <Search className="h-4 w-4" />
                    </div>
                    <input
                      type="text"
                      placeholder="Search audits by operator name or description detail..."
                      value={logSearch}
                      onChange={e => setLogSearch(e.target.value)}
                      className="block w-full pl-9 pr-4 py-2 border border-gray-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>

                  <div>
                    <select
                      value={logActionFilter}
                      onChange={e => setLogActionFilter(e.target.value)}
                      className="block w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-gray-700 bg-white"
                    >
                      {logActions.map(act => (
                        <option key={act} value={act}>{act === 'ALL' ? 'All Event Types' : act}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* AUDIT LOG LIST */}
                <div className="overflow-x-auto border border-gray-150 rounded-xl">
                  <table className="min-w-full divide-y divide-gray-150 text-left text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 font-semibold text-gray-600">Timestamp</th>
                        <th className="px-4 py-3 font-semibold text-gray-600">Event Action</th>
                        <th className="px-4 py-3 font-semibold text-gray-600">Operator Identity</th>
                        <th className="px-4 py-3 font-semibold text-gray-600">Details Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 bg-white font-sans">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-gray-500">
                            No matching security events logged.
                          </td>
                        </tr>
                      ) : (
                        filteredLogs.map(log => (
                          <tr key={log.id} className="hover:bg-gray-50/50 text-xs">
                            <td className="px-4 py-3 text-gray-400 font-mono whitespace-nowrap">
                              {new Date(log.timestamp).toLocaleString()}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase border ${
                                log.action.includes('FAIL') || log.action.includes('DISABLED')
                                  ? 'bg-rose-50 text-rose-700 border-rose-100'
                                  : log.action.includes('CREATE') || log.action.includes('LOGIN')
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-100'
                              }`}>
                                {log.action}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-semibold text-gray-800">
                              {log.userName}
                              <p className="text-[10px] text-gray-400 font-mono font-normal mt-0.5">ID: {log.userId}</p>
                            </td>
                            <td className="px-4 py-3 text-gray-600 leading-relaxed max-w-sm">
                              {log.details}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB: GLOBAL SETTINGS */}
            {/* ========================================================= */}
            {activeTab === 'settings' && (
              <div>
                <h2 className="text-xl font-bold font-sans text-gray-900 mb-2">Global Settings</h2>
                <p className="text-sm text-gray-500 mb-6">Manage general system-wide configurations and rules.</p>

                <div className="space-y-6 max-w-xl">
                  {/* Currency Selection */}
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase">Default Settlement Currency</label>
                    <select
                      value={settings.defaultCurrency}
                      onChange={e => setSettings({ ...settings, defaultCurrency: e.target.value })}
                      className="mt-1.5 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 bg-white text-gray-800"
                    >
                      <option value="USD">USD ($) - United States Dollar</option>
                      <option value="EUR">EUR (€) - Euro</option>
                      <option value="GBP">GBP (£) - British Pound Sterling</option>
                      <option value="CAD">CAD ($) - Canadian Dollar</option>
                      <option value="AUD">AUD ($) - Australian Dollar</option>
                      <option value="INR">INR (₹) - Indian Rupee</option>
                    </select>
                    <p className="text-xs text-gray-400 mt-1">Sets the currency symbol on charts, totals, and invoice reports.</p>
                  </div>

                  {/* Toggle: Invite controls */}
                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-gray-150 bg-gray-50/50">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">Allow User Invitations</h4>
                      <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">Let standard users invite other existing registered accounts into their billing groups. Does not allow external user self-registration.</p>
                    </div>
                    <button
                      onClick={() => setSettings({ ...settings, allowUserInvites: !settings.allowUserInvites })}
                      className="text-gray-500 hover:text-emerald-600 transition shrink-0"
                    >
                      {settings.allowUserInvites ? <ToggleRight className="w-10 h-10 text-emerald-600" /> : <ToggleLeft className="w-10 h-10 text-gray-300" />}
                    </button>
                  </div>

                  {/* Toggle: Strict splits */}
                  <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-gray-150 bg-gray-50/50">
                    <div>
                      <h4 className="text-sm font-semibold text-gray-900">Enforce Strict Splits</h4>
                      <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">Require custom split types (exact amounts, percentages, shares) to precisely equate to 100% of the total amount before saving.</p>
                    </div>
                    <button
                      onClick={() => setSettings({ ...settings, enforceStrictSplits: !settings.enforceStrictSplits })}
                      className="text-gray-500 hover:text-emerald-600 transition shrink-0"
                    >
                      {settings.enforceStrictSplits ? <ToggleRight className="w-10 h-10 text-emerald-600" /> : <ToggleLeft className="w-10 h-10 text-gray-300" />}
                    </button>
                  </div>

                  {/* Database Maintenance panel */}
                  <div className="p-4 rounded-xl border border-rose-100 bg-rose-50/20 space-y-3">
                    <div>
                      <h4 className="text-sm font-semibold text-rose-900 flex items-center gap-1.5">
                        <Trash2 className="w-4 h-4 text-rose-600" /> Wiping & Reset Data
                      </h4>
                      <p className="text-xs text-rose-700/80 mt-0.5 leading-relaxed">
                        Reset SQLite Database & LocalStorage. Removes all custom groups, recorded transactions, settlements, and registered accounts. Keeps only the default Administrator account (admin@splitwise.com).
                      </p>
                    </div>
                    <button
                      onClick={handlePurgeAllData}
                      className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Wipe Database & Seed Admin
                    </button>
                  </div>

                  <div className="pt-4 border-t border-gray-150 flex justify-end">
                    <button
                      onClick={handleSaveSettings}
                      className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold shadow-xs transition"
                    >
                      <Save className="w-4.5 h-4.5" />
                      Save Application Settings
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
