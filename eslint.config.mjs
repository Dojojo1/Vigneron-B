import shared from '@heritage/config-eslint';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const webFiles = ['apps/website/**/*.{ts,tsx}'];
const scopedNext = [...nextVitals, ...nextTypescript].map((config) => ({
  ...config,
  files: webFiles,
}));

export default [
  ...shared,
  ...scopedNext,
  {
    settings: { next: { rootDir: ['apps/website/'] } },
  },
  {
    files: webFiles,
    // Règle du Pages Router ; l'application utilise uniquement l'App Router.
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },
];
