import * as Clipboard from "expo-clipboard";
import { Alert } from "react-native";
import { act, create, ReactTestRenderer } from "react-test-renderer";

import { useAppStore } from "../../state/app-store";
import KeeperScreen from "../KeeperScreen";

import type { KeepObj } from "../../utils/keeper";

const mockNavigate = jest.fn();

jest.mock("@react-navigation/native", (): unknown => ({
  useFocusEffect: (): void => undefined,
  useNavigation: (): { navigate: (name: string) => void } => ({ navigate: mockNavigate }),
}));
jest.mock("@expo/vector-icons", (): { Ionicons: () => null } => ({ Ionicons: () => null }));
jest.mock("expo-clipboard", (): unknown => ({
  getStringAsync: jest.fn(async () => ""),
  setStringAsync: jest.fn(async () => true),
}));
jest.mock("../../utils/keeper-file", (): unknown => ({
  isFileTransferAvailable: (): boolean => false,
  exportKeeperToFile: jest.fn(),
  pickKeeperFileText: jest.fn(),
}));
jest.mock("../../utils/keeper-backup", (): unknown => ({
  listKeeperBackups: jest.fn(async () => []),
  getLastKeeperExportAt: jest.fn(async () => null),
  getLastKeeperChangeAt: jest.fn(async () => null),
  recordKeeperExport: jest.fn(async () => undefined),
  readKeeperBackup: jest.fn(async () => null),
  deleteKeeperBackup: jest.fn(async () => true),
}));

afterEach(() => {
  jest.restoreAllMocks();
});

const wildcardSettings = {
  digits: null,
  punctuation: null,
  mixedCase: null,
  special: null,
  digitsOnly: null,
  length: null,
};

function entry(tag: string, length: number | null): KeepObj {
  return {
    tag,
    ver: NaN,
    settings:
      length === null
        ? wildcardSettings
        : { digits: true, punctuation: false, mixedCase: true, special: false, digitsOnly: false, length },
  };
}

function setKeeper(status: "ok" | "key-lost" | "key-unavailable", entries: KeepObj[]): void {
  useAppStore.setState({
    keeperData: new Map(entries.map((keepObj) => [keepObj.tag, keepObj])),
    keeperStatus: status,
    legacySweep: { kind: "none" },
    backups: [],
    lastExportAt: null,
    lastChangeAt: null,
  });
}

function render(): ReactTestRenderer {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(<KeeperScreen />);
  });
  if (!renderer) {
    throw new Error("KeeperScreen did not render");
  }
  return renderer;
}

function hostNodes(renderer: ReactTestRenderer, testID: string): ReactTestRenderer["root"][] {
  return renderer.root
    .findAllByProps({ testID })
    .filter((node) => typeof node.type === "string") as ReactTestRenderer["root"][];
}

function rowNodes(renderer: ReactTestRenderer): ReactTestRenderer["root"][] {
  return renderer.root
    .findAllByProps({ testID: "keeper-entry-row" })
    .filter((node) => typeof node.props.onDelete === "function") as ReactTestRenderer["root"][];
}

function pressable(renderer: ReactTestRenderer, testID: string): ReactTestRenderer["root"] {
  const node = renderer.root.findAllByProps({ testID }).find((candidate) => typeof candidate.type !== "string");
  if (!node) {
    throw new Error(`No pressable with testID ${testID}`);
  }
  return node;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType("Text" as never)
    .map((node) => node.children.filter((child) => typeof child === "string").join(""))
    .filter((text) => text.length > 0);
}

