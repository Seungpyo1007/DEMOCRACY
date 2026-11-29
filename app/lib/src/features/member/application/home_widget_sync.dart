import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/core/home_widget/home_widget_bridge.dart';
import 'package:democracy/src/features/member/application/member_providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Keeps the home-screen widgets on the saved district.
///
/// Runs whenever the district changes: a new district hands the widgets its
/// id and a fresh snapshot, and no district clears them. A snapshot that
/// fails to load is left out; the widgets fetch their own when they can.
final homeWidgetSyncProvider = FutureProvider<void>((ref) async {
  final district = ref.watch(districtProvider);
  final bridge = ref.watch(homeWidgetBridgeProvider);
  if (district == null) {
    await bridge.clear();
    return;
  }
  Map<String, Object?>? snapshot;
  try {
    snapshot = await ref
        .watch(memberRepositoryProvider)
        .loadWidget(district.id);
  } on Object {
    snapshot = null;
  }
  await bridge.publish(
    districtId: district.id,
    endpoint: ref.watch(homeWidgetEndpointProvider),
    snapshot: snapshot,
  );
});
