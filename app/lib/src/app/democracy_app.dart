import 'package:democracy/src/app/app_router.dart';
import 'package:democracy/src/core/account/auth_controller.dart';
import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/design/app_page_background.dart';
import 'package:democracy/src/design/app_theme.dart';
import 'package:democracy/src/features/account/presentation/account_screens.dart';
import 'package:democracy/src/features/member/application/home_widget_sync.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

class DemocracyApp extends ConsumerWidget {
  const DemocracyApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // The stored session has to be in the controller before the router parses
    // its first route, or a returning resident is redirected to onboarding and
    // only then restored -- landing them one screen behind where they left off.
    // A read from the Keychain is a frame or two, so the wait is a background,
    // not a spinner; a spinner here would flash on every launch.
    // The account is restored alongside, so a signed-in resident's write
    // buttons are right on the first frame rather than flipping a moment in.
    final restored = ref.watch(addressRestoreProvider);
    final signedIn = ref.watch(authRestoreProvider);
    if (restored.isLoading || signedIn.isLoading) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(defaultTargetPlatform),
        builder: AppPageBackground.builder,
        home: const SizedBox.shrink(),
      );
    }

    final router = ref.watch(appRouterProvider);
    // Listened to, not watched: the widgets follow the district without the
    // app rebuilding when they have been told.
    ref.listen(homeWidgetSyncProvider, (_, _) {});

    return MaterialApp.router(
      title: 'DEMOCRACY',
      debugShowCheckedModeBanner: false,
      // The one place native controls are switched on: a real iOS process,
      // where a platform view has something to embed.
      theme: AppTheme.light(
        defaultTargetPlatform,
        nativeControls: defaultTargetPlatform == TargetPlatform.iOS,
      ),
      builder: (context, child) => SessionExpiryListener(
        navigatorKey: router.routerDelegate.navigatorKey,
        currentLocation: () =>
            router.routerDelegate.currentConfiguration.uri.toString(),
        child: AppPageBackground.builder(context, child),
      ),
      routerConfig: router,
    );
  }
}
