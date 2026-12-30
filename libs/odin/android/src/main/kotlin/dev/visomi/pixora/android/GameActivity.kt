package dev.visomi.pixora.android

import android.annotation.SuppressLint
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import org.libsdl.app.SDLActivity

class GameActivity : SDLActivity() {
    private var systemBack: AutoCloseable? = null

    override fun getMainFunction(): String = "pixora_main"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !SDLActivity.mBrokenLibraries) {
            systemBack = SystemBack(this)
        }
    }

    override fun onDestroy() {
        systemBack?.close()
        super.onDestroy()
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
