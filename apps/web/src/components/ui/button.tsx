import { Slot } from 'radix-ui';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Spinner } from './spinner';

const variants = {
  primary: 'bg-accent-500 text-white shadow-sm hover:bg-accent-600 active:bg-accent-700',
  secondary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800',
  navy: 'bg-navy-900 text-white hover:bg-navy-800',
  outline: 'border border-gray-300 bg-white text-navy-900 hover:border-brand-600 hover:text-brand-700',
  ghost: 'text-navy-800 hover:bg-gray-100',
  link: 'text-brand-600 underline-offset-4 hover:underline px-0 h-auto',
  danger: 'bg-danger-500 text-white hover:brightness-95',
  subtle: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
} as const;

const sizes = {
  sm: 'h-8 px-3 text-sm rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-12 px-6 text-base rounded-xl gap-2',
  icon: 'h-10 w-10 rounded-xl',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  /** render the child element (e.g. <Link>) with button styles */
  asChild?: boolean;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, asChild, fullWidth, className, children, disabled, ...props },
  ref,
) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center font-semibold whitespace-nowrap transition-colors duration-150 select-none',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        fullWidth && 'w-full',
        className,
      )}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Spinner className="size-4" />}
          {children}
        </>
      )}
    </Comp>
  );
});
