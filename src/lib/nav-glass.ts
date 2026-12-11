// Shared "liquid glass" look for the floating bottom bars (tabs nav, Fyll Print nav, business nav).
// Apple-style: a see-through lighter fill over a strong blur, a crisp outline, a bright rim along the
// top edge, and a soft shadow so the bar floats above the page.
//
// iOS clips a view's shadow when that view also clips its children (overflow: hidden), so the shadow
// lives on an outer view and the rounded clip on an inner one.
import { Platform, type ViewStyle } from 'react-native';

export interface NavGlass {
  /** Outer view: shape + shadow. No clipping. */
  shadow: ViewStyle;
  /** Inner view: rounded clip, outline and fill. Put the BlurView inside it. */
  surface: ViewStyle;
  /** Absolute overlay drawing the lit top rim. */
  rim: ViewStyle;
  blurIntensity: number;
  tint: 'light' | 'dark';
}

export function getNavGlass(isLight: boolean, radius: number = 999): NavGlass {
  return {
    shadow: {
      borderRadius: radius,
      // A shadow needs a filled shape on iOS; this barely-there fill gives it one.
      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.01)' : 'rgba(20, 20, 20, 0.01)',
      shadowColor: '#000000',
      shadowOpacity: isLight ? 0.16 : 0.55,
      shadowRadius: isLight ? 22 : 26,
      shadowOffset: { width: 0, height: 12 },
      elevation: 18,
    },
    surface: {
      flex: 1,
      borderRadius: radius,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.16)',
      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.66)' : 'rgba(46, 46, 48, 0.62)',
    },
    rim: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: radius,
      borderTopWidth: 1,
      borderLeftWidth: 0.5,
      borderRightWidth: 0.5,
      borderColor: 'transparent',
      borderTopColor: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.26)',
      borderLeftColor: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.08)',
      borderRightColor: isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(255, 255, 255, 0.08)',
    },
    blurIntensity: Platform.OS === 'ios' ? 70 : 40,
    tint: isLight ? 'light' : 'dark',
  };
}
