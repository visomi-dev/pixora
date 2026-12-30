package dev.visomi.pixora.android

import android.annotation.SuppressLint
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi
import org.libsdl.app.SDLActivity

class GameActivity : SDLActivity() {
    private var systemBack: AutoCloseable? = null
    private var diagnostics: AndroidDiagnostics? = null

    override fun getMainFunction(): String = "pixora_main"

    // Temporary CI control. Only a debuggable, explicitly opted-in launch can pass this native argument.
    override fun getArguments(): Array<String> =
        if (diagnosticsEnabled() && intent.getBooleanExtra("pixora_recreate_context", false)) {
            arrayOf("--pixora-recreate-context")
        } else {
            super.getArguments()
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !SDLActivity.mBrokenLibraries) {
            systemBack = SystemBack(this)
            if (diagnosticsEnabled()) {
                diagnostics = AndroidDiagnostics(this, mSurface).also { it.register() }
                AndroidDiagnostics.recordConfiguration(resources.configuration, "create")
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (diagnostics != null) {
            AndroidDiagnostics.recordConfiguration(newConfig, "changed")
        }
    }

    override fun onDestroy() {
        diagnostics?.close()
        systemBack?.close()
        super.onDestroy()
    }

    private fun diagnosticsEnabled(): Boolean =
        (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0 &&
            intent.getBooleanExtra("pixora_diagnostics", false)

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
