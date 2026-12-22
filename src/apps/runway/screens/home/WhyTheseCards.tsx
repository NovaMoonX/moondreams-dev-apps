import DetailSheet from '@/components/DetailSheet';
import CopyReportButton from '@/components/debug/CopyReportButton';
import WhyList from '@/components/debug/WhyList';
import { HOME_CARD_RULES, HOME_CARD_WORDS } from '@apps/runway/constants';
import type { HomeCardReason } from '@apps/runway/utils/homeCards';

interface WhyTheseCardsProps {
  why: HomeCardReason[];
  onClose: () => void;
}

/** For debug viewers: every kind of card weighed, whether it shows and the rule that decided. */
function WhyTheseCards({ why, onClose }: WhyTheseCardsProps) {
  const items = why.map((entry) => ({
    id: entry.id,
    label: entry.id,
    detail: `${HOME_CARD_RULES[entry.kind]}. ${entry.reason}`,
    verdict: entry.isShown
      ? HOME_CARD_WORDS.whyShown
      : HOME_CARD_WORDS.whyHidden,
    isChosen: entry.isShown,
  }));

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={HOME_CARD_WORDS.why}
      footer={
        <div className='flex justify-end p-4'>
          <CopyReportButton
            title={HOME_CARD_WORDS.why}
            sections={[{ heading: 'Cards', value: why }]}
          />
        </div>
      }
    >
      <WhyList items={items} />
    </DetailSheet>
  );
}

export default WhyTheseCards;
