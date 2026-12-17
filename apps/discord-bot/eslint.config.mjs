import shared from '@heritage/config-eslint';

export default [
  ...shared,
  {
    files: ['**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@heritage/database',
                '@heritage/database/*',
                '@prisma/client',
                '@prisma/client/*',
              ],
              message: 'Le bot passe par l’API du site (src/services/api-client.ts), ADR 0005.',
            },
            {
              group: ['@heritage/website', '@heritage/website/*'],
              message: 'Ne pas importer une application.',
            },
          ],
        },
      ],
    },
  },
];
