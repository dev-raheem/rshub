'use client';

import { ImageOff } from 'lucide-react';
import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';
import { cn, imageSrc } from '@/lib/utils';

/** next/image with a graceful branded fallback when the source is missing or fails. */
export function SmartImage({ src, alt, className, ...props }: Omit<ImageProps, 'src'> & { src: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={cn('flex items-center justify-center bg-gradient-to-br from-brand-50 to-accent-50 text-brand-300', className)} role="img" aria-label={alt}>
        <ImageOff className="size-8" aria-hidden />
      </div>
    );
  }
  return <Image src={imageSrc(src)} alt={alt} className={className} onError={() => setFailed(true)} {...props} />;
}
