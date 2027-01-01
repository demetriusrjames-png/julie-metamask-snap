import type { SnapConfig } from '@metamask/snaps-cli';

const config: SnapConfig = {
  input: 'src/index.ts',
  server: { port: 8080 },
  stats: { builtIns: false },
};

export default config;
