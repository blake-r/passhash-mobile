import { Text } from "react-native";
import { act, create, ReactTestRenderer } from "react-test-renderer";

import SwipeableRow from "../SwipeableRow";

jest.mock("@expo/vector-icons", (): { Ionicons: () => null } => ({ Ionicons: () => null }));

function pressable(renderer: ReactTestRenderer, testID: string): ReactTestRenderer["root"] {
  const node = renderer.root.findAllByProps({ testID }).find((candidate) => typeof candidate.type !== "string");
  if (!node) {
    throw new Error(`No pressable with testID ${testID}`);
  }
  return node;
}

function rowButton(renderer: ReactTestRenderer): ReactTestRenderer["root"] {
  const node = renderer.root
    .findAllByProps({ testID: "row" })
    .find((candidate) => typeof candidate.props.onAccessibilityAction === "function");
  if (!node) {
    throw new Error("No row button rendered");
  }
  return node;
}

function render(onDelete: jest.Mock, onPress: jest.Mock = jest.fn()): ReactTestRenderer {
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(
      <SwipeableRow
        testID="row"
        accessibilityLabel="bank, digits"
        accessibilityHint="Opens this entry in Generator"
        deleteLabel="Delete bank"
        onPress={onPress}
        onDelete={onDelete}
      >
        <Text>bank</Text>
      </SwipeableRow>,
    );
  });
  if (!renderer) {
    throw new Error("SwipeableRow did not render");
  }
  return renderer;
}

describe("SwipeableRow", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("keeps the row pressable and names both actions for assistive technology", () => {
    const onPress = jest.fn();
    const renderer = render(
      jest.fn(async () => true),
      onPress,
    );
    const row = rowButton(renderer);

    expect(row.props.accessibilityLabel).toBe("bank, digits");
    expect(row.props.accessibilityActions.map((action: { name: string }) => action.name)).toEqual([
      "activate",
      "delete",
    ]);

    act(() => {
      row.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("deletes when the revealed affordance is tapped", async () => {
    const onDelete = jest.fn(async () => true);
    const renderer = render(onDelete);

    act(() => {
      pressable(renderer, "row-delete").props.onPress();
    });
    await act(async () => {
      jest.runAllTimers();
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("deletes through the accessibility action without a gesture", async () => {
    const onDelete = jest.fn(async () => true);
    const renderer = render(onDelete);

    act(() => {
      rowButton(renderer).props.onAccessibilityAction({ nativeEvent: { actionName: "delete" } });
    });
    await act(async () => {
      jest.runAllTimers();
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("activates through the accessibility action", () => {
    const onPress = jest.fn();
    const renderer = render(
      jest.fn(async () => true),
      onPress,
    );

    act(() => {
      rowButton(renderer).props.onAccessibilityAction({ nativeEvent: { actionName: "activate" } });
    });

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("does not delete twice when the affordance is tapped repeatedly", async () => {
    const onDelete = jest.fn(async () => true);
    const renderer = render(onDelete);

    act(() => {
      pressable(renderer, "row-delete").props.onPress();
      pressable(renderer, "row-delete").props.onPress();
    });
    await act(async () => {
      jest.runAllTimers();
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
