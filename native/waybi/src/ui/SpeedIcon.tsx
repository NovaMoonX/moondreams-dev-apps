import { createLucideIcon, type LucideProps } from 'lucide-react-native';

const DIAL = 'M3.34 19a10 10 0 1 1 17.32 0';
const dial = (name: string, needle: string) =>
  createLucideIcon(name, [
    ['path', { d: needle, key: 'needle' }],
    ['path', { d: DIAL, key: 'dial' }],
  ]);

const Slowed = dial('LiveSlowed', 'M12 14l-4.2-2.2');
const Normal = dial('LiveNormalSpeed', 'M12 14l4-4');

/** One dial for how often Live sends (Nova, Dec 31: an icon for each): the needle low while slowed, high at normal speed. */
export const SpeedIcon = ({ isNormal, ...props }: LucideProps & { isNormal: boolean }) =>
  isNormal ? <Normal {...props} /> : <Slowed {...props} />;
