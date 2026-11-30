// SettingsScreen.tsx - Application settings: language, theme, keeper diagnostics

import * as Clipboard from "expo-clipboard";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { Button, Card, LanguageSelector, ThemeSelector } from "../components";
import { useTheme, Theme } from "../theme";
import { buildDiagnosticsReport, getCounters } from "../utils/diagnostics";
import { restoreStashedKey, simulateLockedKeychainOnce, simulateLostKey } from "../utils/secure-storage";

function SettingsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [counters, setCounters] = useState<[string, number][]>(() => sortCounters());

  const refreshCounters = useCallback((): void => {
    setCounters(sortCounters());
  }, []);

  const handleCopyReport = useCallback(async (): Promise<void> => {
    await Clipboard.setStringAsync(buildDiagnosticsReport());
    Alert.alert(t("settings.diagnostics.copied"));
  }, [t]);

  const handleSimulateLostKey = useCallback(async (): Promise<void> => {
    const stashed = await simulateLostKey();
    refreshCounters();
    Alert.alert(stashed ? t("settings.diagnostics.lostKeySet") : t("settings.diagnostics.lostKeyFailed"));
  }, [refreshCounters, t]);

  const handleRestoreStashedKey = useCallback(async (): Promise<void> => {
    const restored = await restoreStashedKey();
    refreshCounters();
    Alert.alert(restored ? t("settings.diagnostics.keyRestored") : t("settings.diagnostics.keyRestoreFailed"));
  }, [refreshCounters, t]);

  const handleSimulateLocked = useCallback(async (): Promise<void> => {
    await simulateLockedKeychainOnce();
    Alert.alert(t("settings.diagnostics.lockedSet"));
  }, [t]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Card>
          <View style={styles.row}>
            <Text style={styles.label}>{t("settings.language.label")}</Text>
            <LanguageSelector />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>{t("settings.theme.label")}</Text>
            <ThemeSelector />
          </View>
        </Card>

        <Card>
          <Text style={styles.label}>{t("settings.diagnostics.title")}</Text>
          <Text style={styles.hint}>{t("settings.diagnostics.hint")}</Text>
          {counters.length === 0 ? (
            <Text style={styles.hint}>{t("settings.diagnostics.empty")}</Text>
          ) : (
            counters.map(([key, value]) => (
              <View key={key} style={styles.counterRow}>
                <Text style={styles.counterKey}>{key}</Text>
                <Text style={styles.counterValue}>{value}</Text>
              </View>
            ))
          )}
          <Button
            title="settings.diagnostics.copyReport"
            onPress={handleCopyReport}
            style={styles.actionButton}
            testID="diagnostics-copy-report"
          />

          {__DEV__ ? (
            <View style={styles.devSection}>
              <Text style={styles.hint}>{t("settings.diagnostics.devHint")}</Text>
              <TouchableOpacity
                style={styles.devButton}
                onPress={handleSimulateLostKey}
                accessibilityRole="button"
                testID="dev-simulate-lost-key"
              >
                <Text style={styles.devButtonText}>{t("settings.diagnostics.simulateLostKey")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.devButton}
                onPress={handleRestoreStashedKey}
                accessibilityRole="button"
                testID="dev-restore-key"
              >
                <Text style={styles.devButtonText}>{t("settings.diagnostics.restoreKey")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.devButton}
                onPress={handleSimulateLocked}
                accessibilityRole="button"
                testID="dev-simulate-locked-keychain"
              >
                <Text style={styles.devButtonText}>{t("settings.diagnostics.simulateLocked")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </Card>
      </ScrollView>
    </View>
  );
}

function sortCounters(): [string, number][] {
  return Object.entries(getCounters()).sort(([a], [b]) => a.localeCompare(b));
}

function makeStyles(theme: Theme): ReturnType<typeof StyleSheet.create> {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    scrollContent: {
      paddingTop: 12,
      paddingBottom: 16,
      gap: 12,
    },
    row: {
      marginBottom: 4,
    },
    label: {
      fontSize: 16,
      fontWeight: "bold",
      color: theme.text,
    },
    hint: {
      fontSize: 12,
      color: theme.textSecondary,
      marginTop: 6,
      marginBottom: 6,
    },
    divider: {
      height: 1,
      marginVertical: 12,
      backgroundColor: theme.border,
    },
    counterRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 2,
    },
    counterKey: {
      fontSize: 12,
      color: theme.textSecondary,
      fontFamily: "monospace",
    },
    counterValue: {
      fontSize: 12,
      color: theme.text,
      fontFamily: "monospace",
    },
    actionButton: {
      marginTop: 10,
      borderRadius: theme.radii.control,
      padding: 10,
      alignItems: "center",
    },
    devSection: {
      marginTop: 14,
      borderTopWidth: 1,
      borderTopColor: theme.border,
      paddingTop: 10,
    },
    devButton: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: theme.radii.control,
      borderWidth: 1,
      borderColor: theme.inputBorder,
      marginBottom: 8,
    },
    devButtonText: {
      fontSize: 13,
      color: theme.text,
    },
  });
}

export default SettingsScreen;
