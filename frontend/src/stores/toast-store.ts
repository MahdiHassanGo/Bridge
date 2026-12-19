import { create } from "zustand";

export type ToastTone = "success" | "error" | "info";

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ToastState {
  toasts: Toast[];
  show: (tone: ToastTone, message: string) => number;
  dismiss: (id: number) => void;
  clear: () => void;
}

const MAX_VISIBLE = 4;
let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  show: (tone, message) => {
    const id = nextId++;
    set((state) => ({
      toasts: [...state.toasts, { id, tone, message }].slice(-MAX_VISIBLE),
    }));
    return id;
  },
  dismiss: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    })),
  clear: () => set({ toasts: [] }),
}));

/**
 * Show a short message in the corner of the screen from anywhere in the app.
 *
 *   toast.success("Lead created.");
 *   toast.error("Unable to reach the server.");
 *
 * `<Toaster />` (mounted once in the dashboard layout) renders them.
 */
export const toast = {
  success: (message: string) =>
    useToastStore.getState().show("success", message),
  error: (message: string) => useToastStore.getState().show("error", message),
  info: (message: string) => useToastStore.getState().show("info", message),
};
