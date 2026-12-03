// GeneratorScreen.tsx - Main password generator screen with Material Design
// Redesigned with three cards: Generation, Character Settings, Restrictions

import { LinearGradient } from "expo-linear-gradient";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, ScrollView, TextInput, TouchableOpacity, AppState } from "react-native";

import { PassHashCommon } from "../algorithms/passhash";
import {
  Button,
  StatusMessage,
  Card,
  ClipboardIcon,
  CompactSettingRow,
  LengthSliderRow,
  SiteHintsDropdown,
} from "../components";
import {
  useAppStore,
  GeneratorSettings,
  generatorSettingsToCodes,
  keeperSettingsToGenerator,
} from "../state/app-store";
import { useTheme } from "../theme";
import { copyWithAutoClear } from "../utils/clipboard";
import { areSettingsCompatible } from "../utils/keeper";
import { differingFields, filterEntries } from "../utils/keeper-view";
import { createSiteObj, toString } from "../utils/site-tag";

import { makeStyles } from "./GeneratorScreen.styles";

import type { KeepObj } from "../utils/keeper";
import type { KeeperFieldKey } from "../utils/keeper-view";

// Master key clear timeout (30 seconds, matching QtQuick)
const MASTER_KEY_CLEAR_TIMEOUT = 30000;

interface StatusMessage {
  text: string;
  color: string;
}

const KEEPER_FIELD_LABELS: Record<KeeperFieldKey, string> = {
  digits: "generator.requirements.digits",
  punctuation: "generator.requirements.punctuation",
  mixedCase: "generator.requirements.mixedCase",
  special: "generator.restrictions.noSpecial",
  digitsOnly: "generator.restrictions.digitsOnly",
  length: "generator.restrictions.size",
};

function GeneratorScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const siteTagInputRef = useRef<TextInput | null>(null);

  const [siteTag, setSiteTag] = useState("");
  const [masterKey, setMasterKey] = useState("");
  const [hashWord, setHashWord] = useState("");
  const [unmaskMasterKey, setUnmaskMasterKey] = useState(false);

  const settings = useAppStore((state) => state.settings);
  const savedSettings = useAppStore((state) => state.savedSettings);
  const keeperData = useAppStore((state) => state.keeperData);
  const keeperStatus = useAppStore((state) => state.keeperStatus);
  const setSetting = useAppStore((state) => state.setSetting);
  const persistSettings = useAppStore((state) => state.persistSettings);
  const storeSiteTag = useAppStore((state) => state.storeSiteTag);
  const updateSavedSettings = useAppStore((state) => state.updateSavedSettings);
  const pendingEdit = useAppStore((state) => state.pendingEdit);
  const consumePendingEdit = useAppStore((state) => state.consumePendingEdit);
  const applyGeneratorSettings = useAppStore((state) => state.applyGeneratorSettings);

  const keeperWritable = keeperStatus === "ok" || keeperStatus === "legacy-plaintext";

  // Hints are derived from (siteTag, keeperData); only their visibility is
  // state. Keeping the rows in state as well let focus show a stale list.
  const hints = useMemo(() => filterEntries(siteTag, keeperData), [siteTag, keeperData]);
  const [hintsOpen, setHintsOpen] = useState(false);

  const { digits, punctuation, mixedCase, noSpecial, digitsOnly, passwordLength } = settings;

  const [statusMsg, setStatusMsg] = useState<StatusMessage>({ text: "", color: theme.textMuted });
  const masterKeyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showStatus = useCallback((text: string, color: string) => {
    setStatusMsg({ text, color });
  }, []);

  // A keeper row opened for editing arrives as a store request rather than as navigation
  // params, so the handoff is consumed exactly once and a stale one cannot replay.
  useEffect((): void => {
    if (!pendingEdit) {
      return;
    }
    const request = consumePendingEdit();
    if (!request) {
      return;
    }
    setSiteTag(request.tag);
    setHashWord("");
    setHintsOpen(false);
    applyGeneratorSettings(keeperSettingsToGenerator(request.settings, useAppStore.getState().settings));
    showStatus(t("generator.keeper.editLoaded", { tag: request.tag }), theme.status.info);
  }, [pendingEdit, consumePendingEdit, applyGeneratorSettings, showStatus, t, theme]);

  // Clear master key timer
  const clearMasterKeyTimer = useCallback(() => {
    if (masterKeyTimerRef.current) {
      clearTimeout(masterKeyTimerRef.current);
      masterKeyTimerRef.current = null;
    }
  }, []);

  // Schedule master key auto-clear after 30 seconds
  const scheduleMasterKeyClear = useCallback(() => {
    clearMasterKeyTimer();
    masterKeyTimerRef.current = setTimeout(() => {
      setMasterKey("");
      setHashWord("");
      showStatus(t("generator.masterKey.autoClearWarning"), theme.status.warning);
    }, MASTER_KEY_CLEAR_TIMEOUT);
  }, [clearMasterKeyTimer, showStatus, t, theme]);

  // Cleanup timer on unmount
  useEffect(() => {
    return (): void => {
      clearMasterKeyTimer();
    };
  }, [clearMasterKeyTimer]);

  // Clipboard is auto-cleared after 30s
  const copyPassword = useCallback(() => {
    if (hashWord.length === 0) {
      return;
    }
    copyWithAutoClear(hashWord).then(
      (): void => {
        showStatus(t("generator.password.copied"), theme.status.success);
      },
      (error: unknown): void => {
        console.error("Clipboard copy failed:", error);
        showStatus(t("generator.password.copyFailed"), theme.status.warning);
      },
    );
  }, [hashWord, showStatus, t, theme]);

  // Copy to clipboard when a new password appears; copyPassword changes identity on theme
  // and language switches, which must not count as a new password.
  const autoCopiedRef = useRef("");
  useEffect(() => {
    if (hashWord.length === 0) {
      autoCopiedRef.current = "";
      return;
    }
    if (autoCopiedRef.current === hashWord) {
      return;
    }
    autoCopiedRef.current = hashWord;
    copyPassword();
  }, [hashWord, copyPassword]);

  // Clear secrets immediately when the app is backgrounded
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        clearMasterKeyTimer();
        setMasterKey("");
        setHashWord("");
      }
    });
    return (): void => subscription.remove();
  }, [clearMasterKeyTimer]);

  const generateHash = useCallback(
    (overrideSettings?: Partial<GeneratorSettings>, overrideSiteTag?: string) => {
      // Use override siteTag if provided, otherwise use current state
      const useSiteTag = overrideSiteTag ?? siteTag;

      if (!useSiteTag.trim()) {
        showStatus(t("generator.siteTag.empty"), theme.status.info);
        return;
      }
      if (!masterKey.trim()) {
        showStatus(t("generator.masterKey.empty"), theme.status.warning);
        return;
      }

      // Use override settings if provided, otherwise use current state
      const useDigits = overrideSettings?.digits ?? digits;
      const usePunctuation = overrideSettings?.punctuation ?? punctuation;
      const useMixedCase = overrideSettings?.mixedCase ?? mixedCase;
      const useNoSpecial = overrideSettings?.noSpecial ?? noSpecial;
      const useDigitsOnly = overrideSettings?.digitsOnly ?? digitsOnly;
      const usePasswordLength = overrideSettings?.passwordLength ?? passwordLength;

      const hashText = PassHashCommon.generateHashWord(
        useSiteTag,
        masterKey,
        usePasswordLength,
        useDigits,
        usePunctuation,
        useMixedCase,
        useNoSpecial,
        useDigitsOnly,
      );
      setHashWord(hashText);

      // Store site tag settings
      storeSiteTag(useSiteTag, {
        digits: useDigits,
        punctuation: usePunctuation,
        mixedCase: useMixedCase,
        special: !useNoSpecial,
        digitsOnly: useDigitsOnly,
        length: usePasswordLength,
      });

      // Reset master key clear timer on successful generation
      scheduleMasterKeyClear();
    },
    [
      siteTag,
      masterKey,
      passwordLength,
      digits,
      punctuation,
      mixedCase,
      noSpecial,
      digitsOnly,
      showStatus,
      scheduleMasterKeyClear,
      storeSiteTag,
      t,
      theme,
    ],
  );

  // Auto-regenerate password when settings change (if password is already generated)
  useEffect(() => {
    if (hashWord && siteTag.trim().length > 0 && masterKey.trim().length > 0) {
      generateHash();
    }
  }, [
    digits,
    punctuation,
    mixedCase,
    noSpecial,
    digitsOnly,
    passwordLength,
    hashWord,
    siteTag,
    masterKey,
    generateHash,
  ]);

  const openHintsFor = useCallback(
    (text: string) => {
      setHintsOpen(filterEntries(text, keeperData).length > 0);
    },
    [keeperData],
  );

  const handleGeneratePress = useCallback(() => {
    generateHash();
  }, [generateHash]);

  const handleSiteTagChange = useCallback(
    (text: string) => {
      setSiteTag(text);
      // Clear password to require manual generation
      setHashWord("");

      const siteObj = createSiteObj(text);

      // If no version, try to extract site tag from URL
      if (isNaN(siteObj.ver)) {
        if (siteObj.tag.startsWith("http://") || siteObj.tag.startsWith("https://")) {
          try {
            const url = new URL(siteObj.tag);
            const hostParts = url.hostname.split(".");
            let startIdx = 0;
            let endIdx = hostParts.length;

            if (hostParts[0] === "www") {
              startIdx = 1;
            }
            if (startIdx < endIdx) {
              endIdx = endIdx - 1;
            }

            if (startIdx < endIdx) {
              const extracted = hostParts.slice(startIdx, endIdx).join(".").toLowerCase();
              siteObj.tag = extracted;
              showStatus(t("generator.siteTag.extractedFromUrl"), theme.status.success);
            }
          } catch {
            // Invalid URL, ignore
          }
        }
      }

      const normalizedText = toString(siteObj);
      if (normalizedText.trim() !== text) {
        showStatus(t("generator.siteTag.hasSpaces"), theme.status.warning);
      }
      setSiteTag(normalizedText);
      openHintsFor(normalizedText);
    },
    [showStatus, t, openHintsFor, theme],
  );

  const handleMasterKeyChange = useCallback(
    (text: string) => {
      setMasterKey(text);
      // Clear password to require manual generation
      setHashWord("");
      scheduleMasterKeyClear();
      if (text.trim() !== text) {
        showStatus(t("generator.masterKey.hasSpaces"), theme.status.warning);
      }
    },
    [showStatus, scheduleMasterKeyClear, t, theme],
  );

  const handleBump = useCallback(() => {
    const siteObj = createSiteObj(siteTag);
    siteObj.ver = isNaN(siteObj.ver) ? 1 : siteObj.ver + 1;
    const bumpedTag = toString(siteObj);
    setSiteTag(bumpedTag);

    if (masterKey.length > 0) {
      // Generate for the bumped tag: the closure still holds the previous one,
      // which used to write an entry for the tag the user is moving away from.
      generateHash(undefined, bumpedTag);
    }
  }, [siteTag, masterKey, generateHash]);

  // Handle hint selection from dropdown
  const handleHintSelect = useCallback(
    (keepObj: KeepObj) => {
      // Clear any pending blur timeout to prevent hints from hiding before selection
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
        blurTimeoutRef.current = null;
      }

      const tagStr = toString(keepObj);
      setSiteTag(tagStr);
      setHintsOpen(false);

      // Apply saved settings if available
      if (keepObj.settings) {
        const next = keeperSettingsToGenerator(keepObj.settings, settings);
        applyGeneratorSettings(next);

        if (masterKey.length > 0) {
          generateHash(
            {
              digits: next.digits,
              punctuation: next.punctuation,
              mixedCase: next.mixedCase,
              noSpecial: next.noSpecial,
              digitsOnly: next.digitsOnly,
              passwordLength: next.passwordLength,
            },
            tagStr,
          );
        }
      } else {
        if (masterKey.length > 0) {
          generateHash(undefined, tagStr);
        }
      }
    },
    [masterKey, generateHash, settings, applyGeneratorSettings],
  );

  const handleSaveSettings = useCallback((): void => {
    persistSettings();
    showStatus(t("generator.buttons.settingsSaved"), theme.status.success);
  }, [persistSettings, showStatus, t, theme]);

  const hasChanges =
    savedSettings.digits !== digits ||
    savedSettings.punctuation !== punctuation ||
    savedSettings.mixedCase !== mixedCase ||
    savedSettings.noSpecial !== noSpecial ||
    savedSettings.digitsOnly !== digitsOnly ||
    savedSettings.passwordLength !== passwordLength;

  const currentTag = toString(createSiteObj(siteTag));
  // Keeper is keyed by the base tag, so a versioned tag ("bank:2") must look up
  // the entry stored for its site instead of missing it.
  const storedEntry = keeperData.get(createSiteObj(siteTag).tag);
  const currentCodes = generatorSettingsToCodes(settings);
  // The store blocks a write only when the settings are incompatible, so the
  // prompt has to use the same predicate: a wildcard entry is filled silently
  // on the next Generate and never needs a decision.
  // No password is required first: an entry opened from Keeper is edited here, and the
  // save has to be reachable before the user generates anything.
  const storedSettingsDiffer = storedEntry !== undefined && !areSettingsCompatible(storedEntry.settings, currentCodes);
  const showKeeperUpdate = keeperWritable && storedSettingsDiffer;
  const differingFieldLabels =
    storedEntry === undefined
      ? []
      : differingFields(storedEntry.settings, currentCodes).map((field) => t(KEEPER_FIELD_LABELS[field]));

  const handleUpdateSavedSettings = useCallback(async (): Promise<void> => {
    const updated = await updateSavedSettings(currentTag);
    showStatus(
      updated ? t("generator.keeper.settingsUpdated") : t("generator.keeper.settingsUpdateFailed"),
      updated ? theme.status.success : theme.status.error,
    );
  }, [currentTag, updateSavedSettings, showStatus, t, theme]);

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        scrollEnabled={!hintsOpen}
        pointerEvents={hintsOpen ? "box-none" : "auto"}
        keyboardShouldPersistTaps="always"
      >
        {/* Keeper persistence paused: password generation keeps working */}
        {!keeperWritable && (
          <View style={styles.keeperWarning} testID="keeper-paused-banner">
            <Text style={styles.keeperWarningText}>{t("generator.keeper.paused")}</Text>
          </View>
        )}

        {/* Card 1: Generation */}
        <Card style={styles.generationCard}>
          {/* Site tag input with version bump */}
          <View style={[styles.inputRow, styles.inputRowRaised]}>
            <Text style={styles.inputLabel}>{t("generator.siteTag.label")}</Text>
            <View style={styles.inputWithButtonContainer}>
              <View style={styles.inputWithButton}>
                <TextInput
                  ref={siteTagInputRef}
                  style={styles.textInput}
                  placeholder={t("generator.siteTag.placeholder")}
                  placeholderTextColor={theme.textMuted}
                  value={siteTag}
                  onChangeText={handleSiteTagChange}
                  onFocus={() => {
                    // Rows are already derived from the current tag; focus only
                    // decides whether they are shown.
                    openHintsFor(siteTag);
                  }}
                  onBlur={() => {
                    // Delay hiding to allow hint selection
                    blurTimeoutRef.current = setTimeout(() => {
                      setHintsOpen(false);
                      blurTimeoutRef.current = null;
                    }, 200);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  selectTextOnFocus
                  accessibilityLabel={t("generator.siteTag.label")}
                  accessibilityRole="none"
                  accessibilityHint="Enter site tag for password generation"
                  testID="site-tag-input"
                />
                <TouchableOpacity
                  style={styles.bumpButton}
                  onPress={handleBump}
                  disabled={!siteTag}
                  accessibilityLabel={`${t("generator.buttons.bump")} version`}
                  accessibilityRole="button"
                  accessibilityHint="Increase site tag version number"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <LinearGradient
                    colors={theme.accentGradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.bumpButtonGradient}
                  />
                  <View style={styles.bumpButtonInner}>
                    <Text style={styles.bumpButtonText}>+1</Text>
                  </View>
                </TouchableOpacity>
              </View>
              {/* Hints dropdown - positioned absolutely within container */}
              {hintsOpen && hints.length > 0 && (
                <View style={styles.hintsDropdownWrapper}>
                  <SiteHintsDropdown hints={hints} onSelect={handleHintSelect} currentSiteTag={siteTag} />
                </View>
              )}
            </View>
          </View>

          {/* Master key input with visibility toggle */}
          <View style={styles.inputRow}>
            <Text style={styles.inputLabel}>{t("generator.masterKey.label")}</Text>
            <View style={styles.inputWithButton}>
              <TextInput
                style={styles.textInput}
                placeholder={t("generator.masterKey.placeholder")}
                placeholderTextColor={theme.textMuted}
                value={masterKey}
                onChangeText={handleMasterKeyChange}
                autoCapitalize="none"
                autoCorrect={false}
                selectTextOnFocus
                secureTextEntry={!unmaskMasterKey}
                onSubmitEditing={handleGeneratePress}
                accessibilityLabel={t("generator.masterKey.label")}
                accessibilityRole="none"
                accessibilityHint="Enter your secret master phrase"
                testID="master-key-input"
              />
              <TouchableOpacity
                style={styles.toggleButton}
                onPress={() => setUnmaskMasterKey(!unmaskMasterKey)}
                accessibilityLabel={unmaskMasterKey ? t("generator.masterKey.mask") : t("generator.masterKey.unmask")}
                accessibilityRole="button"
                accessibilityHint={unmaskMasterKey ? "Hide master key" : "Show master key"}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <View style={styles.toggleButtonInner}>
                  <Text style={styles.toggleButtonText}>{unmaskMasterKey ? "👁️" : "🔒"}</Text>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Password output or Generate button */}
          <View style={styles.inputRow}>
            <Text style={styles.inputLabel}>{t("generator.password.label")}</Text>
            {hashWord ? (
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.textInput, styles.passwordOutput]}
                  value={hashWord}
                  readOnly
                  accessibilityLabel={t("generator.password.label")}
                  accessibilityRole="text"
                  accessibilityHint="Generated password, use the copy button to copy it"
                  testID="password-output"
                />
                <TouchableOpacity
                  style={styles.copyButton}
                  onPress={copyPassword}
                  accessibilityRole="button"
                  accessibilityLabel={t("generator.password.copy")}
                  accessibilityHint="Copy the generated password into the clipboard"
                  testID="password-copy-button"
                >
                  <ClipboardIcon color={theme.accentText} />
                </TouchableOpacity>
              </View>
            ) : (
              <Button
                title="generator.buttons.generate"
                onPress={handleGeneratePress}
                disabled={!siteTag.trim() || !masterKey.trim()}
                style={styles.generateButtonFull}
                testID="generate-button"
              />
            )}
          </View>

          {/* Saved settings differ from the current ones: explicit update only */}
          {showKeeperUpdate && (
            <View style={styles.keeperUpdateRow} testID="keeper-update-row">
              <View style={styles.keeperUpdateTextGroup}>
                <Text style={styles.keeperUpdateText}>{t("generator.keeper.settingsDiffer")}</Text>
                {differingFieldLabels.length > 0 ? (
                  <Text style={styles.keeperUpdateDiff} testID="keeper-update-diff">
                    {t("generator.keeper.differingFields", { fields: differingFieldLabels.join(", ") })}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.keeperUpdateButton}
                onPress={handleUpdateSavedSettings}
                accessibilityRole="button"
                accessibilityLabel={t("generator.keeper.updateSettings")}
                testID="keeper-update-button"
              >
                <Text style={styles.keeperUpdateButtonText}>{t("generator.keeper.updateSettings")}</Text>
              </TouchableOpacity>
            </View>
          )}
        </Card>

        {/* Card 2: Settings (Requirements and Restrictions side by side) */}
        <Card style={styles.settingsCard}>
          <View style={styles.settingsRow}>
            {/* Requirements column */}
            <View style={styles.settingsColumn}>
              <Text style={styles.cardSectionTitle}>{t("generator.requirements.title")}</Text>
              <CompactSettingRow
                label="generator.requirements.digits"
                symbol={t("generator.requirements.digitsSymbol")}
                value={digits}
                onValueChange={(value) => setSetting("digits", value)}
                hideLabel={true}
              />
              <CompactSettingRow
                label="generator.requirements.punctuation"
                symbol={t("generator.requirements.punctuationSymbol")}
                value={punctuation}
                onValueChange={(value) => setSetting("punctuation", value)}
                disabled={noSpecial || digitsOnly}
                hideLabel={true}
              />
              <CompactSettingRow
                label="generator.requirements.mixedCase"
                symbol={t("generator.requirements.mixedCaseSymbol")}
                value={mixedCase}
                onValueChange={(value) => setSetting("mixedCase", value)}
                disabled={digitsOnly}
                hideLabel={true}
              />
            </View>

            {/* Restrictions column */}
            <View style={styles.settingsColumn}>
              <Text style={styles.cardSectionTitle}>{t("generator.restrictions.title")}</Text>
              <CompactSettingRow
                label="generator.restrictions.noSpecial"
                symbol={t("generator.restrictions.noSpecialSymbol")}
                value={noSpecial}
                onValueChange={(value) => setSetting("noSpecial", value)}
                hideLabel={true}
              />
              <CompactSettingRow
                label="generator.restrictions.digitsOnly"
                symbol={t("generator.restrictions.digitsOnlySymbol")}
                value={digitsOnly}
                onValueChange={(value) => setSetting("digitsOnly", value)}
                hideLabel={true}
              />
              <LengthSliderRow value={passwordLength} onChange={(value) => setSetting("passwordLength", value)} />
            </View>
          </View>
        </Card>
      </ScrollView>

      {/* Status message */}
      <View style={styles.statusBar}>
        <StatusMessage text={statusMsg.text} color={statusMsg.color} />
      </View>

      {/* Save settings button at bottom */}
      <View style={styles.bottomBar}>
        <Button
          title="generator.buttons.saveSettings"
          onPress={handleSaveSettings}
          disabled={!hasChanges}
          style={styles.saveButton}
          textStyle={styles.saveButtonTextStyle}
        />
      </View>
    </View>
  );
}

export default GeneratorScreen;
