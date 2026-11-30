import { act, create, ReactTestRenderer } from "react-test-renderer";

import { useAppStore } from "../../state/app-store";
import KeeperScreen from "../KeeperScreen";

import type { KeepObj } from "../../utils/keeper";

jest.mock("@react-navigation/native", (): unknown => ({ useFocusEffect: (): void => undefined }));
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
    quarantine: [],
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
      restoreQuarantineEntry: jest.fn(async () => true),
      retryKeeperLoad: jest.fn(async () => undefined),
      refreshQuarantine: jest.fn(async () => undefined),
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
      "bank.example, Digits, Punctuation off, Mixed case, No special, Digits only off, Size 16",
      "github.com, Digits any value, Punctuation any value, Mixed case any value, No special any value, Digits only any value, Size any value",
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
});
