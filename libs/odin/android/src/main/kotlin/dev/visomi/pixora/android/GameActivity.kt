package dev.visomi.pixora.android

import android.annotation.SuppressLint
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.KeyEvent
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import org.libsdl.app.SDLActivity

private const val SDL_SHUTDOWN_TIMEOUT_MS = 4_000L

class GameActivity : SDLActivity() {
    private var systemBack: AutoCloseable? = null

    @Volatile
    private var destroying = false

    override fun getMainFunction(): String = "pixora_main"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !SDLActivity.mBrokenLibraries) {
            systemBack = SystemBack(this)
        }
    }

    override fun main() {
        if (!destroying) {
            super.main()
        }
    }

    override fun finish() {
        if (!destroying && !isChangingConfigurations) {
            super.finish()
        }
    }

    override fun onDestroy() {
        destroying = true
        systemBack?.close()
        if (!SDLActivity.mBrokenLibraries) {
            stopNativeThread()
        }
        super.onDestroy()
        Log.i("PixoraActivity", "Pixora activity destroyed")
    }

    private fun stopNativeThread() {
        val thread = mSDLThread ?: return

        // SDL queues this outside the regular event loop, including during native startup.
        SDLActivity.nativeSendQuit()
        try {
            thread.join(SDL_SHUTDOWN_TIMEOUT_MS)
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        }
        // SDL can safely release shared JNI state only after the thread exits.
        check(!thread.isAlive) { "Pixora SDL thread did not stop before activity destruction" }
        mSDLThread = null
    }

    // Android 10 through 12 use this callback. Android 13 and later use SystemBack.
    @SuppressLint("GestureBackNavigation")
    @Suppress("OVERRIDE_DEPRECATION")
    override fun onBackPressed() {
        sendBack()
    }

    private fun sendBack() {
        if (!SDLActivity.mBrokenLibraries && !isFinishing) {
            SDLActivity.onNativeKeyDown(KeyEvent.KEYCODE_BACK)
            SDLActivity.onNativeKeyUp(KeyEvent.KEYCODE_BACK)
        }
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private class SystemBack(
        activity: GameActivity,
    ) : AutoCloseable {
        private val dispatcher = activity.onBackInvokedDispatcher
        private val callback = OnBackInvokedCallback { activity.sendBack() }

        init {
            dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
        }

        override fun close() {
            dispatcher.unregisterOnBackInvokedCallback(callback)
        }
    }
}
