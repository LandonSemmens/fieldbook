/** Call, from any page: the phone dials, and Calls opens with them on the line so what happened is one tap. */
import { createContext, type ReactNode, useContext } from 'react';
import { Icon } from '../components/icons';

export const StartCallContext = createContext<((leadId: string) => void) | null>(null);

export function CallLink({ leadId, name, phone, className, children }: { leadId: string; name: string; phone: string; className?: string; children?: ReactNode }) {
  const start = useContext(StartCallContext);
  return (
    <a className={className ?? 'fb-who__call'} href={`tel:${phone}`} aria-label={`Call ${name}`} onClick={() => start?.(leadId)}>
      {children ?? <Icon name="calls" size={18} />}
    </a>
  );
}
