import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import dddBoundaries from "./eslint-rules/ddd-boundaries.mjs";

export default tseslint.config(
    {
        ignores: [
            ".next/**",
            "generated/**",
            "node_modules/**",
            "public/**",
            "next-env.d.ts",
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ["**/*.{ts,tsx}"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.browser,
                ...globals.node,
            },
        },
        plugins: {
            "react-hooks": reactHooks,
        },
        rules: {
            "react-hooks/rules-of-hooks": "error",
            "react-hooks/exhaustive-deps": "warn",
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-unused-vars": [
                "warn",
                {
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                },
            ],
            "no-unused-expressions": "warn",
            "@typescript-eslint/no-unused-expressions": "warn",
            "prefer-const": "warn",
        },
    },
    {
        files: ["server/**/*.ts"],
        plugins: {
            "ddd-boundaries": dddBoundaries,
        },
        rules: {
            "ddd-boundaries/no-cross-domain-import": "error",
        },
    },
    {
        files: ["eslint-rules/**/*.mjs", "*.config.mjs"],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
    },
);
