import { useRef } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Search, X } from 'lucide-react';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  className?: string;
}

/** A filled, roomy search field with a magnifier and its own clear button (the browser's is hidden in `index.css`), so it reads as the screen's one place to type. Use it for every list or picker search. */
function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  className,
}: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasText = value !== '';

  return (
    <div className={join('relative', className)}>
      <Search
        className='text-muted-foreground pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2'
        aria-hidden='true'
      />
      <Input
        ref={inputRef}
        type='search'
        variant='solid'
        rounded='full'
        className={join('h-12 pl-12! text-base', hasText && 'pr-12!')}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {hasText && (
        <Button
          type='button'
          variant='tertiary'
          size='icon'
          rounded='full'
          aria-label='Clear search'
          title='Clear search'
          className='text-muted-foreground! hover:text-foreground! absolute top-1/2 right-1 size-10 -translate-y-1/2 p-0'
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <X className='h-5 w-5' aria-hidden='true' />
        </Button>
      )}
    </div>
  );
}

export default SearchInput;
