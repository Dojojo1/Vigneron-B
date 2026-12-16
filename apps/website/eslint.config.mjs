import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import shared from '@heritage/config-eslint';

const config = [
  ...shared,
  ...nextVitals,
  ...nextTypescript,
  {
    // Règle du Pages Router ; cette application utilise uniquement l'App Router.
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },
];
export default config;
