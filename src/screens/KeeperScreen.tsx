// KeeperScreen.tsx - Keeper data management screen
// Based on QtQuick KeeperPage.qml from the original project

import { useFocusEffect, useNavigation } from "@react-navigation/native";
import * as Clipboard from "expo-clipboard";
import { useState, useCallback, useMemo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View, TextInput, StyleSheet, Platform, Alert, Text, ScrollView, TouchableOpacity } from "react-native";

import { Button, StatusMessage, SwipeableRow } from "../components";
import { useAppStore } from "../state/app-store";
import { useTheme, Theme } from "../theme";
import { copyWithAutoClear } from "../utils/clipboard";
import { isValidKeeperText, parseKeeperText, serializeKeeperData } from "../utils/keeper";
import { exportKeeperToFile, isFileTransferAvailable, pickKeeperFileText } from "../utils/keeper-file";
import { KEEPER_FILTER_THRESHOLD, describeSettings, filterEntries, formatSettingsSummary } from "../utils/keeper-view";
import { toString } from "../utils/site-tag";

import type { KeepObj } from "../utils/keeper";
import type { KeeperBackup } from "../utils/keeper-backup";

interface StatusMessageState {
  text: string;
  color: string;
}

interface BannerAction {
  label: string;
  onPress: () => void;
  testID?: string;
}

interface BannerProps {
  tone: string;
  title: string;
  message: string;
  code?: string;
  testID?: string;
  actions?: BannerAction[];
}

