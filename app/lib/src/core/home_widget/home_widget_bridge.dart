import 'dart:convert';

import 'package:democracy/src/core/network/bff_config.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The bridge to the home-screen widgets: `ios/DemocracyWidget` (WidgetKit)
/// and `android/.../widget` (Glance).
///
/// Methods on [channelName]:
/// - `publish` `{districtId, baseUrl?, anonKey?, snapshot?}` → null. The
///   widgets fetch `GET /districts/{districtId}/widget` themselves when given
///   a BFF, and show `snapshot` (the last response, as JSON text) until then
///   or when the fetch fails.
/// - `clear` → null. The widgets go back to asking the reader to open the app.
///
/// Only the district id crosses over, never the address: the address is used
/// to find the district and is not kept (README).
abstract interface class HomeWidgetBridge {
  Future<void> publish({
    required String districtId,
    BffConfig? endpoint,
    Map<String, Object?>? snapshot,
  });

  Future<void> clear();
}

class PlatformHomeWidgetBridge implements HomeWidgetBridge {
  const PlatformHomeWidgetBridge({
    this.channel = const MethodChannel(channelName),
  });

  static const channelName = 'democracy/home_widget';

  final MethodChannel channel;

  @override
  Future<void> publish({
    required String districtId,
    BffConfig? endpoint,
    Map<String, Object?>? snapshot,
  }) => _call('publish', {
    'districtId': districtId,
    'baseUrl': endpoint?.baseUrl.toString(),
    'anonKey': endpoint?.anonKey,
    'snapshot': snapshot == null ? null : jsonEncode(snapshot),
  });

  @override
  Future<void> clear() => _call('clear', null);

  Future<void> _call(String method, Object? args) async {
    try {
      await channel.invokeMethod<void>(method, args);
    } on MissingPluginException {
      // A platform with no widgets (tests, desktop).
    } on PlatformException {
      // A widget that cannot be updated is not worth failing the app over.
    }
  }
}

final homeWidgetBridgeProvider = Provider<HomeWidgetBridge>(
  (ref) => const PlatformHomeWidgetBridge(),
);

/// The BFF the widgets may call themselves. Null in a fixture build, where
/// they show the bundled sample the app hands them.
final homeWidgetEndpointProvider = Provider<BffConfig?>((ref) => null);
