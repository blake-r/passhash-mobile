import appConfig from "../../app.json";

type BuildPropertiesPlugin = [string, { android: Record<string, unknown> }];

function buildPropertiesPlugin(): BuildPropertiesPlugin | undefined {
  return (appConfig.expo.plugins as unknown[]).find(
    (plugin): plugin is BuildPropertiesPlugin => Array.isArray(plugin) && plugin[0] === "expo-build-properties",
  );
}

describe("release build configuration", () => {
  // R8 minification breaks the reflective argument conversion of Expo modules:
  // expo-secure-store rejects every call, so the encrypted keeper cannot be read
  // or written. Re-enable only with a build verified on a device.
  it("keeps R8 minification and resource shrinking off", () => {
    const android = buildPropertiesPlugin()?.[1].android;
    expect(android).toBeDefined();
    expect(android?.enableMinifyInReleaseBuilds).toBeUndefined();
    expect(android?.enableShrinkResourcesInReleaseBuilds).toBeUndefined();
  });

  it("does not register the R8 optimization plugin", () => {
    expect(appConfig.expo.plugins as unknown[]).not.toContain("./plugins/withR8Optimization.js");
  });
});