describe("KeeperScreen", () => {
  beforeEach(() => {
    useAppStore.setState({
      importKeeperText: jest.fn(async () => true),
      discardKeeper: jest.fn(async () => true),
      recoverFromLegacy: jest.fn(async () => []),
      keepKeeperOnly: jest.fn(async () => undefined),
      restoreFromBackup: jest.fn(async () => true),
      removeBackup: jest.fn(async () => true),
      noteExported: jest.fn(async () => undefined),
      retryKeeperLoad: jest.fn(async () => undefined),
      refreshBackups: jest.fn(async () => undefined),
    });
  });

  it("never prints an entry count while keeper cannot be opened", () => {
    setKeeper("key-lost", []);
    const rendered = texts(render());

    expect(rendered.some((text) => /Entries?:?\s*\d+/.test(text))).toBe(false);
    expect(rendered.some((text) => text.includes("Entries unavailable"))).toBe(true);
  });

  it("lists one row per kept entry with its settings", () => {
    setKeeper("ok", [entry("bank.example", 16), entry("github.com", null)]);
    const renderer = render();

    expect(hostNodes(renderer, "keeper-entry-row")).toHaveLength(2);
    const labels = hostNodes(renderer, "keeper-entry-row").map((row) => row.props.accessibilityLabel as string);
    expect(labels).toEqual([
      "bank.example, Digits, No punctuation, Mixed case, No special, Other characters allowed, Size 16",
      "github.com, all settings open",
    ]);
  });

  it("shows the empty state instead of rows when nothing is kept", () => {
    setKeeper("ok", []);
    const renderer = render();

    expect(hostNodes(renderer, "keeper-entry-row")).toHaveLength(0);
    expect(texts(renderer).some((text) => text.includes("Nothing is kept yet"))).toBe(true);
  });

  it("keeps the raw blob behind a collapsed disclosure", () => {
    setKeeper("ok", [entry("bank.example", 16)]);
    const renderer = render();

    expect(hostNodes(renderer, "keeper-data-textarea")).toHaveLength(0);

    act(() => {
      renderer.root.findByProps({ testID: "keeper-blob-toggle" }).props.onPress();
    });

    expect(hostNodes(renderer, "keeper-data-textarea")).toHaveLength(1);
  });

  it("opens a tapped entry in the Generator", () => {
    const kept = entry("bank.example", 16);
    setKeeper("ok", [kept]);
    const renderer = render();

    act(() => {
      rowNodes(renderer)[0].props.onPress();
    });

    expect(useAppStore.getState().pendingEdit).toEqual({ tag: "bank.example", settings: kept.settings });
    expect(mockNavigate).toHaveBeenCalledWith("Generator");
  });

  it("deletes a row and keeps it recoverable", async () => {
    const kept = entry("bank.example", 16);
    setKeeper("ok", [kept]);
    const removeKeeperEntry = jest.fn(async () => kept);
    useAppStore.setState({ removeKeeperEntry });
    const renderer = render();

    await act(async () => {
      await rowNodes(renderer)[0].props.onDelete();
    });

    expect(removeKeeperEntry).toHaveBeenCalledWith("bank.example");
    expect(hostNodes(renderer, "keeper-undo-bar")).toHaveLength(1);
  });

  it("puts the deleted entry back from the undo bar", async () => {
    const kept = entry("bank.example", 16);
    setKeeper("ok", [kept]);
    const restoreKeeperEntry = jest.fn(async () => true);
    useAppStore.setState({ removeKeeperEntry: jest.fn(async () => kept), restoreKeeperEntry });
    const renderer = render();

    await act(async () => {
      await rowNodes(renderer)[0].props.onDelete();
    });
    await act(async () => {
      await pressable(renderer, "keeper-undo-button").props.onPress();
    });

    expect(restoreKeeperEntry).toHaveBeenCalledWith(kept);
    expect(hostNodes(renderer, "keeper-undo-bar")).toHaveLength(0);

    // The status line schedules its own fade-out; unmounting clears that timer.
    act(() => {
      renderer.unmount();
    });
  });

  it("insists on an export before importing over data changed since the last one", async () => {
    setKeeper("ok", [entry("bank.example", 16)]);
    useAppStore.setState({ lastChangeAt: 2000, lastExportAt: 1000 });
    (Clipboard.getStringAsync as jest.Mock).mockResolvedValueOnce("other=D8");
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const renderer = render();

    await act(async () => {
      await pressable(renderer, "paste-button").props.onPress();
    });

    expect(alertSpy.mock.calls[0][0]).toBe("No copy newer than your data");
    act(() => {
      renderer.unmount();
    });
  });

  it("imports without the gate when the last export is newer than the data", async () => {
    setKeeper("ok", [entry("bank.example", 16)]);
    useAppStore.setState({ lastChangeAt: 1000, lastExportAt: 2000 });
    (Clipboard.getStringAsync as jest.Mock).mockResolvedValueOnce("other=D8");
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const renderer = render();

    await act(async () => {
      await pressable(renderer, "paste-button").props.onPress();
    });

    expect(alertSpy.mock.calls[0][0]).toBe("Import confirmation");
    act(() => {
      renderer.unmount();
    });
  });

  it("lists app backups and restores one after confirmation", async () => {
    setKeeper("ok", [entry("bank.example", 16)]);
    const uri = "file:///documents/keeper-backups/pre-encryption-20240101-120000.txt";
    useAppStore.setState({
      backups: [{ slug: "pre-encryption", fileName: "pre-encryption-20240101-120000.txt", uri, createdAt: 0 }],
    });
    const restoreFromBackup = jest.fn(async () => true);
    useAppStore.setState({ restoreFromBackup });
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const renderer = render();

    expect(hostNodes(renderer, "keeper-backup-restore")).toHaveLength(1);

    act(() => {
      pressable(renderer, "keeper-backup-restore").props.onPress();
    });
    expect(alertSpy.mock.calls[0][0]).toBe("Restore this backup?");

    const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[];
    await act(async () => {
      await buttons[1].onPress?.();
    });
    expect(restoreFromBackup).toHaveBeenCalledWith(uri);

    act(() => {
      renderer.unmount();
    });
  });
});
