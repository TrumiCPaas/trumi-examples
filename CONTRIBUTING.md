# Contributing

Check the [open issues](https://github.com/TrumiCPaas/trumi-examples/issues) before reporting a bug or suggesting an improvement. For a new issue, describe what you expected, what happened, and how to reproduce it.

Create a branch in your fork and open a pull request against `main`. Explain what changed and how you tested it. Check links in the preview and use synthetic data in examples.

Follow the [installation guide](README.md#install-from-source) and run `npm run check` from the repository root. Keep the examples offline and avoid recording codes, tokens, addresses, or credentials in test output.

When changing a package version or commit, update [versions.json](versions.json), the [installation commands](README.md#install-from-source), and [CI](.github/workflows/ci.yml) together. Test with a fresh installation of both archives to catch dependency mismatches.

For security issues, follow the [private reporting process](SECURITY.md).
