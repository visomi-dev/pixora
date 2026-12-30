package dev.visomi.pixora.android

import android.app.Activity
import android.opengl.GLES30
import android.opengl.GLSurfaceView
import android.os.Build
import android.os.Bundle
import android.util.Log
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

// Debug-only CI control using Android's own EGL and drawing loop.
class GlSurfaceControlActivity : Activity() {
    private lateinit var surface: GLSurfaceView
    private var diagnostics: AndroidDiagnostics? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        surface = GLSurfaceView(this)
        surface.setEGLContextClientVersion(3)
        surface.setEGLConfigChooser(8, 8, 8, 8, 0, 8)
        surface.setRenderer(SolidRenderer())
        surface.renderMode = GLSurfaceView.RENDERMODE_WHEN_DIRTY
        setContentView(surface)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            diagnostics = AndroidDiagnostics(this, surface).also { it.register() }
        }
    }

    override fun onResume() {
        super.onResume()
        surface.onResume()
        Log.i("PixoraDiagnostics", "Pixora GLSurfaceView resumed")
    }

    override fun onPause() {
        surface.onPause()
        Log.i("PixoraDiagnostics", "Pixora GLSurfaceView paused")
        super.onPause()
    }

    override fun onDestroy() {
        diagnostics?.close()
        super.onDestroy()
    }

    private class SolidRenderer : GLSurfaceView.Renderer {
        override fun onSurfaceCreated(
            gl: GL10?,
            config: EGLConfig?,
        ) {
            GLES30.glClearColor(0.15f, 0.65f, 0.81f, 1f)
        }

        override fun onSurfaceChanged(
            gl: GL10?,
            width: Int,
            height: Int,
        ) {
            GLES30.glViewport(0, 0, width, height)
            Log.i("PixoraDiagnostics", "Pixora GLSurfaceView surface changed ${width}x$height")
        }

        override fun onDrawFrame(gl: GL10?) {
            GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
            Log.i("PixoraDiagnostics", "Pixora GLSurfaceView drew color")
        }
    }
}
