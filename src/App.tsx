/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Shield, UserCheck, AlertCircle, RefreshCw, KeyRound, ArrowRight } from 'lucide-react';
import { NotificationProvider, useNotification } from './components/Notification';
import { Login } from './components/Login';
import { AdminPanel } from './components/AdminPanel';
import { UserDashboard } from './components/UserDashboard';
import { User } from './types';
import { db } from './db';
import { ThemeProvider } from './components/ThemeContext';

function AppContent() {
  const { showNotification } = useNotification();
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  // Sync session with local storage to keep logged in on hot reloads
  useEffect(() => {
    const cachedId = localStorage.getItem('splitwise_current_user_id');
    if (cachedId) {
      const u = db.getUserById(cachedId);
      if (u) {
        if (u.status === 'DISABLED') {
          localStorage.removeItem('splitwise_current_user_id');
          showNotification('Session terminated: Your account has been disabled.', 'error');
        } else {
          setCurrentUser(u);
        }
      }
    }
  }, []);

  // Set up background server synchronization on mount
  useEffect(() => {
    // Sync immediately on boot
    db.syncWithServer();

    // Poll the home server every 6 seconds
    const interval = setInterval(() => {
      db.syncWithServer();
    }, 6000);

    return () => clearInterval(interval);
  }, []);

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    localStorage.setItem('splitwise_current_user_id', user.id);
  };

  const handleLogout = () => {
    if (currentUser) {
      db.logAction(
        currentUser.id,
        `${currentUser.firstName} ${currentUser.lastName}`,
        'USER_LOGOUT',
        'User manually signed out of their session.'
      );
    }
    setCurrentUser(null);
    localStorage.removeItem('splitwise_current_user_id');
    showNotification('Logged out successfully', 'info');
  };

  // Helper to switch personas instantly (perfect for demonstration)
  const switchPersona = (email: string) => {
    const target = db.getUserByEmail(email);
    if (!target) return;

    if (target.status === 'DISABLED') {
      showNotification(`Cannot login as ${target.firstName}: Account is disabled.`, 'error');
      return;
    }

    setCurrentUser(target);
    localStorage.setItem('splitwise_current_user_id', target.id);
    showNotification(`Switched session to: ${target.firstName} (${target.role})`, 'success');
  };

  return (
    <div className="relative min-h-screen font-sans antialiased text-gray-800 dark:text-slate-200 bg-gray-50 dark:bg-slate-950 transition-colors duration-200">
      {/* Route Renderers */}
      <AnimatePresence mode="wait">
        {currentUser === null ? (
          <motion.div
            key="login-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full"
          >
            <Login onLoginSuccess={handleLoginSuccess} />
          </motion.div>
        ) : currentUser.role === 'ADMIN' ? (
          <motion.div
            key="admin-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full"
          >
            <AdminPanel currentUser={currentUser} onLogout={handleLogout} />
          </motion.div>
        ) : (
          <motion.div
            key="user-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="w-full"
          >
            <UserDashboard 
              currentUser={currentUser} 
              onLogout={handleLogout} 
              onProfileUpdate={(updated) => setCurrentUser(updated)} 
            />
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <NotificationProvider>
        <AppContent />
      </NotificationProvider>
    </ThemeProvider>
  );
}
