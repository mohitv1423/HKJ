import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, DollarSign, PieChart, User as UserIcon, Plus, ChevronRight, CheckCircle, ArrowRightLeft,
  ArrowUpRight, ArrowDownRight, TrendingUp, TrendingDown, Clock, ShieldAlert, Image, Save, KeyRound,
  Inbox, Settings, FileText, Check, MoreHorizontal, X
} from 'lucide-react';
import { User, Group, Expense, Settlement, MemberBalance, Category } from '../types';
import { db } from '../db';
import { useNotification } from './Notification';
import { GroupDetail } from './GroupDetail';
import { LucideIconSelector } from './AdminPanel';
import { ThemeToggle } from './ThemeContext';

interface UserDashboardProps {
  currentUser: User;
  onLogout: () => void;
  onProfileUpdate: (updatedUser: User) => void;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({ currentUser, onLogout, onProfileUpdate }) => {
  const { showNotification } = useNotification();
  const [activeTab, setActiveTab] = useState<'overview' | 'groups' | 'reports' | 'profile'>('overview');
  const cs = db.getCurrencySymbol();
  
  // Database States
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  // Navigation: Opened Group details
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  // Computed States
  const [globalNetBalance, setGlobalNetBalance] = useState(0);
  const [totalYouAreOwed, setTotalYouAreOwed] = useState(0);
  const [totalYouOwe, setTotalYouOwe] = useState(0);
  const [individualBalances, setIndividualBalances] = useState<{ userId: string; firstName: string; lastName: string; email: string; profilePicture?: string; net: number }[]>([]);
  const [recentActivities, setRecentActivities] = useState<{ id: string; description: string; date: string; amount: number; type: 'EXPENSE' | 'SETTLEMENT' }[]>([]);

  // Form states - Create Group
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<Record<string, boolean>>({ [currentUser.id]: true });

  // Form states - Profile Update
  const [profFirstName, setProfFirstName] = useState(currentUser.firstName);
  const [profLastName, setProfLastName] = useState(currentUser.lastName);
  const [profPic, setProfPic] = useState(currentUser.profilePicture || '');

  // Form states - Profile Password change
  const [currPassword, setCurrPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Settle Up Modal Shortcut
  const [isQuickSettling, setIsQuickSettling] = useState(false);
  const [quickSettleUserId, setQuickSettleUserId] = useState('');
  const [quickSettleAmount, setQuickSettleAmount] = useState('');

  // Report filters and computed options
  const [reportPeriodType, setReportPeriodType] = useState<'all' | 'monthly' | 'yearly'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(''); // e.g. "2026-06"
  const [selectedYear, setSelectedYear] = useState<string>(''); // e.g. "2026"

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    expenses.forEach(e => {
      if (e.date && e.date.length >= 7) {
        months.add(e.date.substring(0, 7));
      }
    });
    return Array.from(months).sort().reverse();
  }, [expenses]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    expenses.forEach(e => {
      if (e.date && e.date.length >= 4) {
        years.add(e.date.substring(0, 4));
      }
    });
    return Array.from(years).sort().reverse();
  }, [expenses]);

  const activeMonth = selectedMonth || (availableMonths.length > 0 ? availableMonths[0] : '');
  const activeYear = selectedYear || (availableYears.length > 0 ? availableYears[0] : '');

  // Reload database states
  const reloadDashboardData = () => {
    const usrs = db.getUsers();
    setAllUsers(usrs);

    const grps = db.getGroups().filter(g => g.members.includes(currentUser.id));
    setGroups(grps);

    const exps = db.getExpenses();
    setExpenses(exps);

    const setts = db.getSettlements();
    setSettlements(setts);

    const cats = db.getCategories();
    setCategories(cats);

    // Run balance engine across all groups for current user
    computeGlobalBalances(currentUser.id, grps, exps, setts, usrs);
  };

  useEffect(() => {
    reloadDashboardData();

    // Subscribe to server-side background sync updates
    const unsubscribe = db.subscribe(() => {
      reloadDashboardData();
    });
    return unsubscribe;
  }, [currentUser.id]);

  // Global balance math engine
  const computeGlobalBalances = (userId: string, userGrps: Group[], allExps: Expense[], allSetts: Settlement[], allUsrs: User[]) => {
    const peerNet: Record<string, number> = {};

    // Get group-by-group splits
    userGrps.forEach(g => {
      const gExps = allExps.filter(e => e.groupId === g.id);
      const gSetts = allSetts.filter(s => s.groupId === g.id);

      // Loop over expenses
      gExps.forEach(exp => {
        // Did current user pay?
        if (exp.paidBy === userId) {
          // Add others' split shares to current user's credit
          exp.splits.forEach(split => {
            if (split.userId !== userId && g.members.includes(split.userId)) {
              peerNet[split.userId] = (peerNet[split.userId] || 0) + split.amount;
            }
          });
        } else {
          // Someone else paid. Did current user owe?
          const userSplit = exp.splits.find(s => s.userId === userId);
          if (userSplit && g.members.includes(exp.paidBy)) {
            peerNet[exp.paidBy] = (peerNet[exp.paidBy] || 0) - userSplit.amount;
          }
        }
      });

      // Loop over settlements
      gSetts.forEach(sett => {
        if (sett.fromUserId === userId && g.members.includes(sett.toUserId)) {
          // Current user sent money (lowers debt)
          peerNet[sett.toUserId] = (peerNet[sett.toUserId] || 0) + sett.amount;
        } else if (sett.toUserId === userId && g.members.includes(sett.fromUserId)) {
          // Current user received money (lowers what other owes)
          peerNet[sett.fromUserId] = (peerNet[sett.fromUserId] || 0) - sett.amount;
        }
      });
    });

    // Compute aggregations
    let sumOwed = 0;
    let sumOwe = 0;
    const balancesList: typeof individualBalances = [];

    Object.keys(peerNet).forEach(pId => {
      const netVal = Number(peerNet[pId].toFixed(2));
      if (Math.abs(netVal) < 0.01) return; // skip settled

      if (netVal > 0) {
        sumOwed += netVal;
      } else {
        sumOwe += Math.abs(netVal);
      }

      const pUser = allUsrs.find(u => u.id === pId);
      if (pUser) {
        balancesList.push({
          userId: pId,
          firstName: pUser.firstName,
          lastName: pUser.lastName,
          email: pUser.email,
          profilePicture: pUser.profilePicture,
          net: netVal,
        });
      }
    });

    setGlobalNetBalance(Number((sumOwed - sumOwe).toFixed(2)));
    setTotalYouAreOwed(Number(sumOwed.toFixed(2)));
    setTotalYouOwe(Number(sumOwe.toFixed(2)));
    setIndividualBalances(balancesList.sort((a, b) => b.net - a.net));

    // Gather Recent activities (Expenses & settlements involving current user's groups)
    const activeGroupIds = userGrps.map(g => g.id);
    const relatedExpenses = allExps.filter(e => activeGroupIds.includes(e.groupId)).map(e => ({
      id: e.id,
      description: `Expense added: "${e.description}" by ${allUsrs.find(u => u.id === e.paidBy)?.firstName || 'Member'}`,
      date: e.createdAt || e.date,
      amount: e.amount,
      type: 'EXPENSE' as const
    }));

    const relatedSettlements = allSetts.filter(s => activeGroupIds.includes(s.groupId)).map(s => ({
      id: s.id,
      description: `${allUsrs.find(u => u.id === s.fromUserId)?.firstName || 'Member'} settled up with ${allUsrs.find(u => u.id === s.toUserId)?.firstName || 'Member'}`,
      date: s.createdAt || s.date,
      amount: s.amount,
      type: 'SETTLEMENT' as const
    }));

    const activityLedger = [...relatedExpenses, ...relatedSettlements]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);

    setRecentActivities(activityLedger);
  };

  // --- ACTION: CREATE GROUP ---
  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName) {
      showNotification('Please enter a group name', 'error');
      return;
    }

    const memberIds = Object.keys(selectedGroupMembers).filter(id => selectedGroupMembers[id]);
    if (memberIds.length < 2) {
      showNotification('A group must have at least 2 members (including yourself)', 'error');
      return;
    }

    const newGroup: Group = {
      id: 'g-' + Math.random().toString(36).substring(2, 11),
      name: newGroupName.trim(),
      description: newGroupDesc.trim(),
      createdBy: currentUser.id,
      members: memberIds,
      createdAt: new Date().toISOString(),
    };

    const updated = [...db.getGroups(), newGroup];
    db.saveGroups(updated);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'GROUP_CREATED',
      `Created shared bill group "${newGroup.name}" with ${memberIds.length} members.`
    );

    showNotification(`Group "${newGroupName}" created!`, 'success');
    
    // Reset
    setNewGroupName('');
    setNewGroupDesc('');
    setSelectedGroupMembers({ [currentUser.id]: true });
    setIsCreatingGroup(false);
    reloadDashboardData();
  };

  // --- ACTION: UPDATE PROFILE INFO ---
  const handleUpdateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profFirstName || !profLastName) {
      showNotification('First and Last names are required', 'error');
      return;
    }

    const updatedUsers = db.getUsers().map(u => {
      if (u.id === currentUser.id) {
        return {
          ...u,
          firstName: profFirstName,
          lastName: profLastName,
          profilePicture: profPic || undefined
        };
      }
      return u;
    });

    db.saveUsers(updatedUsers);
    const updatedObj = updatedUsers.find(u => u.id === currentUser.id)!;
    
    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'PROFILE_UPDATED',
      `Updated user profile details.`
    );

    onProfileUpdate(updatedObj);
    showNotification('Profile updated successfully!', 'success');
    reloadDashboardData();
  };

  // --- ACTION: CHANGE PASSWORD (PROFILE TAB) ---
  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currPassword || !newPassword || !confirmPassword) {
      showNotification('Please fill in all password fields', 'error');
      return;
    }

    if (currentUser.passwordHash !== currPassword) {
      showNotification('Incorrect current password', 'error');
      return;
    }

    if (newPassword.length < 6) {
      showNotification('New password must be at least 6 characters long', 'error');
      return;
    }

    if (newPassword !== confirmPassword) {
      showNotification('New passwords do not match', 'error');
      return;
    }

    const updatedUsers = db.getUsers().map(u => {
      if (u.id === currentUser.id) {
        return {
          ...u,
          passwordHash: newPassword,
        };
      }
      return u;
    });

    db.saveUsers(updatedUsers);
    
    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'PASSWORD_CHANGED_MANUALLY',
      `Manually updated account password security.`
    );

    showNotification('Password updated successfully!', 'success');
    setCurrPassword('');
    setNewPassword('');
    setConfirmPassword('');
    reloadDashboardData();
  };

  // --- ACTION: QUICK SETTLE UP FROM OVERVIEW ---
  const handleQuickSettle = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(quickSettleAmount);

    if (!quickSettleUserId || !quickSettleAmount || isNaN(amt) || amt <= 0) {
      showNotification('Please enter a valid amount', 'error');
      return;
    }

    // Find a mutual group containing both users
    const mutualGroup = groups.find(g => g.members.includes(currentUser.id) && g.members.includes(quickSettleUserId));
    if (!mutualGroup) {
      showNotification('No mutual billing groups exist to log this settlement', 'error');
      return;
    }

    const targetBal = individualBalances.find(b => b.userId === quickSettleUserId);
    if (!targetBal) return;

    // Define sender and recipient based on who owes whom
    const isCurrentUserPaying = targetBal.net < 0; // Current user owes quickSettleUserId
    const fromId = isCurrentUserPaying ? currentUser.id : quickSettleUserId;
    const toId = isCurrentUserPaying ? quickSettleUserId : currentUser.id;

    const newSettlement: Settlement = {
      id: 's-' + Math.random().toString(36).substring(2, 11),
      groupId: mutualGroup.id,
      fromUserId: fromId,
      toUserId: toId,
      amount: amt,
      date: new Date().toISOString().split('T')[0],
      createdBy: currentUser.id,
      createdAt: new Date().toISOString(),
    };

    db.saveSettlements([...db.getSettlements(), newSettlement]);

    const fObj = allUsers.find(u => u.id === fromId);
    const tObj = allUsers.find(u => u.id === toId);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'EXPENSE_SETTLED',
      `Quick Settlement: ${fObj?.firstName} paid ${tObj?.firstName} $${amt.toFixed(2)} recorded inside Group: "${mutualGroup.name}".`
    );

    showNotification('Quick settlement recorded successfully!', 'success');
    setIsQuickSettling(false);
    setQuickSettleAmount('');
    setQuickSettleUserId('');
    reloadDashboardData();
  };

  // Profile Picture File Simulator
  const handleProfilePicChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setProfPic(reader.result as string);
      showNotification('Profile avatar preview attached', 'success');
    };
    reader.readAsDataURL(file);
  };

  // Calculate category totals for reports tab
  const getCategorySpentData = (): { name: string; amount: number; percentage: number; color: string }[] => {
    const activeGroupIds = groups.map(g => g.id);
    let relatedExps = expenses.filter(e => activeGroupIds.includes(e.groupId));

    if (reportPeriodType === 'monthly') {
      if (activeMonth) {
        relatedExps = relatedExps.filter(e => e.date && e.date.startsWith(activeMonth));
      }
    } else if (reportPeriodType === 'yearly') {
      if (activeYear) {
        relatedExps = relatedExps.filter(e => e.date && e.date.startsWith(activeYear));
      }
    }
    
    const catMap: Record<string, number> = {};
    let grandTotal = 0;

    relatedExps.forEach(e => {
      // Find what the current user spent/owed in this expense to make it a personalized spent report
      const userSplit = e.splits.find(s => s.userId === currentUser.id);
      if (userSplit) {
        catMap[e.category] = (catMap[e.category] || 0) + userSplit.amount;
        grandTotal += userSplit.amount;
      }
    });

    if (grandTotal === 0) return [];

    return Object.keys(catMap).map(cName => {
      const catObj = categories.find(c => c.name === cName);
      return {
        name: cName,
        amount: Number(catMap[cName].toFixed(2)),
        percentage: Number(((catMap[cName] / grandTotal) * 100).toFixed(1)),
        color: catObj?.color || 'bg-gray-100 text-gray-700'
      };
    }).sort((a, b) => b.amount - a.amount);
  };

  const reportData = getCategorySpentData();
  const totalPersonalSpent = reportData.reduce((sum, d) => sum + d.amount, 0);

  // If a group detail is selected, route there and render it!
  if (selectedGroupId) {
    return (
      <GroupDetail
        currentUser={currentUser}
        groupId={selectedGroupId}
        onBack={() => {
          setSelectedGroupId(null);
          reloadDashboardData();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col transition-colors duration-200">
      {/* User Dashboard Header */}
      <header className="bg-white dark:bg-slate-900 border-b border-gray-150 dark:border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="bg-emerald-600 text-white p-1.5 rounded-lg font-bold tracking-tighter text-sm w-8 h-8 flex items-center justify-center">
              H
            </div>
            <span className="font-sans font-extrabold tracking-tight text-gray-900 dark:text-white text-base">Hisab Kr Jaldi</span>
          </div>

          <div className="flex items-center gap-4">
            {/* Nav Links */}
            <nav className="hidden md:flex gap-1 bg-gray-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('overview')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === 'overview' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-xxs' : 'text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Dashboard
              </button>
              <button
                onClick={() => setActiveTab('groups')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === 'groups' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-xxs' : 'text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Billing Groups
              </button>
              <button
                onClick={() => setActiveTab('reports')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === 'reports' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-xxs' : 'text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Reports
              </button>
              <button
                onClick={() => setActiveTab('profile')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === 'profile' ? 'bg-white dark:bg-slate-900 text-gray-900 dark:text-white shadow-xxs' : 'text-gray-500 hover:text-gray-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                My Profile
              </button>
            </nav>

            <div className="flex items-center gap-3 pl-3 border-l border-gray-150 dark:border-slate-800">
              <ThemeToggle />
              <div className="flex items-center gap-2">
                {currentUser.profilePicture ? (
                  <img
                    src={currentUser.profilePicture}
                    alt={currentUser.firstName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-gray-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-xs uppercase">
                    {currentUser.firstName[0]}
                  </div>
                )}
                <span className="text-xs font-bold text-gray-700 dark:text-slate-300 hidden sm:block">
                  {currentUser.firstName} {currentUser.lastName[0]}.
                </span>
              </div>
              <button
                onClick={onLogout}
                className="text-xs text-gray-400 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition font-medium cursor-pointer"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Nav Links */}
        <div className="md:hidden flex justify-around border-t border-gray-100 py-1 bg-white">
          <button
            onClick={() => setActiveTab('overview')}
            className={`flex flex-col items-center p-1.5 text-xxs font-bold ${
              activeTab === 'overview' ? 'text-emerald-600' : 'text-gray-400'
            }`}
          >
            <Clock className="w-4 h-4 mb-0.5" />
            Overview
          </button>
          <button
            onClick={() => setActiveTab('groups')}
            className={`flex flex-col items-center p-1.5 text-xxs font-bold ${
              activeTab === 'groups' ? 'text-emerald-600' : 'text-gray-400'
            }`}
          >
            <Users className="w-4 h-4 mb-0.5" />
            Groups
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`flex flex-col items-center p-1.5 text-xxs font-bold ${
              activeTab === 'reports' ? 'text-emerald-600' : 'text-gray-400'
            }`}
          >
            <PieChart className="w-4 h-4 mb-0.5" />
            Reports
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center p-1.5 text-xxs font-bold ${
              activeTab === 'profile' ? 'text-emerald-600' : 'text-gray-400'
            }`}
          >
            <UserIcon className="w-4 h-4 mb-0.5" />
            Profile
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* ========================================================= */}
        {/* TAB: DASHBOARD OVERVIEW */}
        {/* ========================================================= */}
        {activeTab === 'overview' && (
          <div className="space-y-8">
            {/* Top Balances Bar */}
            <div className="bg-slate-900 rounded-3xl text-white p-6 shadow-md border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div>
                <span className="text-xxs font-bold tracking-widest text-emerald-400 uppercase bg-emerald-950 border border-emerald-900 px-2.5 py-1 rounded-md">Financial Ledger State</span>
                <h2 className="text-2xl font-bold font-sans mt-2">Overall Finances</h2>
                <p className="text-xs text-slate-400 mt-0.5">Aggregated shared balances across all your billing circles.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 w-full md:w-auto">
                <div className="text-left bg-slate-800/30 sm:bg-transparent p-4 sm:p-0 rounded-2xl">
                  <p className="text-xxs font-bold text-slate-400 uppercase tracking-wider">Net Balance</p>
                  <p className={`text-xl font-extrabold font-mono mt-0.5 ${globalNetBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {globalNetBalance >= 0 ? '+' : '-'}{cs}{Math.abs(globalNetBalance).toFixed(2)}
                  </p>
                </div>

                <div className="text-left bg-slate-800/30 sm:bg-transparent p-4 sm:p-0 rounded-2xl sm:border-l sm:border-slate-800 sm:pl-6">
                  <p className="text-xxs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" /> You Are Owed
                  </p>
                  <p className="text-xl font-extrabold text-emerald-400 font-mono mt-0.5">{cs}{totalYouAreOwed.toFixed(2)}</p>
                </div>

                <div className="text-left bg-slate-800/30 sm:bg-transparent p-4 sm:p-0 rounded-2xl sm:border-l sm:border-slate-800 sm:pl-6">
                  <p className="text-xxs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <ArrowDownRight className="w-3.5 h-3.5 text-rose-400" /> You Owe
                  </p>
                  <p className="text-xl font-extrabold text-rose-400 font-mono mt-0.5">{cs}{totalYouOwe.toFixed(2)}</p>
                </div>
              </div>
            </div>

            {/* Balances board */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column: Peer list of who owes who */}
              <div className="lg:col-span-2 bg-white border border-gray-150 p-6 rounded-2xl">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
                    <ArrowRightLeft className="w-4.5 h-4.5 text-emerald-600" /> Peer Balances Breakdown
                  </h3>
                </div>

                {individualBalances.length === 0 ? (
                  <div className="text-center py-12 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                    <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
                    <p className="text-sm font-semibold">Fully Settled Up with Everyone!</p>
                    <p className="text-xs text-gray-400 mt-1 leading-relaxed">No shared bills or outstanding balances are pending.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-150">
                    {individualBalances.map(bal => (
                      <div key={bal.userId} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {bal.profilePicture ? (
                            <img src={bal.profilePicture} alt={bal.firstName} referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-cover border border-gray-200" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
                              {bal.firstName[0]}
                            </div>
                          )}
                          <div>
                            <span className="font-bold text-gray-900 leading-tight block">{bal.firstName} {bal.lastName}</span>
                            <span className="text-xxs text-gray-400 block font-mono mt-0.5">{bal.email}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto border-t border-dashed border-gray-100 sm:border-t-0 pt-2 sm:pt-0 pl-13 sm:pl-0">
                          <div className="text-left sm:text-right">
                            {bal.net > 0 ? (
                              <>
                                <span className="text-xs font-semibold text-gray-400 block">owes you</span>
                                <span className="font-extrabold text-emerald-600 font-mono text-sm block">{cs}{bal.net.toFixed(2)}</span>
                              </>
                            ) : (
                              <>
                                <span className="text-xs font-semibold text-gray-400 block">you owe</span>
                                <span className="font-extrabold text-rose-600 font-mono text-sm block">{cs}{Math.abs(bal.net).toFixed(2)}</span>
                              </>
                            )}
                          </div>

                          <button
                            onClick={() => {
                              setQuickSettleUserId(bal.userId);
                              setQuickSettleAmount(Math.abs(bal.net).toString());
                              setIsQuickSettling(true);
                            }}
                            className="px-3.5 py-1.5 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold rounded-xl text-xs transition"
                          >
                            Settle
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Recent activities activity log */}
              <div className="bg-white border border-gray-150 p-6 rounded-2xl">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <Clock className="w-4.5 h-4.5 text-indigo-600" /> Recent Activity
                </h3>

                {recentActivities.length === 0 ? (
                  <p className="text-xs text-gray-400 leading-relaxed italic py-8 text-center bg-gray-50/50 rounded-xl border border-dashed border-gray-200">No recent transactions recorded inside your groups.</p>
                ) : (
                  <div className="space-y-4">
                    {recentActivities.map(act => (
                      <div key={act.id} className="flex gap-2.5 text-xs">
                        <div className={`mt-0.5 p-1 rounded-sm ${act.type === 'SETTLEMENT' ? 'bg-emerald-50 text-emerald-600' : 'bg-indigo-50 text-indigo-600'} shrink-0`}>
                          {act.type === 'SETTLEMENT' ? <Check className="w-3 h-3" /> : <MoreHorizontal className="w-3 h-3" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-gray-700 font-medium leading-relaxed truncate">{act.description}</p>
                          <p className="text-[10px] text-gray-400 mt-0.5 font-mono">{new Date(act.date).toLocaleDateString()}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: GROUPS */}
        {/* ========================================================= */}
        {activeTab === 'groups' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold font-sans text-gray-900">Your Billing Circles</h2>
                <p className="text-sm text-gray-500">View balances, edit expenses, or start new shared groups.</p>
              </div>

              {!isCreatingGroup && (
                <button
                  onClick={() => setIsCreatingGroup(true)}
                  className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold transition shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  Create Billing Group
                </button>
              )}
            </div>

            {/* FORM: CREATE GROUP */}
            {isCreatingGroup && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="border border-gray-150 rounded-2xl p-6 bg-white"
              >
                <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-1.5">
                  <Users className="w-4.5 h-4.5 text-emerald-600" /> Configure New Shared Circle
                </h3>
                <form onSubmit={handleCreateGroup} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xxs font-bold text-gray-400 uppercase">Group Title</label>
                      <input
                        type="text"
                        required
                        value={newGroupName}
                        onChange={e => setNewGroupName(e.target.value)}
                        placeholder="e.g. Hawaii Trip 🏖️"
                        className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xxs font-bold text-gray-400 uppercase">Brief Description</label>
                      <input
                        type="text"
                        value={newGroupDesc}
                        onChange={e => setNewGroupDesc(e.target.value)}
                        placeholder="Shared billing circles for hotel, beach gear, drinks..."
                        className="mt-1 block w-full border border-gray-200 rounded-xl px-3.5 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xxs font-bold text-gray-400 uppercase mb-2">Select Members to Add</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {allUsers.filter(u => u.role === 'USER' && u.status === 'ENABLED').map(usr => (
                        <label
                          key={usr.id}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer hover:bg-gray-50 transition text-xs ${
                            selectedGroupMembers[usr.id] ? 'border-emerald-500 bg-emerald-50/10' : 'border-gray-200 bg-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={!!selectedGroupMembers[usr.id]}
                            disabled={usr.id === currentUser.id} // Cannot remove self
                            onChange={() => {
                              setSelectedGroupMembers(prev => ({ ...prev, [usr.id]: !prev[usr.id] }));
                            }}
                            className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5"
                          />
                          <span className="truncate font-medium text-gray-800">{usr.firstName} {usr.lastName}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => setIsCreatingGroup(false)}
                      className="px-4 py-2 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 rounded-xl text-sm font-semibold transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition shadow-xs"
                    >
                      Save Group
                    </button>
                  </div>
                </form>
              </motion.div>
            )}

            {/* GROUPS GRID */}
            {groups.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-3xl border border-gray-150 p-6">
                <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-sm font-bold text-gray-900">No Groups Found</h3>
                <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto leading-relaxed">You do not currently belong to any shared billing groups. You can create a new group or request another member to invite you.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {groups.map(g => (
                  <div
                    key={g.id}
                    onClick={() => setSelectedGroupId(g.id)}
                    className="p-5 bg-white border border-gray-150 rounded-2xl hover:border-emerald-300 transition shadow-xxs cursor-pointer flex justify-between items-center group"
                  >
                    <div className="space-y-1">
                      <h4 className="font-extrabold text-gray-900 group-hover:text-emerald-700 transition leading-tight">{g.name}</h4>
                      <p className="text-xs text-gray-500 leading-relaxed max-w-sm truncate">{g.description}</p>
                      
                      <div className="pt-2 flex items-center gap-1.5 text-xxs font-bold uppercase tracking-wider text-gray-400">
                        <span>Members: {g.members.length}</span>
                        <span>•</span>
                        <span>Created {new Date(g.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <ChevronRight className="w-5 h-5 text-gray-400 group-hover:text-emerald-600 group-hover:translate-x-1 transition shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: REPORTS & ANALYTICS */}
        {/* ========================================================= */}
        {activeTab === 'reports' && (
          <div className="bg-white border border-gray-150 rounded-2xl p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6 pb-6 border-b border-gray-100">
              <div>
                <h2 className="text-xl font-bold font-sans text-gray-900 mb-1">Category Spent Analysis</h2>
                <p className="text-sm text-gray-500">Personal share breakdown categorized by transaction tagging across all billing circles.</p>
              </div>

              {/* Filtering Toolbar */}
              <div className="flex flex-wrap items-center gap-3">
                {/* Period Selector Tabs */}
                <div className="flex items-center bg-gray-100 p-1 rounded-xl">
                  <button
                    onClick={() => setReportPeriodType('all')}
                    className={`px-3 py-1.5 rounded-lg text-xxs font-bold transition ${
                      reportPeriodType === 'all' ? 'bg-white text-gray-900 shadow-xxs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    All-Time
                  </button>
                  <button
                    onClick={() => setReportPeriodType('monthly')}
                    className={`px-3 py-1.5 rounded-lg text-xxs font-bold transition ${
                      reportPeriodType === 'monthly' ? 'bg-white text-gray-900 shadow-xxs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    onClick={() => setReportPeriodType('yearly')}
                    className={`px-3 py-1.5 rounded-lg text-xxs font-bold transition ${
                      reportPeriodType === 'yearly' ? 'bg-white text-gray-900 shadow-xxs' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Yearly
                  </button>
                </div>

                {/* Monthly dropdown */}
                {reportPeriodType === 'monthly' && (
                  <select
                    value={activeMonth}
                    onChange={e => setSelectedMonth(e.target.value)}
                    className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs bg-white text-gray-700 font-bold focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {availableMonths.length === 0 ? (
                      <option value="">No Months</option>
                    ) : (
                      availableMonths.map(mo => (
                        <option key={mo} value={mo}>
                          {(() => {
                            if (!mo) return '';
                            const [year, month] = mo.split('-');
                            const monthNames = [
                              'January', 'February', 'March', 'April', 'May', 'June',
                              'July', 'August', 'September', 'October', 'November', 'December'
                            ];
                            const mIndex = parseInt(month, 10) - 1;
                            return mIndex >= 0 && mIndex < 12 ? `${monthNames[mIndex]} ${year}` : mo;
                          })()}
                        </option>
                      ))
                    )}
                  </select>
                )}

                {/* Yearly dropdown */}
                {reportPeriodType === 'yearly' && (
                  <select
                    value={activeYear}
                    onChange={e => setSelectedYear(e.target.value)}
                    className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs bg-white text-gray-700 font-bold focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {availableYears.length === 0 ? (
                      <option value="">No Years</option>
                    ) : (
                      availableYears.map(yr => (
                        <option key={yr} value={yr}>
                          Year {yr}
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>
            </div>

            {reportData.length === 0 ? (
              <div className="text-center py-16 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200 text-gray-400">
                <PieChart className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <p className="text-sm font-semibold">No Analytics Available</p>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                  {reportPeriodType === 'monthly'
                    ? `No custom transactions logged for ${activeMonth ? (() => {
                        const [year, month] = activeMonth.split('-');
                        const monthNames = [
                          'January', 'February', 'March', 'April', 'May', 'June',
                          'July', 'August', 'September', 'October', 'November', 'December'
                        ];
                        const mIndex = parseInt(month, 10) - 1;
                        return mIndex >= 0 && mIndex < 12 ? `${monthNames[mIndex]} ${year}` : activeMonth;
                      })() : 'this month'}.`
                    : reportPeriodType === 'yearly'
                    ? `No custom transactions logged for the year ${activeYear || 'selected'}.`
                    : 'Spend some shared cash in groups to generate beautiful charts!'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
                {/* SVG Visual Pie/Donut Chart */}
                <div className="flex justify-center">
                  <div className="relative w-64 h-64">
                    {/* SVG circular Ring */}
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 42 42">
                      <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="#f3f4f6" strokeWidth="4" />
                      {(() => {
                        let accumulatedPercent = 0;
                        const strokeColors = [
                          '#10b981', // Emerald
                          '#3b82f6', // Blue
                          '#f59e0b', // Amber
                          '#6366f1', // Indigo
                          '#a855f7', // Purple
                          '#f43f5e', // Rose
                          '#9ca3af', // Gray
                        ];

                        return reportData.map((data, idx) => {
                          const strokeDasharray = `${data.percentage} ${100 - data.percentage}`;
                          const strokeDashoffset = 100 - accumulatedPercent + 25; // adjust for rotation starting top
                          accumulatedPercent += data.percentage;

                          return (
                            <circle
                              key={idx}
                              cx="21"
                              cy="21"
                              r="15.915"
                              fill="transparent"
                              stroke={strokeColors[idx % strokeColors.length]}
                              strokeWidth="4"
                              strokeDasharray={strokeDasharray}
                              strokeDashoffset={strokeDashoffset}
                              className="transition-all duration-500"
                            />
                          );
                        });
                      })()}
                    </svg>

                    {/* Donut inner labels */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-xxs font-bold text-gray-400 uppercase tracking-wider">Total Share</span>
                      <span className="text-2xl font-extrabold text-gray-900 font-mono mt-0.5">{cs}{totalPersonalSpent.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* Progress bars list */}
                <div className="space-y-4 text-sm">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-2">Category Breakdown List</h3>
                  
                  {reportData.map((data, idx) => {
                    const strokeColors = [
                      'bg-emerald-500', 
                      'bg-blue-500', 
                      'bg-amber-500', 
                      'bg-indigo-500', 
                      'bg-purple-500', 
                      'bg-rose-500', 
                      'bg-gray-500',
                    ];
                    return (
                      <div key={idx} className="space-y-1.5">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-bold text-gray-700 flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${strokeColors[idx % strokeColors.length]}`}></span>
                            {data.name}
                          </span>
                          <span className="font-semibold text-gray-600 font-mono">{cs}{data.amount.toFixed(2)} <span className="text-gray-400 text-[10px] font-normal font-sans">({data.percentage}%)</span></span>
                        </div>
                        <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                          <div className={`h-full ${strokeColors[idx % strokeColors.length]}`} style={{ width: `${data.percentage}%` }}></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: PROFILE & SECURITY */}
        {/* ========================================================= */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            
            {/* Left Box: Profile Info */}
            <div className="bg-white border border-gray-150 rounded-2xl p-6">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-1.5">
                <UserIcon className="w-4.5 h-4.5 text-indigo-600" /> Account Identity Profiles
              </h3>

              <form onSubmit={handleUpdateProfile} className="space-y-4">
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-gray-50 border border-gray-150 rounded-2xl mb-4">
                  {profPic ? (
                    <img src={profPic} alt="Avatar" className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500" />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg">
                      {profFirstName[0] || 'U'}
                    </div>
                  )}
                  
                  <div className="flex-1 space-y-2 text-center sm:text-left">
                    <p className="text-xxs font-bold text-gray-400 uppercase tracking-wider">Avatar Profile Picture</p>
                    <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                      <label className="px-3 py-1.5 border border-gray-200 bg-white hover:bg-gray-50 rounded-xl text-xs font-semibold cursor-pointer transition flex items-center gap-1.5">
                        <Image className="w-3.5 h-3.5 text-gray-500" />
                        Upload File
                        <input type="file" accept="image/*" onChange={handleProfilePicChange} className="hidden" />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const freshPics = [
                            'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80',
                            'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
                            'https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=150&q=80',
                            'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80'
                          ];
                          setProfPic(freshPics[Math.floor(Math.random() * freshPics.length)]);
                          showNotification('Random avatar preselected', 'success');
                        }}
                        className="px-3 py-1.5 border border-gray-200 bg-white hover:bg-gray-50 rounded-xl text-xs font-semibold transition"
                      >
                        Roll Random
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xxs font-bold text-gray-400 uppercase">First Name</label>
                    <input
                      type="text"
                      required
                      value={profFirstName}
                      onChange={e => setProfFirstName(e.target.value)}
                      className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xxs font-bold text-gray-400 uppercase">Last Name</label>
                    <input
                      type="text"
                      required
                      value={profLastName}
                      onChange={e => setProfLastName(e.target.value)}
                      className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xxs font-bold text-gray-400 uppercase">Email Address (Read-only)</label>
                  <input
                    type="email"
                    disabled
                    value={currentUser.email}
                    className="mt-1 block w-full border border-gray-200 bg-gray-50 text-gray-400 rounded-xl px-3 py-2 text-sm cursor-not-allowed font-mono"
                  />
                  <p className="text-xxs text-gray-400 mt-1 leading-relaxed">Accounts are managed by the administrator. Self-email registers are restricted.</p>
                </div>

                <div className="pt-3 border-t border-gray-100 flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-bold transition shadow-xs"
                  >
                    <Save className="w-4 h-4" />
                    Save Profile Changes
                  </button>
                </div>
              </form>
            </div>

            {/* Right Box: Password Security */}
            <div className="bg-white border border-gray-150 rounded-2xl p-6">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-1.5">
                <KeyRound className="w-4.5 h-4.5 text-emerald-600" /> Password Security Update
              </h3>

              <form onSubmit={handleChangePassword} className="space-y-4">
                <div>
                  <label className="block text-xxs font-bold text-gray-400 uppercase">Current Password</label>
                  <input
                    type="password"
                    required
                    value={currPassword}
                    onChange={e => setCurrPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xxs font-bold text-gray-400 uppercase">New Secure Password</label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xxs font-bold text-gray-400 uppercase">Confirm Password</label>
                    <input
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-100 flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-bold transition shadow-xs"
                  >
                    <KeyRound className="w-4 h-4" />
                    Change Password
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* QUICK SETTLE MODAL DIALOG SHORTCUT */}
      {isQuickSettling && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white border border-gray-150 rounded-2xl p-6 max-w-sm w-full shadow-lg"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <CheckCircle className="w-4.5 h-4.5 text-emerald-600" /> Settle Shared Debts
              </h3>
              <button onClick={() => setIsQuickSettling(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickSettle} className="space-y-4 text-sm">
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl leading-relaxed text-xs">
                {individualBalances.find(b => b.userId === quickSettleUserId)?.net !== undefined && (
                  individualBalances.find(b => b.userId === quickSettleUserId)!.net < 0 ? (
                    <span>This records a cash transaction that <strong>you paid</strong> {cs}{Math.abs(individualBalances.find(b => b.userId === quickSettleUserId)!.net).toFixed(2)} to <strong>{individualBalances.find(b => b.userId === quickSettleUserId)?.firstName}</strong> to pay off your debt.</span>
                  ) : (
                    <span>This records a cash transaction that <strong>{individualBalances.find(b => b.userId === quickSettleUserId)?.firstName} paid</strong> {cs}{Math.abs(individualBalances.find(b => b.userId === quickSettleUserId)!.net).toFixed(2)} to <strong>you</strong> to pay off their debt.</span>
                  )
                )}
              </div>

              <div>
                <label className="block text-xxs font-bold text-gray-400 uppercase">Cash Settlement Amount ({cs})</label>
                <div className="mt-1 relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-xs text-gray-400 font-bold">{cs}</div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={quickSettleAmount}
                    onChange={e => setQuickSettleAmount(e.target.value)}
                    className="block w-full pl-7 pr-3 py-2 border border-gray-200 rounded-xl text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsQuickSettling(false)}
                  className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 shadow-xs"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
};
