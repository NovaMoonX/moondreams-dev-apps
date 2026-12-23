import { Screen } from '@moondreams/native-ui';
import { Text } from 'react-native';

// A placeholder until places and their alerts arrive (#1604), with the canvas board "Places"'s title and line.
export default function Places() {
  return (
    <Screen inTabs className='gap-2 pt-6'>
      <Text className='font-title text-foreground text-3xl'>Places</Text>
      <Text className='font-sans text-muted-foreground text-base'>Spots your circle cares about</Text>
      <Text className='font-sans text-foreground mt-4 text-base'>
        Coming soon: save places like <Text className='font-sans-bold'>Home</Text> and{' '}
        <Text className='font-sans-bold'>School</Text>, see who is at each one, and hear when your people get there
        or leave.
      </Text>
    </Screen>
  );
}
