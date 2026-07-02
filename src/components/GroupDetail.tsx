import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, Plus, CheckCircle2, UserPlus, FileText, Calendar, DollarSign,
  TrendingUp, TrendingDown, ArrowRightLeft, CreditCard, ChevronRight, Eye, Edit2, Trash2, X, Info, Users
} from 'lucide-react';
import { User, Group, Expense, Settlement, MemberBalance, DebtorCreditor } from '../types';
import { db } from '../db';
import { useNotification } from './Notification';
import { ExpenseModal } from './ExpenseModal';
import { LucideIconSelector } from './AdminPanel';

interface GroupDetailProps {
  currentUser: User;
  groupId: string;
  onBack: () => void;
}

export const GroupDetail: React.FC<GroupDetailProps> = ({ currentUser, groupId, onBack }) => {
  const { showNotification } = useNotification();
  const cs = db.getCurrencySymbol();
  
  // Database States
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [group, setGroup] = useState<Group | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  
  // Member Net Balances & Simplified debts
  const [memberBalances, setMemberBalances] = useState<MemberBalance[]>([]);
  const [simplifiedDebts, setSimplifiedDebts] = useState<DebtorCreditor[]>([]);

  // UI States
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);
  
  // Form: Invite user
  const [isInviting, setIsInviting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');

  // Form: Record Settlement
  const [isSettling, setIsSettling] = useState(false);
  const [settleFrom, setSettleFrom] = useState('');
  const [settleTo, setSettleTo] = useState('');
  const [settleAmount, setSettleAmount] = useState('');

  // View Expense detail modal
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);

  // Reload local state
  const loadGroupDetails = () => {
    const allUsrs = db.getUsers();
    setAllUsers(allUsrs);

    const grp = db.getGroupById(groupId);
    if (grp) {
      setGroup(grp);
      const exps = db.getExpensesByGroup(groupId);
      setExpenses(exps.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      
      const setts = db.getSettlementsByGroup(groupId);
      setSettlements(setts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));

      // Calculate Net Balances
      calculateBalances(grp, exps, setts, allUsrs);
    }
  };

  useEffect(() => {
    loadGroupDetails();

    // Subscribe to server-side background sync updates
    const unsubscribe = db.subscribe(() => {
      loadGroupDetails();
    });
    return unsubscribe;
  }, [groupId]);

  // Core Math Engine: Calculate how much each member has paid vs owes
  const calculateBalances = (grp: Group, exps: Expense[], setts: Settlement[], allUsrs: User[]) => {
    const balances: Record<string, number> = {};
    
    // Initialize
    grp.members.forEach(mId => {
      balances[mId] = 0;
    });

    // 1. Accumulate Expenses
    exps.forEach(exp => {
      const payerId = exp.paidBy;
      // Credit the payer the full amount
      if (balances[payerId] !== undefined) {
        balances[payerId] += exp.amount;
      }

      // Debit each participant in splits
      exp.splits.forEach(split => {
        if (balances[split.userId] !== undefined) {
          balances[split.userId] -= split.amount;
        }
      });
    });

    // 2. Accumulate Settlements
    setts.forEach(sett => {
      const senderId = sett.fromUserId;
      const receiverId = sett.toUserId;

      // Credit the sender (who pays off their debt)
      if (balances[senderId] !== undefined) {
        balances[senderId] += sett.amount;
      }
      // Debit the receiver (who receives cash, lowering their credit)
      if (balances[receiverId] !== undefined) {
        balances[receiverId] -= sett.amount;
      }
    });

    // Map to final array structure
    const memberBalArray: MemberBalance[] = grp.members.map(mId => {
      const u = allUsrs.find(usr => usr.id === mId);
      return {
        userId: mId,
        firstName: u ? u.firstName : 'Unknown',
        lastName: u ? u.lastName : 'User',
        email: u ? u.email : '',
        profilePicture: u ? u.profilePicture : undefined,
        netBalance: Number(balances[mId].toFixed(2)),
      };
    });

    setMemberBalances(memberBalArray);

    // 3. Simplified Debts Greedy Matcher (Simplify Debts algorithm)
    const debtors = memberBalArray
      .filter(m => m.netBalance < -0.01)
      .map(m => ({ id: m.userId, balance: Math.abs(m.netBalance) }))
      .sort((a, b) => b.balance - a.balance);

    const creditors = memberBalArray
      .filter(m => m.netBalance > 0.01)
      .map(m => ({ id: m.userId, balance: m.netBalance }))
      .sort((a, b) => b.balance - a.balance);

    const debtsList: DebtorCreditor[] = [];

    let dIdx = 0;
    let cIdx = 0;

    // Deep clone to avoid mutating local trackers
    const activeDebtors = debtors.map(d => ({ ...d }));
    const activeCreditors = creditors.map(c => ({ ...c }));

    while (dIdx < activeDebtors.length && cIdx < activeCreditors.length) {
      const debtor = activeDebtors[dIdx];
      const creditor = activeCreditors[cIdx];

      const settleVal = Number(Math.min(debtor.balance, creditor.balance).toFixed(2));
      
      if (settleVal > 0) {
        debtsList.push({
          debtorId: debtor.id,
          creditorId: creditor.id,
          amount: settleVal,
        });

        debtor.balance = Number((debtor.balance - settleVal).toFixed(2));
        creditor.balance = Number((creditor.balance - settleVal).toFixed(2));
      }

      if (debtor.balance <= 0.01) dIdx++;
      if (creditor.balance <= 0.01) cIdx++;
    }

    setSimplifiedDebts(debtsList);
  };

  if (!group) return null;

  // --- ACTION: INVITE USER ---
  const handleInviteUser = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    
    if (!cleanEmail) {
      showNotification('Please enter an email address', 'error');
      return;
    }

    const invitee = db.getUserByEmail(cleanEmail);
    if (!invitee) {
      showNotification('Invitation Error: A user with this email address does not exist inside our directory.', 'error');
      return;
    }

    if (invitee.status === 'DISABLED') {
      showNotification('Cannot invite. This user account has been disabled.', 'error');
      return;
    }

    if (group.members.includes(invitee.id)) {
      showNotification(`${invitee.firstName} is already a member of this group.`, 'info');
      return;
    }

    // Add to group
    const updatedMembers = [...group.members, invitee.id];
    const updatedGroups = db.getGroups().map(g => {
      if (g.id === group.id) {
        return { ...g, members: updatedMembers };
      }
      return g;
    });

    db.saveGroups(updatedGroups);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'GROUP_MEMBER_INVITED',
      `Invited user ${invitee.firstName} ${invitee.lastName} (${invitee.email}) to Group: "${group.name}".`
    );

    showNotification(`Successfully added ${invitee.firstName} to the group!`, 'success');
    setInviteEmail('');
    setIsInviting(false);
    loadGroupDetails();
  };

  // --- ACTION: RECORD SETTLEMENT ---
  const handleRecordSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    const settleAmtVal = Number(settleAmount);

    if (!settleFrom || !settleTo) {
      showNotification('Please select both a debtor and a creditor', 'error');
      return;
    }

    if (settleFrom === settleTo) {
      showNotification('Sender and Recipient must be different members', 'error');
      return;
    }

    if (!settleAmount || isNaN(settleAmtVal) || settleAmtVal <= 0) {
      showNotification('Please enter a valid settlement amount (> 0)', 'error');
      return;
    }

    const newSettlement: Settlement = {
      id: 's-' + Math.random().toString(36).substring(2, 11),
      groupId: group.id,
      fromUserId: settleFrom,
      toUserId: settleTo,
      amount: settleAmtVal,
      date: new Date().toISOString().split('T')[0],
      createdBy: currentUser.id,
      createdAt: new Date().toISOString(),
    };

    const updated = [...db.getSettlements(), newSettlement];
    db.saveSettlements(updated);

    const fUser = allUsers.find(u => u.id === settleFrom);
    const tUser = allUsers.find(u => u.id === settleTo);

    db.logAction(
      currentUser.id,
      `${currentUser.firstName} ${currentUser.lastName}`,
      'EXPENSE_SETTLED',
      `Recorded a settlement: ${fUser ? fUser.firstName : 'Member'} paid ${tUser ? tUser.firstName : 'Member'} $${settleAmtVal.toFixed(2)} in Group: "${group.name}".`
    );

    showNotification('Settlement recorded successfully', 'success');
    setSettleAmount('');
    setSettleFrom('');
    setSettleTo('');
    setIsSettling(false);
    loadGroupDetails();
  };

  // --- ACTION: DELETE GROUP ---
  const handleDeleteGroup = () => {
    if (!group) return;

    // Security Access Check: Only the group's creator or an ADMIN can delete the group
    if (group.createdBy !== currentUser.id && currentUser.role !== 'ADMIN') {
      showNotification('Security Error: You are only permitted to delete groups that you originally created.', 'error');
      return;
    }

    if (window.confirm(`Are you sure you want to delete the group "${group.name}"? This will also delete all associated expenses and settlements in this group. This action cannot be undone.`)) {
      // 1. Delete group
      const updatedGroups = db.getGroups().filter(g => g.id !== group.id);
      db.saveGroups(updatedGroups);

      // 2. Delete expenses of this group
      const updatedExpenses = db.getExpenses().filter(e => e.groupId !== group.id);
      db.saveExpenses(updatedExpenses);

      // 3. Delete settlements of this group
      const updatedSettlements = db.getSettlements().filter(s => s.groupId !== group.id);
      db.saveSettlements(updatedSettlements);

      // 4. Log the action
      db.logAction(
        currentUser.id,
        `${currentUser.firstName} ${currentUser.lastName}`,
        'GROUP_DELETED',
        `Deleted shared bill group "${group.name}" and all of its logged expenses and settlements.`
      );

      showNotification('Group deleted successfully', 'success');
      onBack(); // Go back to groups list
    }
  };

  // --- ACTION: DELETE OWN EXPENSE ---
  const handleDeleteExpense = (exp: Expense) => {
    // Security Access Check
    if (exp.createdBy !== currentUser.id) {
      showNotification('Security Error: You are only permitted to delete expenses that you originally created.', 'error');
      return;
    }

    if (window.confirm(`Are you sure you want to delete "${exp.description}"? This action cannot be undone.`)) {
      const updated = db.getExpenses().filter(e => e.id !== exp.id);
      db.saveExpenses(updated);

      db.logAction(
        currentUser.id,
        `${currentUser.firstName} ${currentUser.lastName}`,
        'EXPENSE_DELETED',
        `Deleted expense "${exp.description}" ($${exp.amount.toFixed(2)}) from Group: "${group.name}".`
      );

      showNotification('Expense deleted successfully', 'success');
      loadGroupDetails();
    }
  };

  // Compute stats
  const totalGroupSpent = expenses.reduce((sum, e) => sum + e.amount, 0);
  const currentUserBalanceObj = memberBalances.find(b => b.userId === currentUser.id);
  const currentUserNetBalance = currentUserBalanceObj ? currentUserBalanceObj.netBalance : 0;

  return (
    <div className="space-y-6">
      {/* Group Detail Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-slate-900 text-white rounded-3xl border border-slate-800">
        <div className="flex items-start gap-4">
          <button
            onClick={onBack}
            className="mt-1 p-2 border border-slate-800 hover:bg-slate-800 rounded-xl transition text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <span className="text-xxs font-bold text-emerald-400 uppercase tracking-widest bg-emerald-950 border border-emerald-900 px-2 py-0.5 rounded-md">Shared Bill Group</span>
            <h2 className="text-2xl font-bold font-sans mt-1.5">{group.name}</h2>
            <p className="text-xs text-slate-400 mt-1 max-w-xl leading-relaxed">{group.description}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {(group.createdBy === currentUser.id || currentUser.role === 'ADMIN') && (
            <button
              onClick={handleDeleteGroup}
              className="px-4 py-2 bg-rose-950/40 hover:bg-rose-900/40 text-rose-300 border border-rose-900/60 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              Delete Group
            </button>
          )}

          <button
            onClick={() => setIsInviting(true)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            Invite Member
          </button>

          <button
            onClick={() => {
              setExpenseToEdit(null);
              setIsExpenseModalOpen(true);
            }}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Add Shared Expense
          </button>
        </div>
      </div>

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white border border-gray-150 p-5 rounded-2xl flex items-center gap-4">
          <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xxs font-bold text-gray-400 uppercase tracking-wider">Total Group Spent</p>
            <p className="text-xl font-extrabold text-gray-900 font-mono mt-0.5">{cs}{totalGroupSpent.toFixed(2)}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-150 p-5 rounded-2xl flex items-center gap-4">
          <div className={`p-3 rounded-xl ${currentUserNetBalance >= 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
            {currentUserNetBalance >= 0 ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-xxs font-bold text-gray-400 uppercase tracking-wider">Your Group Net Balance</p>
            <p className={`text-xl font-extrabold font-mono mt-0.5 ${currentUserNetBalance >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {currentUserNetBalance >= 0 ? '+' : '-'}{cs}{Math.abs(currentUserNetBalance).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="bg-white border border-gray-150 p-5 rounded-2xl flex items-center gap-4">
          <div className="bg-amber-50 p-3 rounded-xl text-amber-600">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xxs font-bold text-gray-400 uppercase tracking-wider">Pending Simplifications</p>
            <p className="text-xl font-extrabold text-gray-900 font-mono mt-0.5">{simplifiedDebts.length} splits</p>
          </div>
        </div>
      </div>

      {/* MODAL: INVITE MEMBER */}
      {isInviting && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white border border-gray-150 rounded-2xl p-6 max-w-sm w-full shadow-lg"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <UserPlus className="w-4.5 h-4.5 text-emerald-600" /> Invite Existing System User
              </h3>
              <button onClick={() => setIsInviting(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            
            <form onSubmit={handleInviteUser} className="space-y-4">
              <div>
                <label className="block text-xxs font-semibold text-gray-400 uppercase">Registered Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="friend@splitwise.com"
                  value={inviteEmail}
                  onChange={e => setInviteEmail(e.target.value)}
                  className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20"
                />
                <p className="text-xxs text-gray-400 mt-1 leading-relaxed">Account permissions require that only already registered users can be invited to groups by standard users.</p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsInviting(false)}
                  className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 shadow-xs"
                >
                  Send Invitation
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Main Details Split Body */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left column: Expenses & Settlements List */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-gray-150 rounded-2xl p-6">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
              <FileText className="w-4.5 h-4.5 text-indigo-600" /> Transaction Ledger
            </h3>

            {expenses.length === 0 && settlements.length === 0 ? (
              <div className="text-center py-12 text-gray-400 bg-gray-50/50 rounded-2xl border border-dashed border-gray-200">
                <p className="text-sm font-semibold">Clean Billing Slate!</p>
                <p className="text-xs text-gray-400 mt-1 leading-relaxed">No shared expenses or settlements logged inside this group yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-150">
                {/* Render Expenses and Settlements interleaved chronologically */}
                {(() => {
                  const items: ({ type: 'EXPENSE'; date: string; data: Expense } | { type: 'SETTLEMENT'; date: string; data: Settlement })[] = [
                    ...expenses.map(e => ({ type: 'EXPENSE' as const, date: e.date, data: e })),
                    ...settlements.map(s => ({ type: 'SETTLEMENT' as const, date: s.date, data: s })),
                  ];
                  // Sort descending by date
                  items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

                  return items.map(item => {
                    if (item.type === 'EXPENSE') {
                      const exp = item.data;
                      const payer = allUsers.find(u => u.id === exp.paidBy);
                      const catObj = db.getCategories().find(c => c.name === exp.category);
                      
                      return (
                        <div key={exp.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 group/item hover:bg-gray-50/20 px-1 rounded-xl transition">
                          <div className="flex items-start gap-3">
                            <div className={`p-2.5 rounded-xl ${catObj?.color || 'bg-gray-50 text-gray-600'} mt-0.5`}>
                              <LucideIconSelector name={catObj?.icon || 'MoreHorizontal'} className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="font-bold text-gray-900 text-sm leading-tight">{exp.description}</h4>
                              <p className="text-xxs text-gray-400 font-mono mt-1 flex flex-wrap items-center gap-1">
                                <span>Paid by {payer ? payer.firstName : 'Unknown'}</span>
                                <span>•</span>
                                <span>{exp.date}</span>
                                {exp.receiptUrl && <span className="bg-emerald-50 text-emerald-700 px-1 rounded text-[9px] font-semibold border border-emerald-100 flex items-center gap-0.5 font-sans">receipt</span>}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto sm:shrink-0 border-t border-dashed border-gray-100 sm:border-t-0 pt-2 sm:pt-0 pl-11 sm:pl-0">
                            <div className="text-left sm:text-right">
                              <span className="font-bold font-mono text-gray-800 text-sm">{cs}{exp.amount.toFixed(2)}</span>
                              {/* Display what current user owes or is owed in this expense */}
                              {(() => {
                                if (exp.paidBy === currentUser.id) {
                                  // User paid. Owed the rest
                                  const selfSplit = exp.splits.find(s => s.userId === currentUser.id)?.amount || 0;
                                  const totalOwed = exp.amount - selfSplit;
                                  return totalOwed > 0 ? (
                                    <p className="text-[10px] text-emerald-600 font-semibold font-sans mt-0.5">You lent {cs}{totalOwed.toFixed(2)}</p>
                                  ) : null;
                                } else {
                                  // Someone else paid. User owes or not
                                  const selfSplit = exp.splits.find(s => s.userId === currentUser.id)?.amount || 0;
                                  return selfSplit > 0 ? (
                                    <p className="text-[10px] text-rose-600 font-semibold font-sans mt-0.5">You owe {cs}{selfSplit.toFixed(2)}</p>
                                  ) : (
                                    <p className="text-[10px] text-gray-400 font-sans mt-0.5">No share</p>
                                  );
                                }
                              })()}
                            </div>

                            {/* Actions: View Details, Edit, Delete */}
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setViewingExpense(exp)}
                                className="p-1 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                                title="View transaction breakdown"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {exp.createdBy === currentUser.id && (
                                <>
                                  <button
                                    onClick={() => {
                                      setExpenseToEdit(exp);
                                      setIsExpenseModalOpen(true);
                                    }}
                                    className="p-1 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                                    title="Edit shared expense"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteExpense(exp)}
                                    className="p-1 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                                    title="Delete expense"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    } else {
                      // Settlement
                      const sett = item.data;
                      const fromUser = allUsers.find(u => u.id === sett.fromUserId);
                      const toUser = allUsers.find(u => u.id === sett.toUserId);
                      
                      return (
                        <div key={sett.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/20 px-1 rounded-xl transition">
                          <div className="flex items-center gap-3">
                            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 mt-0.5">
                              <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-gray-800 leading-tight">
                                <strong>{fromUser ? fromUser.firstName : 'Member'}</strong> settled with <strong>{toUser ? toUser.firstName : 'Member'}</strong>
                              </p>
                              <p className="text-xxs text-gray-400 font-mono mt-1 flex items-center gap-1">
                                <span>Recorded Settlement</span>
                                <span>•</span>
                                <span>{sett.date}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto sm:shrink-0 border-t border-dashed border-gray-100 sm:border-t-0 pt-2 sm:pt-0 pl-11 sm:pl-0">
                            <div className="text-left sm:text-right">
                              <span className="font-extrabold font-mono text-emerald-600 text-sm">{cs}{sett.amount.toFixed(2)}</span>
                              <p className="text-[10px] text-gray-400 font-semibold font-sans mt-0.5">Payment Completed</p>
                            </div>
                          </div>
                        </div>
                      );
                    }
                  });
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Group Balances & Debt Simplification */}
        <div className="space-y-6">
          {/* Group Balance board */}
          <div className="bg-white border border-gray-150 rounded-2xl p-6">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Users className="w-4.5 h-4.5 text-indigo-600" /> Member Balances
            </h3>
            
            <div className="space-y-3">
              {memberBalances.map(mb => (
                <div key={mb.userId} className="flex items-center justify-between text-sm p-2 rounded-xl hover:bg-gray-50 transition border border-transparent">
                  <div className="flex items-center gap-2.5">
                    {mb.profilePicture ? (
                      <img src={mb.profilePicture} alt={mb.firstName} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover border border-gray-200" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">
                        {mb.firstName[0]}
                      </div>
                    )}
                    <div>
                      <span className="font-semibold text-gray-900 block leading-tight">{mb.firstName} {mb.lastName}</span>
                      <span className="text-[10px] text-gray-400 block font-mono">{mb.email}</span>
                    </div>
                  </div>
                  
                  <span className={`font-semibold font-mono text-xs ${mb.netBalance > 0.01 ? 'text-emerald-600' : mb.netBalance < -0.01 ? 'text-rose-600' : 'text-gray-400'}`}>
                    {mb.netBalance > 0.01 ? `+ ${cs}${mb.netBalance.toFixed(2)}` : mb.netBalance < -0.01 ? `- ${cs}${Math.abs(mb.netBalance).toFixed(2)}` : 'settled'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Debt Simplification Box */}
          <div className="bg-white border border-gray-150 rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
                <ArrowRightLeft className="w-4.5 h-4.5 text-emerald-600" /> Simplified Debts
              </h3>
              
              {simplifiedDebts.length > 0 && (
                <button
                  onClick={() => {
                    // Populate settlement fields with the first simplified debt recommendation
                    const d = simplifiedDebts[0];
                    setSettleFrom(d.debtorId);
                    setSettleTo(d.creditorId);
                    setSettleAmount(d.amount.toString());
                    setIsSettling(true);
                  }}
                  className="text-xxs font-bold text-emerald-600 hover:text-emerald-700 hover:underline shrink-0"
                >
                  Quick Settle Up
                </button>
              )}
            </div>

            {simplifiedDebts.length === 0 ? (
              <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl text-center">
                <p className="text-xs font-bold text-emerald-800">Everyone is fully settled up!</p>
                <p className="text-[10px] text-emerald-600 mt-1 leading-relaxed">No pending simplified debts exist inside this group.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {simplifiedDebts.map((d, idx) => {
                  const debtor = allUsers.find(u => u.id === d.debtorId);
                  const creditor = allUsers.find(u => u.id === d.creditorId);
                  return (
                    <div key={idx} className="p-3 bg-gray-50 border border-gray-150 rounded-xl text-xs flex items-center justify-between gap-2">
                      <div className="leading-relaxed">
                        <strong className="text-gray-800">{debtor ? debtor.firstName : 'Someone'}</strong>
                        <span className="text-gray-400 block sm:inline"> owes </span>
                        <strong className="text-gray-800">{creditor ? creditor.firstName : 'Someone'}</strong>
                      </div>
                      <span className="font-extrabold font-mono text-rose-600 text-sm shrink-0">{cs}{d.amount.toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL: RECORD SETTLEMENT FORM */}
      {isSettling && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white border border-gray-150 rounded-2xl p-6 max-w-sm w-full shadow-lg"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" /> Settle Shared Debts
              </h3>
              <button onClick={() => setIsSettling(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordSettlement} className="space-y-4">
              <div>
                <label className="block text-xxs font-semibold text-gray-400 uppercase">Paid By (Debtor)</label>
                <select
                  value={settleFrom}
                  onChange={e => setSettleFrom(e.target.value)}
                  className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-hidden text-gray-700 focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="">Select debtor...</option>
                  {group.members.map(mId => {
                    const u = allUsers.find(usr => usr.id === mId);
                    return <option key={mId} value={mId}>{u ? `${u.firstName} ${u.lastName}` : 'Unknown'}</option>;
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xxs font-semibold text-gray-400 uppercase">Paid To (Creditor)</label>
                <select
                  value={settleTo}
                  onChange={e => setSettleTo(e.target.value)}
                  className="mt-1 block w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-hidden text-gray-700 focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="">Select creditor...</option>
                  {group.members.map(mId => {
                    const u = allUsers.find(usr => usr.id === mId);
                    return <option key={mId} value={mId}>{u ? `${u.firstName} ${u.lastName}` : 'Unknown'}</option>;
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xxs font-semibold text-gray-400 uppercase">Cash Amount Paid ({cs})</label>
                <div className="mt-1 relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-xs text-gray-400 font-bold">{cs}</div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={settleAmount}
                    onChange={e => setSettleAmount(e.target.value)}
                    className="block w-full pl-7 pr-3 py-2 border border-gray-200 rounded-xl text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsSettling(false)}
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

      {/* DETAIL MODAL: TRANSACTION SPLITS BREAKDOWN */}
      <AnimatePresence>
        {viewingExpense && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white border border-gray-150 rounded-2xl p-6 max-w-md w-full shadow-lg"
            >
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-100">
                <div>
                  <h3 className="text-base font-bold text-gray-900 leading-tight">{viewingExpense.description}</h3>
                  <p className="text-xxs text-gray-400 mt-1">Transaction Category: {viewingExpense.category} • {viewingExpense.date}</p>
                </div>
                <button onClick={() => setViewingExpense(null)} className="text-gray-400 hover:text-gray-600">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex justify-between items-center bg-gray-50 p-3 rounded-xl">
                  <span className="text-gray-500 text-xs font-semibold">Total Shared Amount:</span>
                  <span className="font-extrabold font-mono text-gray-900 text-base">{cs}{viewingExpense.amount.toFixed(2)}</span>
                </div>

                <div>
                  <span className="text-xxs font-bold text-gray-400 uppercase tracking-wider mb-2 block">Splitted Shares</span>
                  <div className="space-y-2.5 max-h-[180px] overflow-y-auto pr-1">
                    {viewingExpense.splits.map(split => {
                      const uObj = allUsers.find(usr => usr.id === split.userId);
                      return (
                        <div key={split.userId} className="flex justify-between items-center text-xs">
                          <span className="text-gray-700 font-medium">{uObj ? `${uObj.firstName} ${uObj.lastName}` : 'Unknown Member'}</span>
                          <div className="flex items-center gap-2">
                            {split.percentage !== undefined && <span className="text-[10px] text-gray-400 font-mono">({split.percentage}%)</span>}
                            {split.share !== undefined && <span className="text-[10px] text-gray-400 font-mono">({split.share} share)</span>}
                            <span className="font-semibold text-gray-800 font-mono">{cs}{split.amount.toFixed(2)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {viewingExpense.receiptUrl && (
                  <div className="pt-3 border-t border-gray-100">
                    <span className="text-xxs font-bold text-gray-400 uppercase tracking-wider mb-2 block">Attached Receipt File</span>
                    <div className="border border-gray-200 p-2 rounded-xl flex items-center justify-between gap-4 bg-gray-50">
                      <div className="flex items-center gap-2 max-w-[200px] truncate">
                        <img src={viewingExpense.receiptUrl} className="w-8 h-8 rounded-lg object-cover shrink-0" alt="receipt thumbnail" />
                        <span className="text-xxs text-gray-500 font-mono truncate">{viewingExpense.receiptName || 'receipt_file.jpg'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.open(viewingExpense.receiptUrl)}
                        className="px-2.5 py-1 bg-white hover:bg-gray-100 text-[10px] font-bold text-gray-600 border border-gray-200 rounded-lg transition"
                      >
                        Open Full
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* EXPENSE MODAL CONTROLLER */}
      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        currentUser={currentUser}
        group={group}
        expenseToEdit={expenseToEdit}
        onSaveSuccess={loadGroupDetails}
      />
    </div>
  );
};
