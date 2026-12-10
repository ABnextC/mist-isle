// 코드 점검(lint): npm install 한 번 뒤 `npm run lint`.
// 정의 안 된 이름, 같은 키 두 번, 닿지 않는 코드처럼 실제 결함이 될 것만 잡는다(모양 규칙은 끔).
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['vendor/**', 'node_modules/**', 'graphify-out/**', 'stylized/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.worker },
    },
    rules: {
      'no-unused-vars': 'off', 'no-empty': 'off', 'no-useless-escape': 'off', 'no-prototype-builtins': 'off',
      'no-cond-assign': 'off', 'no-fallthrough': 'off', 'no-case-declarations': 'off', 'no-control-regex': 'off',
      'no-constant-condition': 'off', 'no-unused-private-class-members': 'off', 'no-useless-assignment': 'off',
      'preserve-caught-error': 'off',
    },
  },
];
