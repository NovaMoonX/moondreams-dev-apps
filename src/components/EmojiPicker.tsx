import { useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SearchInput from '@/components/SearchInput';
import { getLastEmoji } from '@/utils/emojiUtils';

const EMOJI = [
  '🏠 home house rent mortgage',
  '🛒 groceries shopping cart food',
  '🍽️ dining restaurant eating out plate',
  '🍔 burger fast food lunch',
  '🍕 pizza takeout',
  '🍣 sushi',
  '☕ coffee cafe tea',
  '🍺 beer drinks bar',
  '🍷 wine',
  '🚗 car auto drive',
  '⛽ gas fuel petrol',
  '🚌 bus transit commute',
  '🚆 train rail',
  '🚲 bike bicycle',
  '✈️ plane flight travel trip',
  '🏖️ beach vacation holiday',
  '🧳 luggage travel',
  '🏕️ camping tent outdoors',
  '💡 light electricity power utilities',
  '💧 water',
  '🔥 heat fire gas',
  '📶 internet wifi',
  '📱 phone mobile',
  '💻 laptop computer tech',
  '🎮 games gaming',
  '🎬 movies film cinema streaming',
  '📺 tv television streaming',
  '🎵 music',
  '📚 books reading school',
  '🎓 education college tuition',
  '🏋️ gym fitness workout',
  '⚽ sport soccer football',
  '🎨 art hobby craft',
  '📷 camera photo',
  '🎟️ tickets events concert',
  '🎁 gift present',
  '🎄 christmas holidays tree',
  '🎂 birthday cake',
  '💍 wedding ring',
  '👶 baby child',
  '🧸 toy kids',
  '🐶 dog pet',
  '🐱 cat pet',
  '💊 medicine health pharmacy',
  '🦷 dentist teeth',
  '🏥 hospital doctor medical',
  '👓 glasses eyes vision',
  '💇 haircut hair salon',
  '💄 beauty makeup',
  '👕 clothes clothing shirt',
  '👟 shoes sneakers',
  '🧺 laundry',
  '🧹 cleaning',
  '🔧 repair maintenance tools',
  '🛠️ fix tools work',
  '🌱 garden plant',
  '🛋️ furniture couch sofa',
  '🛏️ bed bedroom',
  '📦 package delivery box moving',
  '🛡️ insurance protection shield',
  '💳 card credit payment',
  '💰 money savings bag',
  '🐷 piggy bank savings',
  '🏦 bank',
  '📈 investing growth stocks',
  '🧾 receipt tax bill',
  '🏛️ government tax',
  '⚖️ legal law',
  '💼 work business',
  '🚨 emergency alarm',
  '☂️ rainy day umbrella',
  '❤️ love charity heart',
  '🙏 giving donation church',
  '⭐ star favorite',
  '🎯 goal target',
  '🚀 rocket launch',
  '🌍 world earth',
  '🗓️ calendar date',
  '🔑 key lock',
].map((entry) => {
  const [emoji, ...words] = entry.split(' ');
  return { emoji, words: words.join(' ') };
});

interface EmojiPickerProps {
  value: string;
  onPick: (emoji: string) => void;
  onRemove?: () => void;
}

/** Suggested emoji with a search, and a box that takes any emoji from the keyboard. It draws in place, so the host swaps it in and out. */
function EmojiPicker({ value, onPick, onRemove }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = EMOJI.filter((entry) => entry.words.includes(needle));
  return (
    <div className='space-y-4'>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder='Search emoji'
      />
      {onRemove && value !== '' && (
        <Button
          type='button'
          variant='tertiary'
          className='text-muted-foreground min-h-10 w-full'
          onClick={onRemove}
        >
          Remove emoji
        </Button>
      )}
      <div className='grid grid-cols-6 gap-2 sm:grid-cols-8'>
        {matches.map(({ emoji, words }) => (
          <Button
            key={emoji}
            type='button'
            variant='secondary'
            aria-label={words}
            aria-pressed={emoji === value}
            className={join(
              'aspect-square h-auto min-h-10 min-w-0 rounded-xl p-0! text-2xl',
              emoji === value && 'ring-primary ring-2',
            )}
            onClick={() => onPick(emoji)}
          >
            {emoji}
          </Button>
        ))}
      </div>
      {matches.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          No suggestion matches. Type the emoji below.
        </p>
      )}
      <label className='block space-y-1.5'>
        <span className='text-muted-foreground block text-sm'>
          Or type any emoji from your keyboard.
        </span>
        <Input
          variant='outline'
          autoComplete='off'
          value=''
          onChange={(event) => {
            const typed = getLastEmoji(event.target.value);
            if (typed !== null) onPick(typed);
          }}
        />
      </label>
    </div>
  );
}

export default EmojiPicker;
