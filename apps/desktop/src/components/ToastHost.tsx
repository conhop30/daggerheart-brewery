import { useEffect, useState } from 'react';
import { onToastsChange, dismissToast, type ToastItem } from '../lib/toast';
import './ToastHost.css';

// Draws whatever lib/toast's toast() calls are currently showing — a quiet
// stack in the corner that dismisses itself after a few seconds or on
// click. Mounted once for the whole app (main.tsx), the non-blocking
// counterpart to ConfirmHost.
export default function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => onToastsChange(setItems), []);

  if (items.length === 0) return null;
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className="toast-host__item" onClick={() => dismissToast(item.id)}>
          <span className="toast-host__message">{item.message}</span>
          <button
            type="button"
            className="toast-host__dismiss"
            aria-label="Dismiss"
            onClick={(e) => {
              e.stopPropagation();
              dismissToast(item.id);
            }}
          >
            &times;
          </button>
        </div>
      ))}
    </div>
  );
}
