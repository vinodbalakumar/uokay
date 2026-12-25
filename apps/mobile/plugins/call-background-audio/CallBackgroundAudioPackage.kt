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
    private var ownedCall: String? = null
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
    fun start(callId: String, promise: Promise) = handler.post {
        if (callId.isBlank()) { result(promise, false, "invalid-call"); return@post }
        val svc = CallBackgroundAudioService
        if (svc.activeCall == callId && ownedCall == callId) {
            result(promise, true)
            return@post
        }
        if (ownedCall != null || svc.desiredCall != null || svc.activeCall != null) {
            result(promise, false, "another-call-active"); return@post
        }
        if (context.lifecycleState != LifecycleState.RESUMED || context.currentActivity == null) {
            result(promise, false, "app-not-foreground"); return@post
        }
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            result(promise, false, "microphone-permission-required"); return@post
        }
        if (context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() != true) {
            result(promise, false, "notifications-disabled"); return@post
        }
        ownedCall = callId
        pending = promise
        svc.desiredCall = callId
        svc.onStartResult = { id, ready, reason ->
            if (id == ownedCall) {
                finish(ready, reason)
                if (!ready) stopOwned(id)
            }
        }
        svc.onUnexpectedStop = { id ->
            if (id == ownedCall) {
                ownedCall = null
                svc.onUnexpectedStop = null
                try {
                    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit("UOkayCallBackgroundAudioStopped", id)
                } catch (_: RuntimeException) {
                    // The React runtime may already have been destroyed.
                }
            }
        }
        timeout = Runnable {
            if (callId == ownedCall && pending != null) {
                finish(false, "foreground-service-timeout")
                stopOwned(callId)
            }
        }.also { handler.postDelayed(it, 4500L) }
        try {
            val intent = Intent(context, CallBackgroundAudioService::class.java)
                .putExtra(CallBackgroundAudioService.CALL_ID, callId)
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent)
            else context.startService(intent)
        } catch (_: Exception) {
            finish(false, "foreground-service-unavailable")
            stopOwned(callId)
        }
    }.let { Unit }

    private fun stopOwned(callId: String) {
        if (ownedCall != callId) return
        ownedCall = null
        val svc = CallBackgroundAudioService
        if (svc.desiredCall == callId) svc.desiredCall = null
        if (svc.activeCall == callId) svc.activeCall = null
        svc.onUnexpectedStop = null
        finish(false, "call-stopped")
        context.stopService(Intent(context, CallBackgroundAudioService::class.java))
    }

    @ReactMethod
    fun stop(callId: String, promise: Promise) = handler.post {
        stopOwned(callId)
        promise.resolve(null)
    }.let { Unit }

    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    override fun invalidate() {
        handler.post { ownedCall?.let(::stopOwned) }
        super.invalidate()
    }
}
