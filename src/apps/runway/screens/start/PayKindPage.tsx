import { CalendarDays, Equal, Waves } from 'lucide-react';

import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import SetupChoices from '@apps/runway/screens/start/SetupChoices';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import type { PayKind } from '@apps/runway/utils/setupAnswers';

interface PayKindPageProps {
  value: PayKind | null;
  onPick: (kind: PayKind) => void;
}

function PayKindPage({ value, onPick }: PayKindPageProps) {
  return (
    <SetupPage title={SETUP_FLOW_WORDS.payKindTitle}>
      <SetupChoices<PayKind>
        value={value}
        onPick={onPick}
        options={[
          {
            value: 'steady',
            label: SETUP_FLOW_WORDS.steady,
            subtitle: SETUP_FLOW_WORDS.steadySub,
            icon: <Equal />,
          },
          {
            value: 'varies',
            label: SETUP_FLOW_WORDS.varies,
            subtitle: SETUP_FLOW_WORDS.variesSub,
            icon: <Waves />,
          },
          {
            value: 'monthly',
            label: SETUP_FLOW_WORDS.monthly,
            subtitle: SETUP_FLOW_WORDS.monthlySub,
            icon: <CalendarDays />,
          },
        ]}
      />
    </SetupPage>
  );
}

export default PayKindPage;
