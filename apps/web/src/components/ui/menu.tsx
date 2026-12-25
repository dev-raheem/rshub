'use client';

import { DropdownMenu as M } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Menu({ trigger, children, align = 'end' }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' | 'center' }) {
  return (
    <M.Root modal={false}>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content
          align={align}
          sideOffset={8}
          className="z-50 min-w-56 rounded-xl border border-gray-100 bg-white p-1.5 shadow-pop data-[state=open]:animate-pop"
        >
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

export function MenuItem({ children, onSelect, className, danger }: { children: ReactNode; onSelect?: () => void; className?: string; danger?: boolean }) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 outline-none data-[highlighted]:bg-gray-100 [&_svg]:size-4 [&_svg]:text-gray-500',
        danger && 'text-danger-500 [&_svg]:text-danger-500',
        className,
      )}
    >
      {children}
    </M.Item>
  );
}

export function MenuLinkItem({ children, asChild = true }: { children: ReactNode; asChild?: boolean }) {
  return (
    <M.Item
      asChild={asChild}
      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 outline-none data-[highlighted]:bg-gray-100 [&_svg]:size-4 [&_svg]:text-gray-500"
    >
      {children}
    </M.Item>
  );
}

export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-gray-100" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-3 py-1.5 text-xs font-semibold text-gray-500">{children}</M.Label>;
