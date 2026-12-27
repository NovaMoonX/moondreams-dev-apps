import { Screen } from '@moondreams/native-ui';
import { Text } from 'react-native';

// A placeholder until day history arrives (#1607).
export default function History() {
  return (
    <Screen inTabs className='gap-2 pt-6'>
      <Text className='font-title text-foreground text-3xl'>History</Text>
      <Text className='font-sans text-muted-foreground text-base'>Where your people spent their day</Text>
      <Text className='font-sans text-foreground mt-4 text-base'>
        Coming soon: pick someone and see their day place by place, like{' '}
        <Text className='font-sans-bold'>School, 8:20 AM to 3:05 PM</Text>, for{' '}
        <Text className='font-sans-bold'>Today</Text>, <Text className='font-sans-bold'>Yesterday</Text> and up to
        30 days back.
      </Text>
    </Screen>
  );
}
