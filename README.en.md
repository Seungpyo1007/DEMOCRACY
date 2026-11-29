<p align="center">
  <img src="docs/assets/logo.png" width="160" alt="DEMOCRACY app icon">
</p>

<h1 align="center">DEMOCRACY</h1>

<p align="center">
  <a href="https://github.com/Seungpyo1007/DEMOCRACY/actions/workflows/verify.yml?query=branch%3Adevelop"><img src="https://github.com/Seungpyo1007/DEMOCRACY/actions/workflows/verify.yml/badge.svg?branch=develop" alt="verify"></a>
  <a href="https://docs.flutter.dev/release/archive"><img src="https://img.shields.io/badge/Flutter-3.44.8-02569B?logo=flutter&logoColor=white" alt="Flutter 3.44.8"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Seungpyo1007/DEMOCRACY?color=blue" alt="license: AGPL-3.0"></a>
</p>

<p align="center"><a href="README.md">한국어</a> | English</p>

An app for seeing what your National Assembly member promised and what they did, by the record rather than by party colour. Enter one address and it finds your constituency (선거구), then puts pledges, bills, attendance, past elections and counts in one place. Every figure carries its original source, one tap away.

The app itself is in Korean and covers South Korean politics only. This page is a translation of the [Korean README](README.md), which is the one kept up to date first.

## Features

- **Find your constituency**: by road-name address or current location, across all 254 constituencies. The address is used for the lookup and not stored
- **Sitting member (현직 의원)**: attendance, bills they led (대표 발의), and how they voted
- **Pledge tracker (공약 트래커)**: every pledge of the 22nd Assembly's winners, from the National Election Commission's campaign booklets (선거공보), with its status. A pledge not judged yet is labelled as such
- **History (역사)**: results of the 20th–22nd general elections, how constituencies were merged and split, by-elections and vacancies
- **Count (개표)**: final results per constituency for the 22nd election. Follows the ban on publishing polls during the election period
- **AI match (AI 대조)**: compares your interests with the member's pledges and bills on the phone itself (Apple Foundation Models, Gemini Nano). Nothing is sent to a server
- **Community (커뮤니티)**: live chat and reviews per constituency. Anyone can read; writing needs a sign-in and residency check (주민 인증). Every post can be reported, and a resident's posts can be hidden

A party is always shown with its official colour (only when the colour has a source) and its name in text. Ruling and opposition parties are marked with the characters 「여」 and 「야」. Nothing is told apart by colour alone. Portraits are in greyscale, and statuses use an icon and a word next to any colour.

## Who it's for

- People who want to see at a glance who their local member is and what they do
- People who would rather judge by original records than by news at election time
- People who moved and no longer know which constituency they are in

## Download

The latest build is on the [releases page](https://github.com/Seungpyo1007/DEMOCRACY/releases/latest). Google Play and App Store releases are being prepared for review.

[Privacy policy](https://seungpyo1007.github.io/DEMOCRACY/privacy/) · [Terms of use](https://seungpyo1007.github.io/DEMOCRACY/terms/) · [Account deletion](https://seungpyo1007.github.io/DEMOCRACY/account-deletion/) (in Korean)

## Tech stack

| Part | What |
|---|---|
| App | Flutter 3.44.8 (pinned), Dart 3.12.2, Riverpod, go_router |
| iOS | iOS 26 Liquid Glass native tab bar, Apple Foundation Models |
| Android | Material 3 Expressive floating toolbar, Gemini Nano |
| Server | Supabase (Postgres, Edge Functions, pg_cron, Realtime), Deno 2.9 |
| Data | Open National Assembly Information (열린국회정보), National Election Commission (data.go.kr, campaign booklets), National Law Information Center, Ministry of the Interior and Safety administrative-dong codes, road-name addresses, VWorld |
| Sign-in | Apple, Google, Kakao, email code. No real-name or phone verification |

The app ID is `com.democracy.kr`. Android uses compileSdk 37 · targetSdk 36 · minSdk 24 (compileSdk 37 is needed by `flutter_secure_storage` 11).

## Getting started

This checks the toolchain and runs the basic checks in one go. It stops before touching any file if Flutter is not 3.44.8.

```bash
./tool/bootstrap.sh                                      # macOS · Linux
```

```powershell
.\tool\bootstrap.ps1 -Organization "com.democracy.kr"    # Windows
```

A plain `flutter run` starts with sample data. To connect to a real server:

```bash
cp app/dart_defines.example.json app/dart_defines.json   # fill in the URL and anon key. gitignored, never committed
cd app && flutter run --dart-define-from-file=dart_defines.json
```

The same goes for a release build on a phone: `flutter build ios --release --dart-define-from-file=dart_defines.json`. Without it the app starts with sample data.

Sign-in keys (Kakao, Google, Apple on Android) are set separately. A provider without a key shows no button, and only email sign-in works. See `app/ios/Flutter/Keys.xcconfig.example` and `server/README.md`.

Server tests: `cd server && deno task ci`.

## Layout

| Path | What |
|---|---|
| `app/` | The Flutter app. Each feature has `data / domain / application / presentation` |
| `app/assets/fixtures/` | Sample data. Also the reference for the shape of server responses |
| `server/` | Supabase migrations, Edge Functions (BFF, ingestion), constituency mapping tables |
| `design_handoff_democracy_app/` | The original product spec and HTML design reference |
| `docs/` | MVP plan, notes on the Public Official Election Act (공직선거법), operations plan, reply design |
| `HANDOFF.md` | Where things stand and what comes next |
| `CONTRIBUTING.md` | Branch rules and checks |

Most documents other than this page are in Korean.

## Roadmap

- **Live count**: only the 22nd election's final results for now. The NEC's live data will be added for the next election
- **Replies**: replies in chat and reviews (#54)
- **Operations**: rebuttal and correction paths, pledge status rulings, push notifications (#57–#59, `docs/OPS_ROADMAP.md`). Reporting, hiding and admin handling shipped in 0.2.2
- **Map**: a grey grid for now, as there is no Google Maps key. Count-share colouring and selection already work
- **Member portraits**: the photos are already copied. Once the National Assembly Secretariat confirms they may be used, they appear without an app update (#31)

## Contributing

Git Flow. The default branch is `develop`; `main` holds released code only. The build badge also tracks `develop`, so `main` being behind is expected. Details in [CONTRIBUTING.md](CONTRIBUTING.md) (Korean).

## License

[GNU AGPL-3.0](LICENSE). If you modify it and run it as a network service, you have to publish the source.
