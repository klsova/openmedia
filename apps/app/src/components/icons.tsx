import Svg, { Circle, Path } from 'react-native-svg';

type P = { color: string; size?: number };
const common = (color: string) => ({
  stroke: color,
  strokeWidth: 1.8,
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

export const HomeIcon = ({ color, size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" {...common(color)} />
  </Svg>
);

export const FriendsIcon = ({ color, size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={9} cy={8} r={3.5} {...common(color)} />
    <Path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" {...common(color)} />
    <Circle cx={17} cy={9} r={2.8} {...common(color)} />
    <Path d="M16.5 14.6c2.6.2 4.4 1.9 5 4.9" {...common(color)} />
  </Svg>
);

export const BellIcon = ({ color, size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" {...common(color)} />
    <Path d="M10 20.5a2.2 2.2 0 0 0 4 0" {...common(color)} />
  </Svg>
);

export const MeIcon = ({ color, size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={8.5} r={4} {...common(color)} />
    <Path d="M4.5 21c.8-4 3.8-6.2 7.5-6.2s6.7 2.2 7.5 6.2" {...common(color)} />
  </Svg>
);

export const PlusIcon = ({ color, size = 24 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 5v14M5 12h14" {...common(color)} strokeWidth={2.2} />
  </Svg>
);
