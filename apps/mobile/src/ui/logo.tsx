import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'

/** TapSettle mark: a payment "tap" — a check (settled) with two contactless waves at its tip, on the brand gradient. */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#5B4DFF" />
          <Stop offset="0.55" stopColor="#8B5CF6" />
          <Stop offset="1" stopColor="#22C3EE" />
        </LinearGradient>
        <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <Stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="64" height="64" rx="19" fill="url(#lg)" />
      <Rect x="0" y="0" width="64" height="64" rx="19" fill="url(#sheen)" />
      <Path
        d="M9 37 L21 49 L37 29"
        stroke="#fff"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Path d="M39.33 20.31 A9 9 0 0 1 45.69 31.33" stroke="#fff" strokeWidth="5.2" strokeLinecap="round" fill="none" />
      <Path
        d="M41.4 12.58 A17 17 0 0 1 53.42 33.4"
        stroke="#fff"
        strokeWidth="5.2"
        strokeLinecap="round"
        fill="none"
        opacity={0.7}
      />
    </Svg>
  )
}
