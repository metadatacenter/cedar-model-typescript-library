const path = require('path');

// webpack's default size advice is aimed at what a browser downloads before
// first paint, and 244 KiB is not a useful ceiling for a model library a
// consumer bundles into its own application. Named limits still catch regressions.
const performance = {
  maxAssetSize: 512000,
  maxEntrypointSize: 512000,
};

module.exports = [
  // CommonJS Output
  {
    entry: './src/index.ts',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: 'index.js',
      libraryTarget: 'commonjs2',
    },
    resolve: {
      extensions: ['.ts', '.js'],
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
      ],
    },
    mode: 'production',
    performance,
    devtool: 'source-map',
  },

  // ES Module Output
  {
    entry: './src/index.ts',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: 'index.esm.js',
      // Without this the bundle exports only `default`, so named imports
      // (`import { CedarReaders } from 'cedar-model-typescript-library'`)
      // resolve to undefined at runtime.
      library: { type: 'module' },
    },
    experiments: {
      outputModule: true,
    },
    resolve: {
      extensions: ['.ts', '.js'],
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
      ],
    },
    mode: 'production',
    performance,
    devtool: 'source-map',
  },

  // UMD Output
  {
    entry: './src/index.ts',
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: 'index.umd.js',
      library: 'CedarModelTypescriptLibrary',
      libraryTarget: 'umd',
      globalObject: 'this', // Necessary for UMD to work in both Node.js and browser
    },
    resolve: {
      extensions: ['.ts', '.js'],
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
      ],
    },
    mode: 'production',
    performance,
    devtool: 'source-map',
  },
];

// Each format has one minifier worker. Keep the three compilers inside the
// gate's allocation, including the one-worker diagnostic path.
const workers = Number(process.env.CEDAR_TEST_WORKERS ?? 3);
if (!Number.isInteger(workers) || workers < 1 || workers > 16) {
  throw new Error('CEDAR_TEST_WORKERS must be an integer between 1 and 16');
}
module.exports.parallelism = Math.min(3, workers);

// Pure policies are a separate entry: picker consumers must not download model/YAML machinery.
module.exports.push(
  ...module.exports.map((config) => ({
    ...config,
    entry: './src/policy.ts',
    output: {
      ...config.output,
      filename: config.output.filename.replace('index', 'policy'),
      ...(config.output.libraryTarget === 'umd' ? { library: 'CedarValidationPolicy' } : {}),
    },
    performance: {
      // Includes the small generated constraint-links validator (about 3.5 KiB), linear-time policy scanners, fast JSON/IRI paths, and the pattern matcher shared with Java (about 9.5 KiB); full artifact validators stay separate.
      maxAssetSize: 34200,
      maxEntrypointSize: 34200,
      hints: 'error',
      assetFilter: (name) => /^policy.*\.js$/.test(name),
    },
  })),
);

// The host validates retained JSON without downloading model readers and YAML a second time.
module.exports.push(...module.exports.slice(0, 3).map(config => ({
  ...config, entry: "./src/schema.ts", output: {...config.output, filename: config.output.filename.replace("index", "schema"), ...(config.output.libraryTarget === "umd" ? {library: "CedarSchemaValidation"} : {})},
})));
