module.exports = function (api) {
  api.cache(() => true);
  const isWeb = api.caller ? api.caller((caller) => caller?.platform === "web") : false;

  const plugins = [
    [
      "module-resolver",
      {
        alias: {
          "@": "./src",
          "@/shared": "./shared",
          "better-auth/react": "./node_modules/better-auth/dist/client/react/index.cjs",
          "better-auth/client/plugins":
            "./node_modules/better-auth/dist/client/plugins/index.cjs",
          "@better-auth/expo/client": "./node_modules/@better-auth/expo/dist/client.cjs",
        },
      },
    ],
    "@babel/plugin-proposal-export-namespace-from",
    // Reanimated 4 needs the worklets plugin on every platform, web included (must stay last).
    "react-native-worklets/plugin",
  ].filter(Boolean);

  return {
    presets: [
      ["babel-preset-expo", { jsxImportSource: "nativewind", unstable_transformImportMeta: true }],
      "nativewind/babel",
    ],
    plugins,
  };
};