function KeeperBanner({ tone, title, message, code, testID, actions }: BannerProps): React.JSX.Element {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <View style={[styles.banner, { borderColor: tone }]} accessibilityRole="alert" testID={testID}>
      <Text style={[styles.bannerTitle, { color: tone }]}>{title}</Text>
      <Text style={styles.bannerMessage}>{message}</Text>
      {code ? <Text style={styles.bannerCode}>{code}</Text> : null}
      {actions && actions.length > 0 ? (
        <View style={styles.bannerActions}>
          {actions.map((action) => (
            <TouchableOpacity
              key={action.label}
              style={styles.bannerAction}
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              testID={action.testID}
            >
              <Text style={styles.bannerActionText}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function KeeperScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const keeperData = useAppStore((state) => state.keeperData);
  const keeperStatus = useAppStore((state) => state.keeperStatus);
  const legacySweep = useAppStore((state) => state.legacySweep);
  const backups = useAppStore((state) => state.backups);
  const lastExportAt = useAppStore((state) => state.lastExportAt);
  const lastChangeAt = useAppStore((state) => state.lastChangeAt);
  const importKeeperText = useAppStore((state) => state.importKeeperText);
  const discardKeeper = useAppStore((state) => state.discardKeeper);
  const recoverFromLegacy = useAppStore((state) => state.recoverFromLegacy);
  const keepKeeperOnly = useAppStore((state) => state.keepKeeperOnly);
  const restoreFromBackup = useAppStore((state) => state.restoreFromBackup);
  const removeBackup = useAppStore((state) => state.removeBackup);
  const noteExported = useAppStore((state) => state.noteExported);
  const retryKeeperLoad = useAppStore((state) => state.retryKeeperLoad);
  const refreshBackups = useAppStore((state) => state.refreshBackups);
  const requestKeeperEdit = useAppStore((state) => state.requestKeeperEdit);
  const removeKeeperEntry = useAppStore((state) => state.removeKeeperEntry);
  const restoreKeeperEntry = useAppStore((state) => state.restoreKeeperEntry);

  const navigation = useNavigation<{ navigate: (name: "Generator") => void }>();

  const [statusMsg, setStatusMsg] = useState<StatusMessageState>({ text: "", color: theme.textMuted });
  // Backup outcomes stay on screen: a toast that fades in 1.5s cannot be
  // compared against a file the user just saved somewhere else.
  const [receipt, setReceipt] = useState<string | null>(null);
  // A committed swipe is deliberate but a wrong row is one finger away, so the deleted
  // entry stays recoverable until it is dismissed or replaced by the next deletion.
  const [deletedEntry, setDeletedEntry] = useState<KeepObj | null>(null);
  const [showRawData, setShowRawData] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const [showLegend, setShowLegend] = useState(false);

  const keeperText = useMemo(() => serializeKeeperData(keeperData), [keeperData]);
  const visibleEntries = useMemo(() => filterEntries(filterQuery, keeperData), [filterQuery, keeperData]);
  const entryCount = keeperData.size;
  const readable = keeperStatus === "ok" || keeperStatus === "legacy-plaintext";
  // An export older than the last change is a copy of data the user no longer has.
  const exportStale = entryCount > 0 && lastChangeAt !== null && (lastExportAt === null || lastChangeAt > lastExportAt);

  useEffect((): void => {
    refreshBackups();
  }, [refreshBackups]);

  // The screen stays mounted between tab switches, so a filter typed once would silently
  // hide entries the next time the tab is opened.
  useFocusEffect(
    useCallback((): (() => void) => {
      return (): void => setFilterQuery("");
    }, []),
  );

  const showStatus = useCallback((text: string, color: string): void => {
    setStatusMsg({ text, color });
  }, []);

  const handleExportFile = useCallback(async (): Promise<void> => {
    if (!keeperText) {
      showStatus(t("keeper.nothingToExport"), theme.status.warning);
      return;
    }
    try {
      const result = await exportKeeperToFile(keeperText);
      if (result.status === "shared") {
        setReceipt(t("keeper.exportReceipt", { fileName: result.fileName, count: entryCount }));
        await noteExported();
      } else {
        showStatus(t("keeper.exportFileUnavailable"), theme.status.warning);
      }
    } catch (error) {
      console.error("Keeper file export failed:", error);
      showStatus(t("keeper.exportFileFailed"), theme.status.error);
    }
  }, [keeperText, entryCount, noteExported, showStatus, t, theme]);

  const handleExportClipboard = useCallback(async (): Promise<void> => {
    if (!keeperText) {
      showStatus(t("keeper.nothingToExport"), theme.status.warning);
      return;
    }
    try {
      await copyWithAutoClear(keeperText);
      showStatus(t("keeper.exportSuccess"), theme.status.success);
    } catch {
      showStatus(t("keeper.exportFailed"), theme.status.error);
    }
  }, [keeperText, showStatus, t, theme]);

  const confirmImport = useCallback(
    (text: string, sourceLabel: string): void => {
      const parsedCount = parseKeeperText(text).size;
      Alert.alert(
        t("keeper.importConfirmation.title"),
        t("keeper.importConfirmation.message", {
          current: entryCount,
          incoming: parsedCount,
          fileName: sourceLabel,
        }),
        [
          {
            text: t("keeper.importConfirmation.cancel"),
            style: "cancel",
            onPress: (): void => {
              showStatus(t("keeper.importConfirmation.unchanged"), theme.status.info);
            },
          },
          {
            text: t("keeper.importConfirmation.ok"),
            onPress: async (): Promise<void> => {
              const imported = await importKeeperText(text);
              if (imported) {
                setReceipt(t("keeper.importSuccessCount", { count: parsedCount }));
                showStatus(t("keeper.importSuccess"), theme.status.success);
              } else {
                showStatus(t("keeper.importFailed"), theme.status.error);
              }
            },
          },
        ],
      );
    },
    [entryCount, importKeeperText, showStatus, t, theme],
  );

  const applyImportedText = useCallback(
    async (text: string, sourceLabel: string): Promise<void> => {
      if (!isValidKeeperText(text)) {
        showStatus(t("keeper.invalidClipboard"), theme.status.error);
        return;
      }
      // Import replaces keeper wholesale; without a copy newer than the data it is
      // about to destroy, the user is one tap away from an unrecoverable loss.
      if (exportStale) {
        Alert.alert(t("keeper.backupGate.title"), t("keeper.backupGate.message", { count: entryCount }), [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("keeper.backupGate.proceed"),
            style: "destructive",
            onPress: (): void => confirmImport(text, sourceLabel),
          },
          { text: t("keeper.backupGate.exportFirst"), onPress: (): void => void handleExportFile() },
        ]);
        return;
      }
      confirmImport(text, sourceLabel);
    },
    [confirmImport, entryCount, exportStale, handleExportFile, showStatus, t, theme],
  );

  const handleImportFile = useCallback(async (): Promise<void> => {
    try {
      if (!isFileTransferAvailable()) {
        showStatus(t("keeper.importFileUnavailable"), theme.status.warning);
        return;
      }
      const picked = await pickKeeperFileText();
      if (picked === null) {
        return;
      }
      await applyImportedText(picked.text, picked.fileName);
    } catch (error) {
      console.error("Keeper file import failed:", error);
      showStatus(t("keeper.importFailed"), theme.status.error);
    }
  }, [applyImportedText, showStatus, t, theme]);

  const handleImportClipboard = useCallback(async (): Promise<void> => {
    try {
      const clipboardContent = await Clipboard.getStringAsync();
      if (!clipboardContent || clipboardContent.trim().length === 0) {
        showStatus(t("keeper.emptyClipboard"), theme.status.warning);
        return;
      }
      await applyImportedText(clipboardContent, t("keeper.pasteFromClipboard"));
    } catch {
      showStatus(t("keeper.importFailed"), theme.status.error);
    }
  }, [applyImportedText, showStatus, t, theme]);

  const handleRetry = useCallback(async (): Promise<void> => {
    await retryKeeperLoad();
    showStatus(t("keeper.status.keyUnavailable.retried"), theme.status.info);
  }, [retryKeeperLoad, showStatus, t, theme]);

  const handleRecoverLegacy = useCallback(async (): Promise<void> => {
    const addedTags = await recoverFromLegacy();
    if (addedTags.length > 0) {
      showStatus(t("keeper.recoverLegacy.done", { count: addedTags.length }), theme.status.success);
    } else {
      showStatus(t("keeper.recoverLegacy.failed"), theme.status.error);
    }
  }, [recoverFromLegacy, showStatus, t, theme]);

  const handleKeepKeeperOnly = useCallback(async (): Promise<void> => {
    await keepKeeperOnly();
    showStatus(t("keeper.mergeLegacy.kept", {}), theme.status.info);
  }, [keepKeeperOnly, showStatus, t, theme]);

  const handleRestoreBackup = useCallback(
    (backup: KeeperBackup): void => {
      Alert.alert(
        t("keeper.backups.restoreConfirmTitle"),
        t("keeper.backups.restoreConfirmMessage", { date: formatBackupDate(backup.createdAt) }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("keeper.backups.restore"),
            style: "destructive",
            onPress: async (): Promise<void> => {
              const restored = await restoreFromBackup(backup.uri);
              if (restored) {
                setReceipt(t("keeper.backups.restored", { date: formatBackupDate(backup.createdAt) }));
              } else {
                showStatus(t("keeper.backups.restoreFailed"), theme.status.error);
              }
            },
          },
        ],
      );
    },
    [restoreFromBackup, showStatus, t, theme],
  );

  const handleDeleteBackup = useCallback(
    async (backup: KeeperBackup): Promise<void> => {
      const removed = await removeBackup(backup.uri);
      if (!removed) {
        showStatus(t("keeper.backups.deleteFailed"), theme.status.error);
      }
    },
    [removeBackup, showStatus, t, theme],
  );

  const handleDiscardConfirmed = useCallback(async (): Promise<void> => {
    const discarded = await discardKeeper();
    if (discarded) {
      showStatus(t("keeper.discard.done"), theme.status.warning);
    } else {
      showStatus(t("keeper.discard.failed"), theme.status.error);
    }
  }, [discardKeeper, showStatus, t, theme]);

  const handleDiscardPress = useCallback((): void => {
    Alert.alert(t("keeper.discard.confirmTitle"), t("keeper.discard.confirmMessage", { count: entryCount }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("keeper.discard.confirmOk"), style: "destructive", onPress: handleDiscardConfirmed },
    ]);
  }, [entryCount, handleDiscardConfirmed, t]);

  // Editing happens in the Generator because the tag is the password input and the
  // settings are the generator's own controls; the keeper only hands the entry over.
  const handleRowPress = useCallback(
    (keepObj: KeepObj): void => {
      if (requestKeeperEdit(toString(keepObj))) {
        navigation.navigate("Generator");
      }
    },
    [navigation, requestKeeperEdit],
  );

  const handleRowDelete = useCallback(
    async (keepObj: KeepObj): Promise<boolean> => {
      const removed = await removeKeeperEntry(toString(keepObj));
      if (!removed) {
        showStatus(t("keeper.delete.failed"), theme.status.error);
        return false;
      }
      setDeletedEntry(removed);
      return true;
    },
    [removeKeeperEntry, showStatus, t, theme],
  );

  const handleUndoDelete = useCallback(async (): Promise<void> => {
    if (!deletedEntry) {
      return;
    }
    const restored = await restoreKeeperEntry(deletedEntry);
    if (restored) {
      showStatus(t("keeper.delete.undone", { tag: toString(deletedEntry) }), theme.status.success);
      setDeletedEntry(null);
    } else {
      showStatus(t("keeper.delete.undoFailed"), theme.status.error);
    }
  }, [deletedEntry, restoreKeeperEntry, showStatus, t, theme]);

  const handleRowLongPress = useCallback(
    (keepObj: KeepObj): void => {
      Alert.alert(toString(keepObj), undefined, [
        { text: t("keeper.row.openInGenerator"), onPress: (): void => handleRowPress(keepObj) },
        {
          text: t("keeper.row.delete"),
          style: "destructive",
          onPress: (): void => {
            void handleRowDelete(keepObj);
          },
        },
        { text: t("common.cancel"), style: "cancel" },
      ]);
    },
    [handleRowDelete, handleRowPress, t],
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      {/* Unreadable keeper states */}
      {keeperStatus === "key-unavailable" && (
        <KeeperBanner
          tone={theme.status.warning}
          title={t("keeper.status.keyUnavailable.title")}
          message={t("keeper.status.keyUnavailable.message")}
          testID="keeper-key-unavailable-banner"
          actions={[
            {
              label: t("keeper.status.keyUnavailable.retry"),
              onPress: handleRetry,
              testID: "keeper-retry-button",
            },
          ]}
        />
      )}

      {keeperStatus === "key-lost" && (
        <KeeperBanner
          tone={theme.status.error}
          title={t("keeper.status.keyLost.title")}
          message={t("keeper.status.keyLost.message")}
          code="KEEPER_KEY_LOST"
          testID="keeper-key-lost-banner"
          actions={[
            ...(legacySweep.kind === "recover"
              ? [
                  {
                    label: t("keeper.recoverLegacy.action", { count: legacySweep.tags.length }),
                    onPress: handleRecoverLegacy,
                  },
                ]
              : []),
            { label: t("keeper.discard.action"), onPress: handleDiscardPress },
          ]}
        />
      )}

      {/* Legacy settings file still holds entries that keeper does not have */}
      {legacySweep.kind === "extras" && (
        <KeeperBanner
          tone={theme.status.info}
          title={t("keeper.mergeLegacy.title", { count: legacySweep.extraTags.length })}
          message={t("keeper.mergeLegacy.message")}
          actions={[
            {
              label: t("keeper.recoverLegacy.action", { count: legacySweep.extraTags.length }),
              onPress: handleRecoverLegacy,
            },
            { label: t("keeper.mergeLegacy.keepOnly"), onPress: handleKeepKeeperOnly },
          ]}
        />
      )}

      {/* Backups the app wrote itself: named, dated, and restorable one by one */}
      {backups.length > 0 ? (
        <View style={styles.backupList} testID="keeper-backup-list">
          <Text style={styles.backupTitle}>{t("keeper.backups.title")}</Text>
          {backups.map((backup) => (
            <View key={backup.uri} style={styles.backupRow}>
              <Text style={styles.backupLabel}>
                {t("keeper.backups.row", { slug: backup.slug, date: formatBackupDate(backup.createdAt) })}
              </Text>
              <TouchableOpacity
                onPress={(): void => handleRestoreBackup(backup)}
                accessibilityRole="button"
                accessibilityLabel={t("keeper.backups.restore")}
                testID="keeper-backup-restore"
              >
                <Text style={styles.backupAction}>{t("keeper.backups.restore")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={(): void => void handleDeleteBackup(backup)}
                accessibilityRole="button"
                accessibilityLabel={t("keeper.backups.delete")}
                testID="keeper-backup-delete"
              >
                <Text style={styles.backupDelete}>{t("keeper.backups.delete")}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}

      {/* The symbols are compact by design; this is the one place that explains them,
          and it stays collapsed so it costs a line rather than a screenful. */}
      {readable ? (
        <TouchableOpacity
          onPress={(): void => setShowLegend((previous) => !previous)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showLegend }}
          testID="keeper-legend-toggle"
        >
          <Text style={styles.legendToggle}>{t("keeper.legendToggle")}</Text>
        </TouchableOpacity>
      ) : null}

      {readable && showLegend ? (
        <View style={styles.legendBody} testID="keeper-legend-body">
          <Text style={styles.legendText}>{t("keeper.legendSymbols")}</Text>
          <Text style={styles.legendText}>{t("keeper.openFieldsNote")}</Text>
          <Text style={styles.legendText}>{t("keeper.legendActions")}</Text>
        </View>
      ) : null}

      {/* A long list stops being scannable long before it stops being readable */}
      {readable && entryCount > KEEPER_FILTER_THRESHOLD ? (
        <TextInput
          style={styles.filterInput}
          value={filterQuery}
          onChangeText={setFilterQuery}
          placeholder={t("keeper.filterPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t("keeper.filterPlaceholder")}
          testID="keeper-filter-input"
        />
      ) : null}

      {/* What is actually kept: the reason this screen exists */}
      {readable ? (
        <View style={styles.entryList} testID="keeper-entry-list">
          {visibleEntries.map((keepObj) => {
            const tag = toString(keepObj);
            const summary = formatSettingsSummary(keepObj.settings);
            return (
              <SwipeableRow
                key={tag}
                testID="keeper-entry-row"
                style={styles.entryRow}
                accessibilityLabel={`${tag}, ${describeSettings(keepObj.settings, t)}`}
                accessibilityHint={t("keeper.row.hint")}
                deleteLabel={t("keeper.row.deleteLabel", { tag })}
                onPress={(): void => handleRowPress(keepObj)}
                onLongPress={(): void => handleRowLongPress(keepObj)}
                onDelete={(): Promise<boolean> => handleRowDelete(keepObj)}
              >
                <Text style={styles.entryTag}>{tag}</Text>
                <Text style={styles.entrySettings}>{summary}</Text>
              </SwipeableRow>
            );
          })}
        </View>
      ) : null}

      {/* Undo stays until dismissed or replaced: a deleted entry is one tap from back */}
      {deletedEntry ? (
        <View style={styles.receipt} testID="keeper-undo-bar">
          <Text style={styles.receiptText}>{t("keeper.delete.done", { tag: toString(deletedEntry) })}</Text>
          <TouchableOpacity
            onPress={handleUndoDelete}
            accessibilityRole="button"
            accessibilityLabel={t("keeper.delete.undo")}
            testID="keeper-undo-button"
          >
            <Text style={styles.undoAction}>{t("keeper.delete.undo")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={(): void => setDeletedEntry(null)}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.receiptDismiss}>×</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Text style={styles.entryCount} testID="keeper-entry-count">
        {!readable
          ? t("keeper.entriesUnavailable")
          : filterQuery.trim().length > 0
            ? t("keeper.filteredCount", { matched: visibleEntries.length, total: entryCount })
            : t("keeper.entryCount", { count: entryCount })}
      </Text>

      {/* The serialized form stays reachable for anyone comparing with a file */}
      <TouchableOpacity
        onPress={() => setShowRawData((previous) => !previous)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showRawData }}
        accessibilityLabel={showRawData ? t("keeper.hideRawData") : t("keeper.showRawData")}
        testID="keeper-blob-toggle"
      >
        <Text style={styles.blobToggle}>{showRawData ? t("keeper.hideRawData") : t("keeper.showRawData")}</Text>
      </TouchableOpacity>

      {showRawData ? (
        <View style={styles.textAreaContainer} accessibilityLabel={t("tabs.keeper")}>
          <TextInput
            style={styles.textArea}
            value={readable ? keeperText : ""}
            multiline={true}
            editable={false}
            selectTextOnFocus
            accessibilityLabel={t("keeper.dataLabel")}
            accessibilityRole="none"
            accessibilityHint={t("keeper.dataHintReadOnly")}
            testID="keeper-data-textarea"
          />
        </View>
      ) : null}

      {/* Status message */}
      <StatusMessage text={statusMsg.text} color={statusMsg.color} />

      {/* Backup receipt stays until the next backup action */}
      {receipt ? (
        <View style={styles.receipt} testID="keeper-receipt">
          <Text style={styles.receiptText}>{receipt}</Text>
          <TouchableOpacity
            onPress={() => setReceipt(null)}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.receiptDismiss}>×</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Export/Import buttons */}
      <View style={styles.buttonRow}>
        <Button title="keeper.exportFile" onPress={handleExportFile} style={styles.button} testID="export-button" />
        <Button title="keeper.importFile" onPress={handleImportFile} style={styles.button} testID="import-button" />
      </View>

      {/* Clipboard is a convenience path only; it is cleared after a timeout */}
      <View style={styles.buttonRow}>
        <Button
          title="keeper.copyToClipboard"
          onPress={handleExportClipboard}
          style={styles.button}
          testID="copy-button"
        />
        <Button
          title="keeper.pasteFromClipboard"
          onPress={handleImportClipboard}
          style={styles.button}
          testID="paste-button"
        />
      </View>

      {/* Empty state hint */}
      {entryCount === 0 && readable ? (
        <View style={styles.emptyStateContainer} accessibilityRole="summary">
          <Text style={styles.emptyStateText}>{t("keeper.emptyState")}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function makeStyles(theme: Theme): ReturnType<typeof StyleSheet.create> {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg,
    },
    scrollContent: {
      padding: 6,
      paddingBottom: 16,
    },
    banner: {
      borderWidth: 1,
      borderRadius: theme.radii.card,
      padding: 10,
      marginBottom: 8,
      backgroundColor: theme.card,
    },
    bannerTitle: {
      fontSize: 14,
      fontWeight: "bold",
      marginBottom: 4,
    },
    bannerMessage: {
      fontSize: 13,
      color: theme.textSecondary,
    },
    bannerCode: {
      fontSize: 11,
      color: theme.textMuted,
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
      marginTop: 4,
    },
    bannerActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 8,
    },
    bannerAction: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: theme.radii.control,
      borderWidth: 1,
      borderColor: theme.inputBorder,
    },
    bannerActionText: {
      fontSize: 12,
      color: theme.text,
    },
    textAreaContainer: {
      height: 200,
      borderWidth: 1,
      borderColor: theme.inputBorder,
      borderRadius: theme.radii.control,
      marginBottom: 6,
      overflow: "hidden",
    },
    textArea: {
      flex: 1,
      padding: 8,
      fontSize: 16,
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
      textAlignVertical: "top",
      backgroundColor: theme.input,
      color: theme.text,
    },
    entryList: {
      borderWidth: 1,
      borderColor: theme.inputBorder,
      borderRadius: theme.radii.control,
      backgroundColor: theme.input,
      marginBottom: 6,
    },
    entryRow: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    entryTag: {
      fontSize: 15,
      color: theme.text,
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    },
    entrySettings: {
      fontSize: 12,
      // Monospace keeps the six setting slots in the same columns on every row; the slots are
      // padded to equal width so rows can be compared vertically instead of read one by one.
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
      color: theme.textSecondary,
      marginTop: 2,
    },
    legendToggle: {
      fontSize: 13,
      color: theme.accentInk,
      marginBottom: 6,
    },
    legendBody: {
      marginBottom: 8,
    },
    legendText: {
      fontSize: 12,
      color: theme.textSecondary,
      marginBottom: 4,
    },
    filterInput: {
      borderWidth: 1,
      borderColor: theme.inputBorder,
      borderRadius: theme.radii.control,
      backgroundColor: theme.input,
      color: theme.text,
      paddingVertical: 8,
      paddingHorizontal: 10,
      fontSize: 15,
      marginBottom: 6,
    },
    blobToggle: {
      fontSize: 13,
      color: theme.accentInk,
      marginBottom: 6,
    },
    entryCount: {
      fontSize: 12,
      // textMuted measures 3.02:1 on dark and 2.10:1 on light - below AA for
      // normal text, so this line uses the secondary token instead.
      color: theme.textSecondary,
      marginBottom: 4,
    },
    receipt: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginBottom: 4,
      borderWidth: 1,
      borderColor: theme.cardBorder,
      borderRadius: theme.radii.card,
      backgroundColor: theme.card,
    },
    receiptText: {
      flex: 1,
      fontSize: 13,
      color: theme.textSecondary,
    },
    receiptDismiss: {
      fontSize: 18,
      lineHeight: 18,
      color: theme.textSecondary,
    },
    undoAction: {
      fontSize: 13,
      fontWeight: "600",
      color: theme.accentInk,
    },
    backupList: {
      borderWidth: 1,
      borderColor: theme.cardBorder,
      borderRadius: theme.radii.card,
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginBottom: 8,
      backgroundColor: theme.card,
    },
    backupTitle: {
      fontSize: 13,
      fontWeight: "bold",
      color: theme.text,
      marginBottom: 6,
    },
    backupRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 4,
    },
    backupLabel: {
      flex: 1,
      fontSize: 12,
      color: theme.textSecondary,
    },
    backupAction: {
      fontSize: 12,
      fontWeight: "600",
      color: theme.accentInk,
    },
    backupDelete: {
      fontSize: 12,
      color: theme.status.error,
    },
    buttonRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 10,
      marginBottom: 8,
      marginTop: 8,
    },
    button: {
      width: "45%",
      borderRadius: theme.radii.control,
      padding: 12,
      alignItems: "center",
    },
    emptyStateContainer: {
      padding: 16,
      backgroundColor: theme.card,
      borderRadius: theme.radii.card,
      marginTop: 8,
      borderWidth: 1,
      borderColor: theme.cardBorder,
    },
    emptyStateText: {
      fontSize: 14,
      color: theme.textSecondary,
      textAlign: "center",
      fontStyle: "italic",
    },
  });
}

export default KeeperScreen;

function formatBackupDate(at: number): string {
  return new Date(at).toLocaleString();
}
