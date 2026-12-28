import { create } from 'zustand';

// The Switch business modal opens over whatever screen you're on (mounted once in the root layout).
// 'add' opens it straight on the add-a-business form.
type SwitchBusinessModalState = {
  isOpen: boolean;
  startAdding: boolean;
  open: (mode?: 'list' | 'add') => void;
  close: () => void;
};

export const useSwitchBusinessModal = create<SwitchBusinessModalState>((set) => ({
  isOpen: false,
  startAdding: false,
  open: (mode = 'list') => set({ isOpen: true, startAdding: mode === 'add' }),
  close: () => set({ isOpen: false, startAdding: false }),
}));

export const openSwitchBusiness = (mode: 'list' | 'add' = 'list') => useSwitchBusinessModal.getState().open(mode);
