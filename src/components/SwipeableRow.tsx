// SwipeableRow.tsx - a list row that reveals a delete affordance on a leftward drag
//
// Gestures are the fast path, never the only path: the same delete is reachable through
// an accessibility action and through the long-press menu the caller supplies.

import { Ionicons } from "@expo/vector-icons";
import { useCallback, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, StyleSheet, TouchableOpacity, View } from "react-native";

import { useTheme, Theme } from "../theme";
import { resolveSwipeOutcome, SWIPE_CLAIM_DISTANCE, SWIPE_DELETE_WIDTH } from "../utils/keeper-view";

import type { StyleProp, ViewStyle } from "react-native";

export interface SwipeableRowProps {
  children: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  /** Resolves false when the deletion did not happen, so the row can slide back. */
  onDelete: () => Promise<boolean>;
  accessibilityLabel: string;
  accessibilityHint?: string;
  deleteLabel: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const SLIDE_OUT_MS = 160;

function SwipeableRow({
  children,
  onPress,
  onLongPress,
  onDelete,
  accessibilityLabel,
  accessibilityHint,
  deleteLabel,
  testID,
  style,
}: SwipeableRowProps): React.JSX.Element {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const translateX = useRef(new Animated.Value(0)).current;
  const offsetRef = useRef(0);
  const widthRef = useRef(0);
  const deletingRef = useRef(false);
  const [revealed, setRevealed] = useState(false);

  const settle = useCallback(
    (to: number): void => {
      offsetRef.current = to;
      setRevealed(to !== 0);
      Animated.spring(translateX, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
    },
    [translateX],
  );

  const commitDelete = useCallback((): void => {
    if (deletingRef.current) {
      return;
    }
    deletingRef.current = true;
    Animated.timing(translateX, {
      toValue: -widthRef.current,
      duration: SLIDE_OUT_MS,
      useNativeDriver: true,
    }).start(() => {
      void onDelete().then(
        (removed: boolean): void => {
          deletingRef.current = false;
          if (!removed) {
            settle(0);
          }
        },
        (): void => {
          deletingRef.current = false;
          settle(0);
        },
      );
    });
  }, [onDelete, settle, translateX]);

  // PanResponder is created once, so it reaches the current callbacks through a ref
  // instead of capturing the first render's props.
  const commitRef = useRef(commitDelete);
  commitRef.current = commitDelete;
  const pressRef = useRef(onPress);
  pressRef.current = onPress;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture): boolean =>
        Math.abs(gesture.dx) > SWIPE_CLAIM_DISTANCE && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (_event, gesture): void => {
        const next = Math.min(0, Math.max(-widthRef.current, offsetRef.current + gesture.dx));
        translateX.setValue(next);
      },
      onPanResponderRelease: (_event, gesture): void => {
        const offset = Math.min(0, Math.max(-widthRef.current, offsetRef.current + gesture.dx));
        const outcome = resolveSwipeOutcome(offset, widthRef.current);
        if (outcome === "delete") {
          commitRef.current();
          return;
        }
        offsetRef.current = outcome === "reveal" ? -SWIPE_DELETE_WIDTH : 0;
        setRevealed(offsetRef.current !== 0);
        Animated.spring(translateX, {
          toValue: offsetRef.current,
          useNativeDriver: true,
          bounciness: 0,
          speed: 20,
        }).start();
      },
      onPanResponderTerminate: (): void => {
        offsetRef.current = 0;
        setRevealed(false);
        Animated.spring(translateX, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
      },
    }),
  ).current;

  const handlePress = useCallback((): void => {
    if (revealed) {
      settle(0);
      return;
    }
    pressRef.current();
  }, [revealed, settle]);

  const handleAccessibilityAction = useCallback(
    (event: { nativeEvent: { actionName: string } }): void => {
      if (event.nativeEvent.actionName === "delete") {
        commitRef.current();
        return;
      }
      handlePress();
    },
    [handlePress],
  );

  return (
    <View
      style={styles.container}
      onLayout={(event): void => {
        widthRef.current = event.nativeEvent.layout.width;
      }}
    >
      <View style={styles.deleteLayer}>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={commitDelete}
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          testID={testID ? `${testID}-delete` : undefined}
        >
          <Ionicons name="trash-outline" size={22} color={theme.status.error} />
        </TouchableOpacity>
      </View>
      <Animated.View style={[styles.content, { transform: [{ translateX }] }]} {...panResponder.panHandlers}>
        <TouchableOpacity
          style={style}
          onPress={handlePress}
          onLongPress={onLongPress}
          accessible
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          accessibilityActions={[
            { name: "activate", label: accessibilityLabel },
            { name: "delete", label: deleteLabel },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
          testID={testID}
        >
          {children}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

function makeStyles(theme: Theme): ReturnType<typeof StyleSheet.create> {
  return StyleSheet.create({
    container: {
      position: "relative",
      overflow: "hidden",
    },
    deleteLayer: {
      position: "absolute",
      top: 0,
      bottom: 0,
      right: 0,
      width: SWIPE_DELETE_WIDTH,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.input,
    },
    deleteButton: {
      flex: 1,
      width: SWIPE_DELETE_WIDTH,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      backgroundColor: theme.input,
    },
  });
}

export default SwipeableRow;
