import { View } from 'react-native';

// Geometric glyphs built from Views, in the same style as the priority meter.
// Always shown with a text label, so the shape only needs to be distinct.

const BAR_HEIGHTS = [0.45, 0.85, 0.3, 0.65];

export function DashboardIcon({ color, size = 22 }) {
  const plot = size - 3;
  return (
    <View style={{ width: size, height: size, justifyContent: 'flex-end' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: plot, paddingHorizontal: 1 }}>
        {BAR_HEIGHTS.map((h, i) => (
          <View key={i} style={{ width: 3, height: Math.round(plot * h), backgroundColor: color }} />
        ))}
      </View>
      <View style={{ height: 2, marginTop: 1, backgroundColor: color }} />
    </View>
  );
}

// A head over shoulders.
export function ProfileIcon({ color, size = 22 }) {
  const head = Math.round(size * 0.4);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'space-between', paddingTop: 1 }}>
      <View style={{ width: head, height: head, borderRadius: head / 2, borderWidth: 2, borderColor: color }} />
      <View
        style={{
          width: size - 4,
          height: Math.round(size * 0.35),
          borderTopLeftRadius: size,
          borderTopRightRadius: size,
          borderWidth: 2,
          borderBottomWidth: 0,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function ServicesIcon({ color, size = 22 }) {
  return (
    <View style={{ width: size, height: size, justifyContent: 'space-between', paddingVertical: 3 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 4, height: 4, backgroundColor: color }} />
          <View style={{ flex: 1, height: 2, marginLeft: 4, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

export function ReportsIcon({ color, size = 22 }) {
  return (
    <View style={{ width: size, height: size, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', padding: 2 }}>
      {[0.45, 0.75, 1].map((height, index) => (
        <View key={index} style={{ width: 4, height: Math.round((size - 5) * height), backgroundColor: color }} />
      ))}
    </View>
  );
}
