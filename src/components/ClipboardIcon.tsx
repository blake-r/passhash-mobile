// ClipboardIcon.tsx - Clipboard glyph drawn with views, no icon font

import React from "react";
import { StyleSheet, View } from "react-native";

export interface ClipboardIconProps {
  color: string;
  size?: number;
}

function ClipboardIcon({ color, size = 22 }: ClipboardIconProps): React.JSX.Element {
  const stroke = Math.max(2, Math.round(size / 11));
  const bodyWidth = Math.round(size * 0.72);
  const bodyHeight = Math.round(size * 0.8);
  const clipWidth = Math.round(size * 0.4);
  const clipHeight = Math.max(3, Math.round(size * 0.18));
  const lineWidth = Math.round(bodyWidth * 0.5);
  const lineHeight = stroke;
  const lineGap = Math.max(2, Math.round(size * 0.14));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <View
        style={[
          styles.body,
          {
            width: bodyWidth,
            height: bodyHeight,
            marginTop: clipHeight,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: Math.round(size * 0.14),
            paddingTop: Math.round(size * 0.22),
          },
        ]}
      >
        <View style={{ width: lineWidth, height: lineHeight, backgroundColor: color }} />
        <View
          style={{
            width: lineWidth,
            height: lineHeight,
            backgroundColor: color,
            marginTop: lineGap,
          }}
        />
      </View>
      <View
        style={[
          styles.clip,
          {
            width: clipWidth,
            height: clipHeight,
            backgroundColor: color,
            borderRadius: clipHeight / 2,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    alignItems: "center",
  },
  clip: {
    position: "absolute",
    top: 0,
  },
});

export default ClipboardIcon;
