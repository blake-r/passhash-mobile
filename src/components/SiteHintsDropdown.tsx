// SiteHintsDropdown.tsx - Dropdown component for site tag hints

import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, TouchableOpacity, View, StyleSheet, Platform } from "react-native";

import { useTheme } from "../theme";
import { describeSettings } from "../utils/keeper-view";
import { toString } from "../utils/site-tag";

import type { KeepObj } from "../utils/keeper";

export interface SiteHintsDropdownProps {
  hints: KeepObj[];
  onSelect: (keepObj: KeepObj) => void;
  currentSiteTag?: string;
}

function SiteHintsDropdown({ hints, onSelect, currentSiteTag }: SiteHintsDropdownProps): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          borderWidth: 1,
          borderColor: theme.inputBorder,
          borderRadius: theme.radii.control,
          backgroundColor: theme.card,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: theme.name === "dark" ? 0.4 : 0.15,
          shadowRadius: 3,
          elevation: 10,
          overflow: "hidden",
        },
        emptyContainer: {
          height: 0,
          borderWidth: 0,
        },
        list: {
          // A ScrollView only scrolls when it has a bounded height of its own;
          // a maxHeight on the clipping parent measures it at content height.
          maxHeight: 200,
        },
        hintItem: {
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.border,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          backgroundColor: theme.card,
        },
        hintItemSelected: {
          backgroundColor: theme.hintSelected,
        },
        hintText: {
          fontSize: 16,
          fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
          color: theme.text,
          flexShrink: 1,
        },
        hintTextSelected: {
          fontWeight: "bold",
          color: theme.accentInk,
        },
      }),
    [theme],
  );

  const hasHints = hints.length > 0;

  if (!hasHints) {
    return <View style={[styles.container, styles.emptyContainer]} />;
  }

  return (
    <View style={styles.container} accessibilityLabel={t("generator.hints.title")}>
      {/* The list is longer than the box whenever a user has more than a handful
          of tags, so it has to scroll instead of clipping the tail. */}
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {hints.map((item, index) => {
          // The row shows the tag that selecting it will actually generate for; showing the
          // base tag here while setting a versioned one produced passwords for a tag the
          // user never saw. The same string decides the selected state, so a versioned entry
          // that is loaded also looks loaded.
          const tagStr = toString(item);
          const isSelected = tagStr === currentSiteTag;
          return (
            <TouchableOpacity
              key={`${tagStr}-${index}`}
              style={[styles.hintItem, isSelected && styles.hintItemSelected]}
              onPress={() => onSelect(item)}
              accessibilityRole="button"
              accessibilityLabel={`${t("generator.hints.select", { tag: tagStr })}, ${describeSettings(item.settings, t)}`}
              accessibilityState={{ selected: isSelected }}
              testID="site-hint-row"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={[styles.hintText, isSelected && styles.hintTextSelected]}>{tagStr}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

export default SiteHintsDropdown;
