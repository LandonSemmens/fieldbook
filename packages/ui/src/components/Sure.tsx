import { type ReactNode, useEffect, useState } from 'react';
import { Button, type ButtonVariant } from './Button';

/** For anything that matters: the first tap turns it red and asks, the second does it. Forgets after 5 seconds. */
export function SureButton({ children, sure, onSure, disabled, variant = 'secondary' }: { children: ReactNode; /** What the second tap says: "Tap again to remove Casey". */ sure: string; onSure: () => void; disabled?: boolean; variant?: ButtonVariant }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 5000);
    return () => clearTimeout(t);
  }, [asking]);
  return (
    <Button
      variant={asking ? 'late' : variant}
      disabled={disabled}
      onClick={() => {
        if (!asking) return setAsking(true);
        setAsking(false);
        onSure();
      }}
    >
      {asking ? sure : children}
    </Button>
  );
}
