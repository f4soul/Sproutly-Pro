import React, { createContext, useContext, ReactNode, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../config/db';
import { Deposit } from '../types';

interface DepositsContextType {
  deposits: Deposit[];
  isDepositsLoading: boolean;
}

const DepositsContext = createContext<DepositsContextType | null>(null);

export const DepositsProvider = ({ children }: { children: ReactNode }) => {
  const depositsData = useLiveQuery(() => db.deposits.toArray());
  const deposits = useMemo(() => depositsData || [], [depositsData]);
  const isDepositsLoading = depositsData === undefined;

  return (
    <DepositsContext.Provider value={{ deposits, isDepositsLoading }}>
      {children}
    </DepositsContext.Provider>
  );
};

export const useDeposits = () => {
  const context = useContext(DepositsContext);
  if (!context) throw new Error('useDeposits must be used within a DepositsProvider');
  return context;
};
