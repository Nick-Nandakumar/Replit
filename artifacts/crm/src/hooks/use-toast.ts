// Simple toast hook for UI feedback
import { useState, useEffect } from 'react';

type ToastProps = {
  title: string;
  description?: string;
  variant?: 'default' | 'destructive';
};

export function useToast() {
  const [toasts, setToasts] = useState<ToastProps[]>([]);

  const toast = (props: ToastProps) => {
    setToasts((prev) => [...prev, props]);
    // In a real implementation this would trigger a global context or pub/sub system.
    // For this simple fallback, we just log it to ensure it's recorded if no toaster UI is mounted.
    console.log(`[Toast] ${props.title}: ${props.description}`);
  };

  return { toast, toasts };
}
