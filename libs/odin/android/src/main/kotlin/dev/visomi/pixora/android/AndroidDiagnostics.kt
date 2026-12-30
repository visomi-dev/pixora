package dev.visomi.pixora.android

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.PixelCopy
import android.view.SurfaceView
import androidx.annotation.RequiresApi
import java.io.File
import java.io.IOException

// Temporary CI evidence. Only the shell (DUMP permission) can request a copy of this app's own surface.
internal class AndroidDiagnostics(
    private val context: Context,
    private val view: SurfaceView,
) : AutoCloseable {
    private val receiver =
        object : BroadcastReceiver() {
            override fun onReceive(
                context: Context,
                intent: Intent,
            ) {
                capture(goAsync())
            }
        }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    fun register() {
        context.registerReceiver(
            receiver,
            IntentFilter("dev.visomi.pixora.CAPTURE_SURFACE"),
            "android.permission.DUMP",
            null,
            Context.RECEIVER_EXPORTED,
        )
    }

    override fun close() {
        context.unregisterReceiver(receiver)
    }

    private fun capture(result: BroadcastReceiver.PendingResult) {
        val bounds = view.holder.surfaceFrame
        val scale = maxOf(bounds.width(), bounds.height(), 1) / 512.0
        val bitmap =
            Bitmap.createBitmap(
                (bounds.width() / scale).toInt().coerceAtLeast(1),
                (bounds.height() / scale).toInt().coerceAtLeast(1),
                Bitmap.Config.ARGB_8888,
            )
        try {
            PixelCopy.request(
                view,
                bitmap,
                { status -> finishCapture(result, bitmap, status) },
                Handler(Looper.getMainLooper()),
            )
        } catch (_: IllegalArgumentException) {
            finishCapture(result, bitmap, PixelCopy.ERROR_SOURCE_INVALID)
        }
    }

    private fun finishCapture(
        result: BroadcastReceiver.PendingResult,
        bitmap: Bitmap,
        status: Int,
    ) {
        try {
            result.resultCode = 100 + status
            if (status == PixelCopy.SUCCESS) {
                result.resultCode = 110
                val written =
                    File(context.cacheDir, "pixora-surface.png").outputStream().use {
                        bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
                    }
                if (written) {
                    result.resultCode = 100
                }
            }
            Log.i("PixoraDiagnostics", "Pixora surface copy status=$status")
        } catch (_: IOException) {
            Log.i("PixoraDiagnostics", "Pixora surface copy write failed")
        } finally {
            bitmap.recycle()
            result.finish()
        }
    }

    companion object {
        private var lastInstance = 0
        private var lastConfiguration: Configuration? = null

        fun recordCreate(activity: Activity): Int {
            val instance = ++lastInstance
            recordLifecycle(activity, "create", instance)
            recordConfiguration(activity.resources.configuration, "create", instance)
            return instance
        }

        fun recordLifecycle(
            activity: Activity,
            phase: String,
            instance: Int,
        ) {
            Log.i(
                "PixoraDiagnostics",
                "Pixora activity $phase instance=$instance isFinishing=${activity.isFinishing} " +
                    "isChangingConfigurations=${activity.isChangingConfigurations}",
            )
        }

        fun recordConfiguration(
            configuration: Configuration,
            phase: String,
            instance: Int,
        ) {
            val mask = (lastConfiguration?.diff(configuration) ?: 0).toUInt().toString(16)
            lastConfiguration = Configuration(configuration)
            Log.i("PixoraDiagnostics", "Pixora configuration $phase instance=$instance mask=0x$mask")
        }
    }
}
