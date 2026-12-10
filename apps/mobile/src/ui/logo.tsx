import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

/** TapSettle mark: one soft rounded "T" on a calm blue field. Mirrors assets/images/icon.png. */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <LinearGradient id="tsField" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#40A0FF" />
          <Stop offset="1" stopColor="#0868E2" />
        </LinearGradient>
        <LinearGradient id="tsGlyph" x1="0" y1="0.25" x2="0" y2="0.75">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#C4E2FF" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="64" height="64" rx="14.4" fill="url(#tsField)" />
      <Rect x="14.72" y="15.36" width="34.56" height="9.6" rx="4.8" fill="url(#tsGlyph)" />
      <Rect x="27.2" y="15.36" width="9.6" height="32" rx="4.8" fill="url(#tsGlyph)" />
    </Svg>
  )
}
