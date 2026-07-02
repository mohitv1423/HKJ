import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, DollarSign, Calendar, Tag, User, Hash, Percent, Paperclip, Eye, RefreshCw, Info } from 'lucide-react';
import { User as UserType, Group, Expense, Category, SplitType, Split } from '../types';
import { db } from '../db';
import { useNotification } from './Notification';

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserType;
  group: Group;
  expenseToEdit?: Expense | null; // If editing
  onSaveSuccess: () => void;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  group,
  expenseToEdit,
  onSaveSuccess,
}) => {
  const { showNotification } = useNotification();
  const cs = db.getCurrencySymbol();
  
  // Database references
  const [allUsers, setAllUsers] = useState<UserType[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  
  // Form fields
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paidBy, setPaidBy] = useState(currentUser.id);
  const [category, setCategory] = useState('');
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');

  // Splitting inputs: maps user ID to their split input (checkbox state, dollar amount, percentage, or share)
  const [selectedSplitUsers, setSelectedSplitUsers] = useState<Record<string, boolean>>({});
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [shares, setShares] = useState<Record<string, string>>({});

  // Receipt upload
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [receiptName, setReceiptName] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);

  // Load basic data
  useEffect(() => {
    setAllUsers(db.getUsers());
    const cats = db.getCategories();
    setCategories(cats);
    if (cats.length > 0 && !category) {
      setCategory(cats[0].name);
    }
  }, []);

  // Initialize form for adding/editing
  useEffect(() => {
    if (isOpen) {
      // Pre-select all members for equal split
      const initialChecked: Record<string, boolean> = {};
      const initialExact: Record<string, string> = {};
      const initialPercent: Record<string, string> = {};
      const initialShares: Record<string, string> = {};

      group.members.forEach(mId => {
        initialChecked[mId] = true;
        initialExact[mId] = '';
        initialPercent[mId] = (100 / group.members.length).toFixed(1);
        initialShares[mId] = '1';
      });

      if (expenseToEdit) {
        // Mode: Edit
        setDescription(expenseToEdit.description);
        setAmount(expenseToEdit.amount);
        setDate(expenseToEdit.date);
        setPaidBy(expenseToEdit.paidBy);
        setCategory(expenseToEdit.category);
        setSplitType(expenseToEdit.splitType);
        setReceiptUrl(expenseToEdit.receiptUrl);
        setReceiptName(expenseToEdit.receiptName);

        // Map splits back
        const editingChecked: Record<string, boolean> = {};
        group.members.forEach(m => { editingChecked[m] = false; }); // default unchecked

        expenseToEdit.splits.forEach(s => {
          editingChecked[s.userId] = true;
          if (expenseToEdit.splitType === 'EXACT') {
            initialExact[s.userId] = s.amount.toString();
          } else if (expenseToEdit.splitType === 'PERCENTAGE') {
            initialPercent[s.userId] = s.percentage ? s.percentage.toString() : '0';
          } else if (expenseToEdit.splitType === 'SHARES') {
            initialShares[s.userId] = s.share ? s.share.toString() : '1';
          }
        });

        setSelectedSplitUsers(editingChecked);
        setExactAmounts(initialExact);
        setPercentages(initialPercent);
        setShares(initialShares);
      } else {
        // Mode: Create New
        setDescription('');
        setAmount('');
        setDate(new Date().toISOString().split('T')[0]);
        setPaidBy(currentUser.id);
        if (categories.length > 0) {
          setCategory(categories[0].name);
        }
        setSplitType('EQUAL');
        setReceiptUrl(undefined);
        setReceiptName(undefined);
        setSelectedSplitUsers(initialChecked);
        setExactAmounts(initialExact);
        setPercentages(initialPercent);
        setShares(initialShares);
      }
    }
  }, [isOpen, expenseToEdit, group, categories]);

  if (!isOpen) return null;

  // Handle receipt simulation (convert file upload to base64 so we can save and preview locally)
  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setReceiptName(file.name);

    const reader = new FileReader();
    reader.onloadend = () => {
      setReceiptUrl(reader.result as string);
      setUploading(false);
      showNotification('Receipt attached successfully!', 'success');
    };
    reader.onerror = () => {
      setUploading(false);
      showNotification('Error reading file', 'error');
    };
    reader.readAsDataURL(file);
  };

  // Compute calculated splits based on current states
  const calculateFinalSplits = (totalAmount: number): Split[] => {
    const splits: Split[] = [];

    if (splitType === 'EQUAL') {
      const activeIds = Object.keys(selectedSplitUsers).filter(id => selectedSplitUsers[id]);
      if (activeIds.length === 0) return [];
      
      const equalShare = Number((totalAmount / activeIds.length).toFixed(2));
      let distributed = 0;

      activeIds.forEach((id, idx) => {
        // Adjust final item for rounding errors
        const isLast = idx === activeIds.length - 1;
        const currentShare = isLast ? Number((totalAmount - distributed).toFixed(2)) : equalShare;
        distributed += currentShare;

        splits.push({
          userId: id,
          amount: currentShare,
        });
      });
    } 
    else if (splitType === 'EXACT') {
      group.members.forEach(id => {
        const amt = Number(exactAmounts[id]) || 0;
        if (amt > 0) {
          splits.push({
            userId: id,
            amount: Number(amt.toFixed(2)),
          });
        }
      });
    } 
    else if (splitType === 'PERCENTAGE') {
      let distributed = 0;
      group.members.forEach((id, idx) => {
        const pct = Number(percentages[id]) || 0;
        if (pct > 0) {
          const isLast = idx === group.members.length - 1; // Wait, we distribute on percentage
          const shareAmt = Number(((pct / 100) * totalAmount).toFixed(2));
          distributed += shareAmt;

          splits.push({
            userId: id,
            amount: shareAmt,
            percentage: pct,
          });
        }
      });
    } 
    else if (splitType === 'SHARES') {
      const totalShares = group.members.reduce((sum, id) => sum + (Number(shares[id]) || 0), 0);
      if (totalShares > 0) {
        let distributed = 0;
        const activeMembers = group.members.filter(id => (Number(shares[id]) || 0) > 0);

        activeMembers.forEach((id, idx) => {
          const sh = Number(shares[id]) || 0;
          const isLast = idx === activeMembers.length - 1;
          const shareAmt = isLast 
            ? Number((totalAmount - distributed).toFixed(2)) 
            : Number(((sh / totalShares) * totalAmount).toFixed(2));
          
          distributed += shareAmt;

          splits.push({
            userId: id,
            amount: shareAmt,
            share: sh,
          });
        });
      }
    }

    return splits;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    if (!description) {
      showNotification('Please enter an expense description', 'error');
      return;
    }

    const totalVal = Number(amount);
    if (!amount || isNaN(totalVal) || totalVal <= 0) {
      showNotification('Please enter a valid expense amount (> 0)', 'error');
      return;
    }

    // Calculate splits
    const finalSplits = calculateFinalSplits(totalVal);
    if (finalSplits.length === 0) {
      showNotification('Splits must be assigned to at least one person', 'error');
      return;
    }

    // Verification and validation for strict splits if enabled
    const settings = db.getSettings();
    if (settings.enforceStrictSplits) {
      const sumOfSplits = Number(finalSplits.reduce((sum, s) => sum + s.amount, 0).toFixed(2));
      if (Math.abs(sumOfSplits - totalVal) > 0.02) {
        showNotification(`Strict Mode: Splitted total (${cs}${sumOfSplits}) must equal the expense total (${cs}${totalVal})`, 'error');
        return;
      }

      if (splitType === 'PERCENTAGE') {
        const sumPct = group.members.reduce((sum, id) => sum + (Number(percentages[id]) || 0), 0);
        if (Math.abs(sumPct - 100) > 0.01) {
          showNotification('Strict Mode: Percentages must equal exactly 100%', 'error');
          return;
        }
      }
    }

    const expensesList = db.getExpenses();

    if (expenseToEdit) {
      // Secure check: Only creator of the expense can edit it
      if (expenseToEdit.createdBy !== currentUser.id) {
        showNotification('Security Access Denied: You can only edit your own expenses', 'error');
        return;
      }

      // Update existing expense
      const updated = expensesList.map(exp => {
        if (exp.id === expenseToEdit.id) {
          return {
            ...exp,
            description,
            amount: totalVal,
            date,
            paidBy,
            splitType,
            splits: finalSplits,
            category,
            receiptUrl,
            receiptName,
          };
        }
        return exp;
      });

      db.saveExpenses(updated);
      db.logAction(
        currentUser.id,
        `${currentUser.firstName} ${currentUser.lastName}`,
        'EXPENSE_EDITED',
        `Modified expense "${description}" (${cs}${totalVal.toFixed(2)}) inside Group: "${group.name}".`
      );
      showNotification('Expense modified successfully', 'success');
    } else {
      // Create new expense
      const newExpense: Expense = {
        id: 'e-' + Math.random().toString(36).substring(2, 11),
        groupId: group.id,
        description,
        amount: totalVal,
        date,
        paidBy,
        splitType,
        splits: finalSplits,
        category,
        receiptUrl,
        receiptName,
        createdBy: currentUser.id,
        createdAt: new Date().toISOString(),
      };

      db.saveExpenses([...expensesList, newExpense]);
      db.logAction(
        currentUser.id,
        `${currentUser.firstName} ${currentUser.lastName}`,
        'EXPENSE_CREATED',
        `Logged a new expense "${description}" (${cs}${totalVal.toFixed(2)}) inside Group: "${group.name}".`
      );
      showNotification('Expense recorded successfully', 'success');
    }

    onSaveSuccess();
    onClose();
  };

  // Helper variables for live split visual calculations in modal
  const liveTotal = Number(amount) || 0;
  const liveSplits = calculateFinalSplits(liveTotal);
  const liveSplitSum = liveSplits.reduce((sum, s) => sum + s.amount, 0);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center bg-black/50 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="bg-white rounded-3xl shadow-xl border border-gray-150 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <div>
            <h3 className="text-base font-bold text-gray-900 font-sans">
              {expenseToEdit ? 'Modify Shared Expense' : 'Log Shared Expense'}
            </h3>
            <p className="text-xxs text-gray-500 font-medium">Group: {group.name}</p>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Core Info Input */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Description</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <Tag className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="e.g. Weekly Groceries"
                  className="block w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Total Shared Amount ({cs})</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 font-bold font-mono">
                  {cs}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={e => setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                  placeholder="0.00"
                  className="block w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Transaction Date</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <Calendar className="w-4 h-4" />
                </div>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Payer (Paid By)</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                  <User className="w-4 h-4" />
                </div>
                <select
                  value={paidBy}
                  onChange={e => setPaidBy(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-gray-700 focus:border-emerald-500"
                >
                  {group.members.map(mId => {
                    const uObj = allUsers.find(u => u.id === mId);
                    return (
                      <option key={mId} value={mId}>
                        {uObj ? `${uObj.firstName} ${uObj.lastName}` : 'Unknown Member'}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Split Category</label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="block w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-gray-700 focus:border-emerald-500"
              >
                {categories.map(cat => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Split Method</label>
              <select
                value={splitType}
                onChange={e => setSplitType(e.target.value as SplitType)}
                className="block w-full px-3 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 text-gray-700 focus:border-emerald-500 font-bold font-sans"
              >
                <option value="EQUAL">Equally</option>
                <option value="EXACT">Exact Amounts</option>
                <option value="PERCENTAGE">Percentages</option>
                <option value="SHARES">Shares</option>
              </select>
            </div>
          </div>

          {/* Dynamic Split Calculators */}
          <div className="p-4 bg-gray-50 border border-gray-150 rounded-2xl">
            <h4 className="text-xxs font-bold text-gray-400 uppercase tracking-wider mb-3">Adjust Splits among Members</h4>

            {splitType === 'EQUAL' && (
              <div className="space-y-2">
                <p className="text-xxs text-gray-500 leading-tight mb-2">Select members who are sharing this expense. It will divide equally.</p>
                {group.members.map(mId => {
                  const mUser = allUsers.find(u => u.id === mId);
                  if (!mUser) return null;
                  return (
                    <label key={mId} className="flex items-center justify-between p-2 bg-white rounded-xl border border-gray-200 cursor-pointer hover:border-emerald-300 transition text-sm">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!!selectedSplitUsers[mId]}
                          onChange={() => setSelectedSplitUsers(prev => ({ ...prev, [mId]: !prev[mId] }))}
                          className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span className="font-medium text-gray-800">{mUser.firstName} {mUser.lastName}</span>
                      </div>
                      <span className="font-mono text-xs font-semibold text-gray-600">
                        {selectedSplitUsers[mId] && liveTotal > 0
                          ? `${cs}${(liveSplits.find(s => s.userId === mId)?.amount || 0).toFixed(2)}`
                          : `${cs}0.00`}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {splitType === 'EXACT' && (
              <div className="space-y-3">
                <p className="text-xxs text-gray-500 leading-tight mb-2">Input the exact dollar amount that each member owes.</p>
                {group.members.map(mId => {
                  const mUser = allUsers.find(u => u.id === mId);
                  if (!mUser) return null;
                  return (
                    <div key={mId} className="flex items-center justify-between gap-4 p-2 bg-white rounded-xl border border-gray-200 text-sm">
                      <span className="font-medium text-gray-800">{mUser.firstName} {mUser.lastName}</span>
                      <div className="relative max-w-[120px]">
                        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-xs text-gray-400 font-bold">{cs}</div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={exactAmounts[mId] || ''}
                          onChange={e => setExactAmounts(prev => ({ ...prev, [mId]: e.target.value }))}
                          placeholder="0.00"
                          className="block w-full pl-6 pr-2 py-1 border border-gray-200 rounded-lg text-xs font-semibold text-right focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {splitType === 'PERCENTAGE' && (
              <div className="space-y-3">
                <p className="text-xxs text-gray-500 leading-tight mb-2">Assign percentages to each member. Must equal exactly 100%.</p>
                {group.members.map(mId => {
                  const mUser = allUsers.find(u => u.id === mId);
                  if (!mUser) return null;
                  return (
                    <div key={mId} className="flex items-center justify-between gap-4 p-2 bg-white rounded-xl border border-gray-200 text-sm">
                      <div className="flex flex-col">
                        <span className="font-medium text-gray-800">{mUser.firstName} {mUser.lastName}</span>
                        <span className="text-[10px] text-gray-400 font-mono font-medium">
                          Calculated: {cs}{((Number(percentages[mId]) || 0) / 100 * liveTotal).toFixed(2)}
                        </span>
                      </div>
                      <div className="relative max-w-[100px]">
                        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-xs text-gray-400 font-bold">%</div>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={percentages[mId] || ''}
                          onChange={e => setPercentages(prev => ({ ...prev, [mId]: e.target.value }))}
                          placeholder="0"
                          className="block w-full pr-6 pl-2 py-1 border border-gray-200 rounded-lg text-xs font-semibold text-right focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {splitType === 'SHARES' && (
              <div className="space-y-3">
                <p className="text-xxs text-gray-500 leading-tight mb-2">Assign shares to each member (e.g. Alice has 2 shares, Bob has 1 share).</p>
                {group.members.map(mId => {
                  const mUser = allUsers.find(u => u.id === mId);
                  if (!mUser) return null;
                  return (
                    <div key={mId} className="flex items-center justify-between gap-4 p-2 bg-white rounded-xl border border-gray-200 text-sm">
                      <div className="flex flex-col">
                        <span className="font-medium text-gray-800">{mUser.firstName} {mUser.lastName}</span>
                        <span className="text-[10px] text-gray-400 font-mono font-medium">
                          Calculated: {cs}{(liveSplits.find(s => s.userId === mId)?.amount || 0).toFixed(2)}
                        </span>
                      </div>
                      <div className="relative max-w-[100px]">
                        <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none text-xs text-gray-400 font-bold">share</div>
                        <input
                          type="number"
                          min="0"
                          value={shares[mId] || ''}
                          onChange={e => setShares(prev => ({ ...prev, [mId]: e.target.value }))}
                          placeholder="1"
                          className="block w-full pr-12 pl-2 py-1 border border-gray-200 rounded-lg text-xs font-semibold text-right focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 font-mono"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Sum Verification footer inside box */}
            {liveTotal > 0 && (
              <div className="mt-4 pt-3 border-t border-gray-200 flex items-center justify-between text-xs font-medium">
                <span className="text-gray-500">Distributed Sum:</span>
                <span className={Math.abs(liveSplitSum - liveTotal) > 0.02 ? 'text-amber-600' : 'text-emerald-600'}>
                  {cs}{liveSplitSum.toFixed(2)} of {cs}{liveTotal.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          {/* Receipt Upload UI */}
          <div>
            <label className="block text-xxs font-bold text-gray-400 uppercase tracking-wider mb-1">Shared Transaction Receipt</label>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 border border-dashed border-gray-300 hover:border-emerald-500 p-4 rounded-xl bg-gray-50 hover:bg-emerald-50/20 cursor-pointer transition flex-1 justify-center text-sm">
                <Paperclip className="w-4 h-4 text-gray-500" />
                <span className="text-gray-600 font-medium">{receiptName ? 'Change Receipt' : 'Attach File or Image'}</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleReceiptChange}
                  className="hidden"
                />
              </label>
              
              {uploading && <RefreshCw className="animate-spin w-5 h-5 text-emerald-600 shrink-0" />}

              {receiptUrl && !uploading && (
                <div className="relative w-12 h-12 rounded-lg border border-gray-200 overflow-hidden shrink-0 group">
                  <img src={receiptUrl} alt="Receipt preview" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition cursor-pointer" onClick={() => window.open(receiptUrl)}>
                    <Eye className="w-4 h-4 text-white" />
                  </div>
                </div>
              )}
            </div>
            {receiptName && (
              <p className="text-xxs text-gray-400 font-mono mt-1 flex items-center gap-1">
                <span>Attached: {receiptName}</span>
                <button type="button" onClick={() => { setReceiptUrl(undefined); setReceiptName(undefined); }} className="text-rose-500 hover:underline">Remove</button>
              </p>
            )}
          </div>

          {/* Buttons Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 rounded-xl text-sm font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition shadow-xs"
            >
              Save Expense
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
