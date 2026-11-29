import 'package:democracy/src/core/auth/address_controller.dart';
import 'package:democracy/src/core/auth/address_state.dart';
import 'package:democracy/src/core/home_widget/home_widget_bridge.dart';
import 'package:democracy/src/core/network/bff_config.dart';
import 'package:democracy/src/features/member/application/home_widget_sync.dart';
import 'package:democracy/src/features/member/application/member_providers.dart';
import 'package:democracy/src/features/member/data/fake_member_repository.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/fixture_bundle.dart';

class _Bridge implements HomeWidgetBridge {
  final calls = <String>[];
  String? districtId;
  BffConfig? endpoint;
  Map<String, Object?>? snapshot;

  @override
  Future<void> publish({
    required String districtId,
    BffConfig? endpoint,
    Map<String, Object?>? snapshot,
  }) async {
    calls.add('publish');
    this.districtId = districtId;
    this.endpoint = endpoint;
    this.snapshot = snapshot;
  }

  @override
  Future<void> clear() async => calls.add('clear');
}

ProviderContainer _container(
  _Bridge bridge, {
  DistrictRef? district,
  BffConfig? endpoint,
}) {
  final container = ProviderContainer(
    overrides: [
      districtProvider.overrideWithValue(district),
      homeWidgetBridgeProvider.overrideWithValue(bridge),
      homeWidgetEndpointProvider.overrideWithValue(endpoint),
      memberRepositoryProvider.overrideWithValue(
        FakeMemberRepository(loader: fixtureLoaderFromDisk()),
      ),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  const district = DistrictRef(
    id: 'fixture-seoul-mapo-b',
    displayName: '서울 마포구 을',
  );

  test('a district hands the widgets its id and the sample snapshot', () async {
    final bridge = _Bridge();
    await _container(
      bridge,
      district: district,
    ).read(homeWidgetSyncProvider.future);

    expect(bridge.calls, ['publish']);
    expect(bridge.districtId, 'fixture-seoul-mapo-b');
    // A fixture build has no BFF for the widgets to call.
    expect(bridge.endpoint, isNull);
    expect((bridge.snapshot!['member']! as Map)['name'], '가상 의원');
  });

  test('a live build lets the widgets call the BFF themselves', () async {
    final bridge = _Bridge();
    final endpoint = BffConfig(
      baseUrl: Uri.parse('https://ref.supabase.co/functions/v1/bff'),
      anonKey: 'anon',
    );
    await _container(
      bridge,
      district: district,
      endpoint: endpoint,
    ).read(homeWidgetSyncProvider.future);

    expect(bridge.endpoint, same(endpoint));
  });

  test('no district clears the widgets', () async {
    final bridge = _Bridge();
    await _container(bridge).read(homeWidgetSyncProvider.future);

    expect(bridge.calls, ['clear']);
  });
}
