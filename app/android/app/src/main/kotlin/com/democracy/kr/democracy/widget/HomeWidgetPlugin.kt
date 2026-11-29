package com.democracy.kr.democracy.widget

import android.content.Context
import androidx.glance.appwidget.updateAll
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * The app's side of the home-screen widget ([DemocracyWidget]).
 *
 * Channel `democracy/home_widget`:
 * - `publish` `{districtId, baseUrl?, anonKey?, snapshot?}` → null. Stored for
 *   the widget, then every placed widget is redrawn.
 * - `clear` → null. The widget goes back to asking for a district.
 *
 * Only the district id crosses over, never the address.
 */
class HomeWidgetPlugin : FlutterPlugin, MethodChannel.MethodCallHandler {
    private lateinit var channel: MethodChannel
    private lateinit var context: Context
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        channel = MethodChannel(binding.binaryMessenger, "democracy/home_widget")
        channel.setMethodCallHandler(this)
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        channel.setMethodCallHandler(null)
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val editor = WidgetStore.prefs(context).edit()
        when (call.method) {
            "publish" -> {
                for (key in listOf(
                    WidgetStore.DISTRICT_ID,
                    WidgetStore.BASE_URL,
                    WidgetStore.ANON_KEY,
                    WidgetStore.SNAPSHOT,
                )) {
                    val value = call.argument<String>(key)
                    if (value != null) editor.putString(key, value) else editor.remove(key)
                }
            }
            "clear" -> editor.clear()
            else -> return result.notImplemented()
        }
        editor.apply()
        scope.launch { runCatching { DemocracyWidget().updateAll(context) } }
        result.success(null)
    }
}
