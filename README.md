> [!WARNING]
> **No longer maintained.** 0.6.6 is the final release. Older versions can run code from a pack while installing it, so do not use them.

<div align="center">

<h1>Config Rocket</h1>

<h3>Easily create and deploy configurable config packs!</h3>
<img src="./branding.svg" alt="Project's branding image" width="320"/>
</div>

# config-rocket ![TypeScript heart icon](https://img.shields.io/badge/♡-%23007ACC.svg?logo=typescript&logoColor=white)

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![Codecov][codecov-src]][codecov-href]

* [config-rocket ](#config-rocket-)
  * [Overview \& Features](#overview--features)
    * [`CR` for users:](#cr-for-users)
    * [`CR` for creators:](#cr-for-creators)
    * [`CR` for developers / communities:](#cr-for-developers--communities)
  * [Usage](#usage)
    * [For users](#for-users)
    * [For creators](#for-creators)
  * [License](#license)
  * [Notes \& References](#notes--references)
    * [Ecosystem Terms / Dictionary Explained](#ecosystem-terms--dictionary-explained)
    * [cookiecutter](#cookiecutter)

## Overview & Features

**`config-rocket`** is a toolkit/engine that helps you create or install configurable `config-pack`s, which can range anywhere from some configuration files, a component, or even a full library template!

### `CR` for users:
  + **Cross-platform** 🪟🍏🐧
  + **Easy, interactive install** of any `config pack` and zip archives, whether its a public one shared by your friend, or your own, privately-stored.
    + Installing reads `rocket.config.json5` as data and does not run code from the pack. The installed files are still the pack author's: review them before you run or open the project, since files such as `package.json` or editor and tool configs can run commands later.

### `CR` for creators:
  + **Config type-safety**: `config-rocket` is powered by `Typescript (TS)`, and provides type-safety, autocompletion, typedoc documentation right in your IDE while crafting your configs.
  + **Powerful creator candies**:
    + `parameters` that works interactively with your users.
    + `variables`, `excludes`, `filesBuilder` helps you conditionally customize your assemble process without code execution.
    + `fuel` context support that help you reduces duplication work in multiple files.
    + `frame` template for the quick file-to-file base bones.
    + `snapshot` that helps simulating of an existing user project, ensuring your configs will deploy correctly. (Intended for more advanced use case like testing AI agents) (TBA)
  + **Easy shipping**: Bundle your `config pack`, or just create a zip archive, create a GitHub release, or upload it somewhere, and everyone can use it via `config-rocket` CLI!

### `CR` for developers / communities:
  + **Easily extendable**: tailor your own rules and functionalities via exported functions and hooks support, for example: [Roo Rocket](https://github.com/NamesMT/roo-rocket)

## Usage

### For users

```sh
npx config-rocket --repo="owner/repo"
# Or by url: `npx config-rocket --url=https://direct.url/to-config.zip`

# Interactively configure the installation parameters (if any)
# Nothing more, enjoy :)
```

Install only packs you trust, and use 0.6.6 or later: earlier versions could run code from a pack during installation. A pack that uses `extends` is rejected. Bundle it with `bundleConfigPack`, which merges the layers.

Extraction checks file destinations before writing and skips directory markers. Keep archive and generated file paths relative to the output directory. Parent segments, existing links and `.git` paths are rejected.

Text answers are inserted exactly as typed. Inside strings in `.json` and `.jsonc` files they are escaped to keep the file valid. An answer cannot form part of a parameter or placeholder name, such as `{{TEXT_{{LANG}}}}`.

Binary assets pass through without variable replacement. Use `config-rocket hash archive.zip` for a streaming SHA-256 digest. Hash failures return a nonzero exit status.

### For creators

* Start from a copy of [`config-packs-template`](https://github.com/NamesMT/config-packs-template), which is archived.
* Start shipping!

Bundling and local assembly load your own `rocket.config.ts`, which runs as code. Only point them at configs you trust. To assemble a downloaded pack yourself, pass the result of `parsePackedRocketConfig` as `rocketConfig`.

## Releasing

Maintainers can run [Release](https://github.com/NamesMT/config-rocket/actions/workflows/release.yml) on `main` with a higher version such as `1.2.3` or `1.2.3-rc.1`. Select **dry-run** to test the build, version bump and release notes without pushing or publishing.

Before the first live run, configure npm trusted publishing for this repository and `release.yml`. The workflow pushes the release commit and tag together, creates the GitHub release and publishes to npm. Prereleases use the `next` tag.

For an interrupted upload, check the exact version on npm and any pending approvals. Once you confirm publication failed, run **Release** on `main` with the existing version and **publish-only**. Combine it with **dry-run** to validate without uploading. Only the workflow and npm repository URL may differ from the tag.

## License

[![License][license-src]][license-href]

## Notes & References

### [Ecosystem Terms / Dictionary Explained](./TERMS_EXPLANATION.md)

### [cookiecutter](https://github.com/cookiecutter/cookiecutter)

This project is similar to `cookiecutter` (I didn't know of it's existence while creating `config-rocket`).

But I'm proud to say that in the current early stage, `config-rocket` can pretty much match the functionalities of `cookiecutter`, with some notes/feats:
  + Targets for broader adaptation and safety, no script execution from config packs during installation.
  + Provides development toolings and type-safety.
  + For serious creators / communities, it's more flexible and easier to create your own extends of `config-rocket` with more rules and features, you are in FULL POWER of using the inner toolings to control/build the FULL PROCESS: CLI invoke, fetching, unpack, assemble,...

<!-- Badges -->

[npm-version-src]: https://img.shields.io/npm/v/config-rocket?labelColor=18181B&color=F0DB4F
[npm-version-href]: https://npmjs.com/package/config-rocket
[npm-downloads-src]: https://img.shields.io/npm/dm/config-rocket?labelColor=18181B&color=F0DB4F
[npm-downloads-href]: https://npmjs.com/package/config-rocket
[codecov-src]: https://img.shields.io/codecov/c/gh/namesmt/config-rocket/main?labelColor=18181B&color=F0DB4F
[codecov-href]: https://codecov.io/gh/namesmt/config-rocket
[license-src]: https://img.shields.io/github/license/namesmt/config-rocket.svg?labelColor=18181B&color=F0DB4F
[license-href]: https://github.com/namesmt/config-rocket/blob/main/LICENSE
