// On-screen preview of a product label: name and variant on top, Code 128 barcode, code underneath.
// Matches the printed layout in src/lib/product-label-html.ts.
import React, { useMemo } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { code128Bars } from '@/lib/barcode128';

const MONO = Platform.OS === 'web' ? 'ui-monospace, Menlo, monospace' : Platform.OS === 'ios' ? 'Menlo' : 'monospace';

export function ProductLabelPreview({
  title,
  sub,
  code,
  codeLine,
  width,
  aspectRatio,
  shadow = true,
}: {
  title: string;
  sub?: string;
  code: string;
  codeLine: string;
  width: number;
  aspectRatio: number; // width / height
  shadow?: boolean;
}) {
  const bars = useMemo(() => {
    const { bars: list, totalModules } = code128Bars(code || 'FYLL', 0);
    return { d: list.map(([x, w]) => `M${x} 0h${w}v10h-${w}z`).join(''), totalModules };
  }, [code]);
  const height = width / aspectRatio;
  const pad = width * 0.055;
  const titleSize = Math.max(9, width * 0.068);
  const barHeight = height * 0.3;

  return (
    <View
      style={{
        width,
        height,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        padding: pad,
        ...(shadow ? { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.35, shadowRadius: 18, elevation: 6 } : null),
      }}
    >
      <View style={{ flex: 1, borderWidth: 1.2, borderColor: '#000', borderRadius: 6, paddingHorizontal: pad * 0.8, paddingVertical: pad * 0.6, alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', alignSelf: 'stretch', flex: 1, justifyContent: 'center' }}>
          <Text style={{ color: '#000', fontSize: titleSize, fontWeight: '800', letterSpacing: -0.2 }} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={{ color: '#000', fontSize: titleSize * 0.72, fontWeight: '700', marginTop: 1 }} numberOfLines={1}>{sub}</Text> : null}
        </View>
        <Svg width="92%" height={barHeight} viewBox={`0 0 ${bars.totalModules} 10`} preserveAspectRatio="none">
          <Path d={bars.d} fill="#000" />
        </Svg>
        <Text style={{ color: '#000', fontSize: Math.max(7, titleSize * 0.62), fontFamily: MONO, fontWeight: '700', letterSpacing: 0.4, marginTop: 2 }} numberOfLines={1}>{codeLine}</Text>
      </View>
    </View>
  );
}
