package com.uokay.app

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.modules.core.DeviceEventManagerModule

class CallBackgroundAudioPackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == CallBackgroundAudioModule.NAME) CallBackgroundAudioModule(reactContext) else null

    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        mapOf(CallBackgroundAudioModule.NAME to ReactModuleInfo(
            CallBackgroundAudioModule.NAME, CallBackgroundAudioModule.NAME, false, false, false, false
        ))
    }
}

class CallBackgroundAudioModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    companion object { const val NAME = "UOkayCallBackgroundAudio" }
    private val handler = Handler(Looper.getMainLooper())
    private var pending: Promise? = null
    private var ownedSession: String? = null
    private var timeout: Runnable? = null

    override fun getName() = NAME

    private fun result(promise: Promise, ready: Boolean, reason: String? = null) {
        promise.resolve(Arguments.createMap().apply {
            putBoolean("ready", ready)
            if (reason != null) putString("reason", reason)
        })
    }

    private fun finish(ready: Boolean, reason: String?) {
        timeout?.let(handler::removeCallbacks)
        timeout = null
        pending?.let { result(it, ready, reason) }
        pending = null
        CallBackgroundAudioService.onStartResult = null
    }

    @ReactMethod
    fun start(callId: String, promise: Promise) = startSession(callId, false, promise)

    @ReactMethod
    fun startRoomListener(roomId: String, promise: Promise) = startSession("room:$roomId", true, promise)

    private fun startSession(sessionId: String, playbackOnly: Boolean, promise: Promise) = handler.post {
        if (sessionId.isBlank() || (playbackOnly && sessionId == "room:")) { result(promise, false, "invalid-audio-session"); return@post }
        val svc = CallBackgroundAudioService
        if (svc.activeSession == sessionId && ownedSession == sessionId) {
            result(promise, true)
            return@post
        }
        if (ownedSession != null || svc.desiredSession != null || svc.activeSession != null) {
            result(promise, false, "another-call-active"); return@post
        }
        if (context.lifecycleState != LifecycleState.RESUMED || context.currentActivity == null) {
            result(promise, false, "app-not-foreground"); return@post
        }
        if (!playbackOnly && context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            result(promise, false, "microphone-permission-required"); return@post
        }
        if (context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() != true) {
            result(promise, false, "notifications-disabled"); return@post
        }
        ownedSession = sessionId
        pending = promise
        svc.desiredSession = sessionId
        svc.desiredPlaybackOnly = playbackOnly
        svc.onStartResult = { id, ready, reason ->
            if (id == ownedSession) {
                finish(ready, reason)
                if (!ready) stopOwned(id)
            }
        }
        svc.onUnexpectedStop = { id, wasPlaybackOnly ->
            if (id == ownedSession) {
                ownedSession = null
                svc.onUnexpectedStop = null
                try {
                    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit(if (wasPlaybackOnly) "UOkayRoomBackgroundListenerStopped" else "UOkayCallBackgroundAudioStopped", if (wasPlaybackOnly) id.removePrefix("room:") else id)
                } catch (_: RuntimeException) {
                    // The React runtime may already have been destroyed.
                }
            }
        }
        timeout = Runnable {
            if (sessionId == ownedSession && pending != null) {
                finish(false, "foreground-service-timeout")
                stopOwned(sessionId)
            }
        }.also { handler.postDelayed(it, 4500L) }
        try {
            val intent = Intent(context, CallBackgroundAudioService::class.java)
                .putExtra(CallBackgroundAudioService.SESSION_ID, sessionId)
                .putExtra(CallBackgroundAudioService.PLAYBACK_ONLY, playbackOnly)
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
            else context.startService(intent)
        } catch (_: Exception) {
            finish(false, "foreground-service-unavailable")
            stopOwned(sessionId)
        }
    }.let { Unit }

    private fun stopOwned(sessionId: String) {
        if (ownedSession != sessionId) return
        ownedSession = null
        val svc = CallBackgroundAudioService
        if (svc.desiredSession == sessionId) svc.desiredSession = null
        if (svc.activeSession == sessionId) svc.activeSession = null
        svc.onUnexpectedStop = null
        finish(false, "call-stopped")
        context.stopService(Intent(context, CallBackgroundAudioService::class.java))
    }

    @ReactMethod
    fun stop(callId: String, promise: Promise) = handler.post {
        stopOwned(callId)
        promise.resolve(null)
    }.let { Unit }

    @ReactMethod
    fun stopRoomListener(roomId: String, promise: Promise) = handler.post {
        stopOwned("room:$roomId")
        promise.resolve(null)
    }.let { Unit }

    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    override fun invalidate() {
        handler.post { ownedSession?.let(::stopOwned) }
        super.invalidate()
    }
}
