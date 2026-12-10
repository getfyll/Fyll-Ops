// NativeWind's native style layer (react-native-css-interop) drops Pressable
// `style={({ pressed }) => ...}` functions, so those buttons render with no
// background on iOS/Android. This swaps NativeWind's Pressable for a thin
// wrapper that tracks the pressed state itself and passes a plain style down.
// Imported once, early, from src/app/_layout.tsx.
import { createElement, forwardRef, useState } from 'react';
import { Platform, Pressable } from 'react-native';

if (Platform.OS !== 'web') {
  // Make sure NativeWind has registered its own Pressable before we replace it.
  require('react-native-css-interop/dist/runtime/components');
  const { interopComponents } = require('react-native-css-interop/dist/runtime/native/api') as {
    interopComponents: Map<unknown, React.ComponentType<any>>;
  };
  const InteropPressable = interopComponents.get(Pressable);

  if (InteropPressable) {
    const FixedPressable = forwardRef<unknown, any>(function FixedPressable(props, ref) {
      const [pressed, setPressed] = useState<boolean>(false);
      const { style } = props;
      if (typeof style !== 'function') {
        return createElement(InteropPressable, { ...props, ref });
      }
      return createElement(InteropPressable, {
        ...props,
        ref,
        style: style({ pressed, hovered: false }),
        onPressIn: (event: unknown) => {
          setPressed(true);
          props.onPressIn?.(event);
        },
        onPressOut: (event: unknown) => {
          setPressed(false);
          props.onPressOut?.(event);
        },
      });
    });
    FixedPressable.displayName = 'CssInterop.Pressable';
    interopComponents.set(Pressable, FixedPressable);
  }
}
