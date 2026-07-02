import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Mail, Lock, Eye, EyeOff, ShieldAlert, KeyRound, Key, RefreshCw, UserCheck } from 'lucide-react';
import { db } from '../db';
import { User } from '../types';
import { useNotification } from './Notification';
import { ThemeToggle } from './ThemeContext';

interface LoginProps {
  onLoginSuccess: (user: User) => void;
}

export const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  const { showNotification } = useNotification();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // For first-login force password change workflow
  const [forceChangeUser, setForceChangeUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      showNotification('Please fill in all fields', 'error');
      return;
    }

    setLoading(true);

    // Simulate small latency for realistic auth check
    setTimeout(() => {
      const user = db.getUserByEmail(email);

      if (!user) {
        showNotification('Invalid email or password', 'error');
        setLoading(false);
        return;
      }

      if (user.status === 'DISABLED') {
        showNotification('Your account has been disabled. Please contact the administrator.', 'error');
        db.logAction(user.id, `${user.firstName} ${user.lastName}`, 'LOGIN_FAILED', 'Attempted login to disabled account.');
        setLoading(false);
        return;
      }

      if (user.passwordHash !== password) {
        showNotification('Invalid email or password', 'error');
        db.logAction(user.id, `${user.firstName} ${user.lastName}`, 'LOGIN_FAILED', 'Incorrect password entered.');
        setLoading(false);
        return;
      }

      // Valid credentials. Check first-login workflow
      if (user.forcePasswordChange) {
        showNotification('First login detected. You must change your temporary password.', 'info');
        setForceChangeUser(user);
        setLoading(false);
        db.logAction(user.id, `${user.firstName} ${user.lastName}`, 'FORCE_PASSWORD_TRIGGERED', 'Forced password change screen loaded.');
        return;
      }

      // Successful login
      db.logAction(user.id, `${user.firstName} ${user.lastName}`, 'USER_LOGIN', 'User successfully logged into the system.');
      showNotification(`Welcome back, ${user.firstName}!`, 'success');
      onLoginSuccess(user);
      setLoading(false);
    }, 600);
  };

  const handleForcePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!forceChangeUser) return;

    if (!newPassword || !confirmPassword) {
      showNotification('Please complete all password fields', 'error');
      return;
    }

    if (newPassword.length < 6) {
      showNotification('Password must be at least 6 characters long', 'error');
      return;
    }

    if (newPassword === forceChangeUser.passwordHash) {
      showNotification('New password cannot be the same as your temporary password', 'error');
      return;
    }

    if (newPassword !== confirmPassword) {
      showNotification('Passwords do not match', 'error');
      return;
    }

    // Update password in local DB
    const allUsers = db.getUsers();
    const updatedUsers = allUsers.map(u => {
      if (u.id === forceChangeUser.id) {
        return {
          ...u,
          passwordHash: newPassword,
          forcePasswordChange: false,
        };
      }
      return u;
    });

    db.saveUsers(updatedUsers);

    // Create updated log
    const updatedUser = updatedUsers.find(u => u.id === forceChangeUser.id)!;
    db.logAction(updatedUser.id, `${updatedUser.firstName} ${updatedUser.lastName}`, 'PASSWORD_CHANGED_FIRST_LOGIN', 'Changed password from temporary to permanent.');

    showNotification('Password updated successfully. Logging you in...', 'success');
    
    setTimeout(() => {
      onLoginSuccess(updatedUser);
    }, 800);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="absolute top-4 right-4 z-50">
        <ThemeToggle />
      </div>
      <div className="absolute top-4 left-4 flex items-center gap-2 pointer-events-none">
        <div className="bg-emerald-600 text-white p-1.5 rounded-lg flex items-center justify-center font-bold tracking-tighter text-lg w-9 h-9">
          H
        </div>
        <span className="font-sans font-semibold tracking-tight text-gray-800 dark:text-slate-200">Hisab Kr Jaldi</span>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div className="h-12 w-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-sm">
            {forceChangeUser ? <KeyRound className="w-6 h-6" /> : <Lock className="w-5 h-5" />}
          </div>
        </div>
        <h2 className="mt-4 text-center text-3xl font-bold tracking-tight text-gray-900 dark:text-white font-sans">
          {forceChangeUser ? 'Secure Password Change' : 'Sign in to Hisab Kr Jaldi'}
        </h2>
        <p className="mt-2 text-center text-sm text-gray-500 dark:text-slate-400 max-w-sm mx-auto">
          {forceChangeUser
            ? 'Your administrator requires you to change your temporary password before accessing your account details.'
            : 'Access your account with your administrator-assigned credentials.'}
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="bg-white dark:bg-slate-900 py-8 px-4 shadow-sm border border-gray-150 dark:border-slate-800 rounded-2xl sm:px-10"
        >
          {!forceChangeUser ? (
            // --- LOGIN FORM ---
            <form className="space-y-6" onSubmit={handleLogin} id="login-form">
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-slate-300">
                  Email address
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Mail className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="block w-full pl-10 pr-3 py-2.5 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white bg-white dark:bg-slate-950 placeholder-gray-400 dark:placeholder-slate-600 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 sm:text-sm"
                    placeholder="you@splitwise.com"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-slate-300">
                  Password
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Lock className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="block w-full pl-10 pr-10 py-2.5 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white bg-white dark:bg-slate-950 placeholder-gray-400 dark:placeholder-slate-600 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 sm:text-sm"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 transition"
                  >
                    {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={loading}
                  id="btn-login"
                  className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-xl shadow-xs text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:opacity-50 transition duration-150 cursor-pointer"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="animate-spin w-4 h-4" /> Authenticating...
                    </span>
                  ) : (
                    'Sign In'
                  )}
                </button>
              </div>

              {/* Secure system notice */}
              <div className="rounded-xl bg-gray-50 dark:bg-slate-950 border border-gray-150 dark:border-slate-800 p-3 mt-4">
                <div className="flex gap-2">
                  <UserCheck className="h-4 w-4 text-gray-400 dark:text-slate-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-gray-500 dark:text-slate-400 leading-relaxed">
                    Account registrations are prohibited. If you are a new user, please contact your <strong className="text-gray-700 dark:text-slate-200">Administrator</strong> to create your credentials.
                  </p>
                </div>
              </div>
            </form>
          ) : (
            // --- FORCED PASSWORD CHANGE FORM ---
            <form className="space-y-6" onSubmit={handleForcePasswordChange} id="force-password-form">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <strong>Attention:</strong> You are currently logged in with a <strong>temporary password</strong>. To safeguard your finances and groups, you must set a permanent secure password.
              </div>

              <div>
                <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 dark:text-slate-300">
                  New Secure Password
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Key className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="newPassword"
                    name="newPassword"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="block w-full pl-10 pr-10 py-2.5 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white bg-white dark:bg-slate-950 placeholder-gray-400 dark:placeholder-slate-600 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 sm:text-sm"
                    placeholder="At least 6 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 transition"
                  >
                    {showNewPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 dark:text-slate-300">
                  Confirm New Password
                </label>
                <div className="mt-1 relative rounded-md shadow-xs">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <KeyRound className="h-4.5 w-4.5" />
                  </div>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="block w-full pl-10 pr-10 py-2.5 border border-gray-200 dark:border-slate-800 rounded-xl text-gray-900 dark:text-white bg-white dark:bg-slate-950 placeholder-gray-400 dark:placeholder-slate-600 focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 sm:text-sm"
                    placeholder="Confirm secure password"
                  />
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  id="btn-save-password"
                  className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-xl shadow-xs text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition duration-150 cursor-pointer"
                >
                  Change Password & Log In
                </button>
                <button
                  type="button"
                  onClick={() => setForceChangeUser(null)}
                  className="mt-3 w-full flex justify-center py-2 px-4 border border-gray-200 dark:border-slate-800 rounded-xl text-sm font-medium text-gray-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-gray-50 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel & Go Back
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>

    </div>
  );
};
