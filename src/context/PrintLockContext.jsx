import React, { createContext, useContext, useState, useEffect } from 'react';

const PrintLockContext = createContext(null);

const STORAGE_KEY = 'dcc_locked_print_rows';

export function PrintLockProvider({ children }) {
  const [lockedPrintRows, setLockedPrintRows] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse locked print rows:', e);
    }
    return [];
  });

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lockedPrintRows));
    } catch (e) {
      console.warn('Failed to save locked print rows:', e);
    }
  }, [lockedPrintRows]);

  const lockRow = (row) => {
    if (!row || !row.id) return;
    setLockedPrintRows((prev) => {
      const exists = prev.some((r) => r.id === row.id);
      if (exists) {
        return prev.map((r) => (r.id === row.id ? { ...r, ...row, lockedAt: Date.now() } : r));
      }
      return [...prev, { ...row, lockedAt: Date.now() }];
    });
  };

  const unlockRow = (id) => {
    setLockedPrintRows((prev) => prev.filter((r) => r.id !== id));
  };

  const clearLockedRows = () => {
    setLockedPrintRows([]);
  };

  const isRowLocked = (id) => {
    return lockedPrintRows.some((r) => r.id === id);
  };

  return (
    <PrintLockContext.Provider
      value={{
        lockedPrintRows,
        lockRow,
        unlockRow,
        clearLockedRows,
        isRowLocked,
        // Backward-compatibility aliases
        lockedPrintItems: lockedPrintRows,
        lockItem: lockRow,
        unlockItem: unlockRow,
        clearLockedItems: clearLockedRows
      }}
    >
      {children}
    </PrintLockContext.Provider>
  );
}

export function usePrintLock() {
  const context = useContext(PrintLockContext);
  if (!context) {
    throw new Error('usePrintLock must be used within a PrintLockProvider');
  }
  return context;
}
