import type { ReactNode } from 'react';

import { Link2 } from 'lucide-react';
import { join } from '@moondreamsdev/dreamer-ui/utils';

export interface WalletPassRow {
  label: string;
  value: ReactNode;
}

interface WalletPassFrontProps {
  /** The card's background; its text is always white. */
  color: string;
  logo: ReactNode;
  title: string;
  subheader: string;
  header: ReactNode;
  rows?: readonly WalletPassRow[];
  detail?: WalletPassRow | null;
  footer?: ReactNode;
  /** Google's "[TEST ONLY]" mark in the top corner. */
  isTestOnly?: boolean;
  className?: string;
}

/** The front of a Google Wallet generic pass as Android's current template draws it (logo, title, subheader and header centred; each row's second item right-aligned), from the same fields the pass is built from. A picture only: nothing in it is focusable. */
export function WalletPassFront({
  color,
  logo,
  title,
  subheader,
  header,
  rows = [],
  detail = null,
  footer = null,
  isTestOnly = false,
  className,
}: WalletPassFrontProps) {
  return (
    <div
      className={join(
        'mx-auto w-full max-w-90 space-y-5 rounded-[28px] p-5 text-white shadow-md',
        className,
      )}
      style={{ backgroundColor: color }}
    >
      <div className='relative flex flex-col items-center gap-2 text-center'>
        {isTestOnly && (
          <span className='absolute top-0 right-0 text-[11px] tracking-wide text-white/80'>
            [TEST ONLY]
          </span>
        )}
        <span className='flex size-10 items-center justify-center overflow-hidden rounded-full bg-white/15'>
          {logo}
        </span>
        <span className='text-sm font-medium break-words'>{title}</span>
      </div>
      <div className='text-center'>
        <p className='text-[13px] text-white/80'>{subheader}</p>
        <p className='text-3xl leading-tight font-medium tracking-tight tabular-nums'>
          {header}
        </p>
      </div>
      {rows.length > 0 && (
        <dl className='grid grid-cols-2 gap-x-4 gap-y-4'>
          {rows.map(({ label, value }, index) => (
            <div
              key={`${label}-${index}`}
              className={join('min-w-0', index % 2 === 1 && 'text-right')}
            >
              <dt className='line-clamp-2 text-[13px] text-white/80'>
                {label}
              </dt>
              <dd className='text-base break-words tabular-nums'>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {detail && (
        <div>
          <p className='text-[13px] text-white/80'>{detail.label}</p>
          <p className='text-base break-words'>{detail.value}</p>
        </div>
      )}
      {footer && <p className='text-xs text-white/80'>{footer}</p>}
    </div>
  );
}

export interface WalletPassSection {
  header: string;
  body: ReactNode;
}

interface WalletPassBackProps {
  /** The pass's colour, drawn as the banner Wallet puts above the details. */
  color: string;
  logo: ReactNode;
  title: string;
  sections: readonly WalletPassSection[];
  links?: readonly string[];
  className?: string;
}

/** The details view behind a Google Wallet pass: the pass's colour banner, its text sections (plain left-aligned text, header over body), then its links with Wallet's link icon. A picture only: the links are not interactive. */
export function WalletPassBack({
  color,
  logo,
  title,
  sections,
  links = [],
  className,
}: WalletPassBackProps) {
  return (
    <div
      className={join(
        'border-border bg-card text-card-foreground divide-border mx-auto w-full max-w-90 divide-y overflow-hidden rounded-[28px] border shadow-md',
        className,
      )}
    >
      <div
        className='flex items-center gap-3 px-5 py-4 text-white'
        style={{ backgroundColor: color }}
      >
        <span className='flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15'>
          {logo}
        </span>
        <span className='min-w-0 text-base font-medium break-words'>
          {title}
        </span>
      </div>
      {sections.map(({ header, body }, index) => (
        <div key={`${header}-${index}`} className='space-y-0.5 px-5 py-3'>
          <p className='text-muted-foreground text-xs'>{header}</p>
          <p className='text-[15px] break-words whitespace-pre-line'>{body}</p>
        </div>
      ))}
      {links.map((text, index) => (
        <div
          key={`${text}-${index}`}
          className='text-primary flex items-center gap-3 px-5 py-3 text-[15px]'
        >
          <Link2 className='size-4 shrink-0' aria-hidden='true' />
          <span className='min-w-0 break-words'>{text}</span>
        </div>
      ))}
    </div>
  );
}
