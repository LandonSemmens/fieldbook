import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'secondary' | 'primary' | 'action' | 'dashed' | 'late';

/** primary = ink, action = blue (48 px), secondary = white with an Edge border, dashed = "+ New call". */
export function Button({
  variant = 'secondary',
  block = false,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; block?: boolean }) {
  const cls = ['fb-btn', variant === 'secondary' ? '' : `fb-btn--${variant}`, block ? 'fb-btn--block' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return <button type={type} className={cls} {...rest} />;
}
