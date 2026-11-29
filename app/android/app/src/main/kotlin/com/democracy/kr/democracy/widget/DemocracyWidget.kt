package com.democracy.kr.democracy.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

// The home-screen widget: the member's next meetings and their latest plenary
// vote. Records only, in words; a party is its name with its colour beside it,
// never the colour alone. No portrait. Material You colours from the wallpaper
// on Android 12+, through GlanceTheme.

class DemocracyWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = DemocracyWidget()
}

class DemocracyWidget : GlanceAppWidget() {
    companion object {
        private val SMALL = DpSize(110.dp, 110.dp)
        private val WIDE = DpSize(250.dp, 110.dp)
    }

    override val sizeMode = SizeMode.Responsive(setOf(SMALL, WIDE))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        // Fetched before composing: a Glance composition cannot wait on I/O.
        val snapshot = WidgetStore.load(context)
        val open = Intent(Intent.ACTION_VIEW, Uri.parse("democracy:///member"))
            .setPackage(context.packageName)
        provideContent {
            GlanceTheme {
                Box(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .background(GlanceTheme.colors.widgetBackground)
                        .cornerRadius(20.dp)
                        .padding(14.dp)
                        .clickable(actionStartActivity(open)),
                ) {
                    when {
                        snapshot == null -> Empty("앱에서 지역구를 정하면 우리 의원 일정이 보여요")
                        LocalSize.current.width >= WIDE.width -> Wide(snapshot)
                        else -> Small(snapshot)
                    }
                }
            }
        }
    }
}

@Composable
private fun muted(size: Int = 11, bold: Boolean = false) = TextStyle(
    color = GlanceTheme.colors.onSurfaceVariant,
    fontSize = size.sp,
    fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
)

@Composable
private fun ink(size: Int = 14, bold: Boolean = false) = TextStyle(
    color = GlanceTheme.colors.onSurface,
    fontSize = size.sp,
    fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
)

@Composable
private fun Empty(message: String) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Text("DEMOCRACY", style = muted(bold = true))
        Spacer(GlanceModifier.defaultWeight())
        Text(message, style = ink(13))
    }
}

/** The party as its name, with its sourced colour as a dot beside it. */
@Composable
private fun Party(snapshot: WidgetSnapshot) {
    val name = snapshot.partyName ?: return
    Row(verticalAlignment = Alignment.CenterVertically) {
        snapshot.partyColor?.let {
            Box(
                modifier = GlanceModifier.size(6.dp).cornerRadius(3.dp)
                    .background(ColorProvider(Color(it))),
            ) {}
            Spacer(GlanceModifier.width(4.dp))
        }
        Text(name, style = muted(), maxLines = 1)
    }
}

@Composable
private fun Small(snapshot: WidgetSnapshot) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Text("다음 일정", style = muted(bold = true))
        Spacer(GlanceModifier.height(6.dp))
        val m = snapshot.next.firstOrNull()
        if (m == null) {
            Text("앞으로 2주 동안 잡힌 일정 없음", style = ink(13))
        } else {
            Text("${WidgetSnapshot.day(m.date)} ${m.time ?: ""}", style = muted(), maxLines = 1)
            Text(m.label, style = ink(14, bold = true), maxLines = 2)
        }
        Spacer(GlanceModifier.defaultWeight())
        Text(snapshot.memberName, style = ink(12, bold = true), maxLines = 1)
        Party(snapshot)
    }
}

@Composable
private fun Wide(snapshot: WidgetSnapshot) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(snapshot.memberName, style = ink(15, bold = true), maxLines = 1)
            Spacer(GlanceModifier.width(6.dp))
            Party(snapshot)
            Spacer(GlanceModifier.defaultWeight())
            snapshot.asOf?.let { Text(it, style = muted(10)) }
        }
        Spacer(GlanceModifier.height(6.dp))
        if (snapshot.next.isEmpty()) {
            Text("앞으로 2주 동안 잡힌 일정 없음", style = muted(12))
        }
        for (m in snapshot.next.take(2)) {
            Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp)) {
                Text(
                    "${WidgetSnapshot.short(m.date)} ${m.time ?: ""}",
                    style = muted(12),
                    modifier = GlanceModifier.width(84.dp),
                    maxLines = 1,
                )
                Text(m.label, style = ink(13, bold = true), maxLines = 1)
            }
        }
        Spacer(GlanceModifier.defaultWeight())
        snapshot.lastVote?.let { v ->
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("최근 표결", style = muted(10, bold = true))
                Spacer(GlanceModifier.width(6.dp))
                Text(v.billName, style = muted(11), maxLines = 1, modifier = GlanceModifier.defaultWeight())
                Spacer(GlanceModifier.width(6.dp))
                Text(v.result, style = ink(12, bold = true))
            }
        }
    }
}
