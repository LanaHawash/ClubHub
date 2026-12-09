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

  testEnvironment: 'node',

  setupFilesAfterEnv: [
    '<rootDir>/test/helpers/setup-test-database-isolation.ts',
  ],

  maxWorkers: 1,
};

export default config;