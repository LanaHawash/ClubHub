import type { Config } from 'jest';
import { pathsToModuleNameMapper } from 'ts-jest';
import ts from 'typescript';

const { config: tsconfig } = ts.readConfigFile(
  './tsconfig.json',
  ts.sys.readFile,
);

const paths =
  tsconfig?.compilerOptions?.paths ?? {};

const config: Config = {
  moduleFileExtensions: [
    'js',
    'json',
    'ts',
  ],

  rootDir: '.',

  testRegex: '.*\\.spec\\.ts$',

  testPathIgnorePatterns: [
  '/node_modules/',
  '\\.runtime\\.spec\\.ts$',
],

  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },

  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',

    ...pathsToModuleNameMapper(
      paths,
      {
        prefix: '<rootDir>/',
      },
    ),
  },

  collectCoverageFrom: [
    'src/**/*.(t|j)s',
    'libs/**/*.(t|j)s',
    'apps/**/*.(t|j)s',
  ],

  coverageDirectory: './coverage',

  testEnvironment: '<rootDir>/test/helpers/test-database-environment.ts',

  maxWorkers: 1,

  // Database and certificate tests run whole workflows, which can pass the default 5 seconds.
  testTimeout: 30_000,
};

export default config;
