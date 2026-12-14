import appConfig from "../../app.json";

type BuildPropertiesPlugin = [string, { android: Record<string, unknown> }];

function buildPropertiesPlugin(): BuildPropertiesPlugin | undefined {
  return (appConfig.expo.plugins as unknown[]).find(
    (plugin): plugin is BuildPropertiesPlugin => Array.isArray(plugin) && plugin[0] === "expo-build-properties",
  );
}

describe("release build configuration", () => {
  it("enables R8 minification and resource shrinking", () => {
    const android = buildPropertiesPlugin()?.[1].android;
    expect(android).toBeDefined();
    expect(android?.enableMinifyInReleaseBuilds).toBe(true);
    expect(android?.enableShrinkResourcesInReleaseBuilds).toBe(true);
  });

  it("registers the R8 optimization plugin", () => {
    expect(appConfig.expo.plugins as unknown[]).toContain("./plugins/withR8Optimization.js");
  });

  // R8 optimization drops the field expo-modules-core keeps each Record property's
  // @Field annotation in, so every module call taking a Record argument is rejected
  // with a cast error: expo-secure-store cannot read or write the keeper and
  // expo-clipboard cannot copy. Keeping the annotation types restores both.
  it("keeps the Expo record annotations that R8 optimization strips", () => {
    const android = buildPropertiesPlugin()?.[1].android;
    expect(android?.extraProguardRules).toContain("-keep @interface expo.modules.kotlin.records.** { *; }");
  });
});
