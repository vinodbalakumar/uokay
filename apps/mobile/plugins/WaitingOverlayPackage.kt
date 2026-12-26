package com.uokay.app

import android.animation.ValueAnimator
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.common.LifecycleState
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.modules.core.DeviceEventManagerModule

class WaitingOverlayPackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == WaitingOverlayModule.NAME) WaitingOverlayModule(reactContext) else null
    override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
        mapOf(WaitingOverlayModule.NAME to ReactModuleInfo(
            WaitingOverlayModule.NAME, WaitingOverlayModule.NAME, false, false, false, false
        ))
    }
}

/** A bounded, opt-in display surface; it does not acquire presence, run a
 * foreground service, register a camera/mic or inspect other apps. */
class WaitingOverlayModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    companion object {
        const val NAME = "UOkayWaitingOverlay"
        // No background lease API exists yet. Do not remove until authenticated
        // lease acquisition, expiry/revocation and account transitions are wired.
        private const val BACKGROUND_LEASE_INTEGRATED = false
        private const val ACTIVE_CALL_CONTROLLER_INTEGRATED = false
        private const val MAX_LEASE_MS = 15_000L
    }
    private val main = Handler(Looper.getMainLooper())
    private val windowManager get() = context.getSystemService(WindowManager::class.java)
    private var activeLease: String? = null
    private var activeMode: String? = null
    private var activeKind: String? = null
    private var callDurationAtArm = 0L
    private var armedAt = 0L
    private var callMuted = false
    private var statusText: TextView? = null
    private var pulse: ValueAnimator? = null
    private var deadline = 0L
    private var bubble: View? = null
    private var foreground = context.lifecycleState == LifecycleState.RESUMED

    init { context.addLifecycleEventListener(this) }
    override fun getName() = NAME
    private fun dp(value: Int) = (value * context.resources.displayMetrics.density + 0.5f).toInt()

    @ReactMethod
    fun permissionStatus(result: Promise) { result.resolve(Settings.canDrawOverlays(context)) }

    // Future settings action must be explicit and foreground. Never prompt on app launch.
    @ReactMethod
    fun requestPermission(userOptedIn: Boolean, result: Promise) {
        main.post {
            if ((!BACKGROUND_LEASE_INTEGRATED && !ACTIVE_CALL_CONTROLLER_INTEGRATED) || !userOptedIn || !foreground || context.currentActivity == null) {
                result.resolve(false); return@post
            }
            try {
                if (!Settings.canDrawOverlays(context)) context.currentActivity?.startActivity(
                    Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.packageName))
                )
                result.resolve(Settings.canDrawOverlays(context))
            } catch (_: Exception) { result.resolve(false) }
        }
    }

    // Only a future authentic server response may supply this short-lived TTL.
    // Arm while foreground, before leaving the app; never start services in background.
    @ReactMethod
    fun armVerifiedLease(leaseId: String, mode: String, ttlMs: Double, optedIn: Boolean, result: Promise) {
        main.post {
            clear()
            if (!BACKGROUND_LEASE_INTEGRATED || !optedIn || !foreground || !Settings.canDrawOverlays(context) ||
                leaseId.isBlank() || (mode != "AUDIO" && mode != "VIDEO") || !ttlMs.isFinite() || ttlMs <= 0 || ttlMs > MAX_LEASE_MS) {
                result.resolve(false); return@post
            }
            activeLease = leaseId
            activeMode = mode
            activeKind = "WAITING"
            deadline = SystemClock.elapsedRealtime() + ttlMs.toLong()
            result.resolve(true)
        }
    }
    // Future active controller handoff only: no audio operation, implicit hangup,
    // camera operation, or service start is performed by this display module.
    @ReactMethod
    fun armConfirmedActiveCall(callId: String, mode: String, connected: Boolean, muted: Boolean,
                               elapsedMs: Double, ttlMs: Double, optedIn: Boolean, result: Promise) {
        main.post {
            clear()
            if (!ACTIVE_CALL_CONTROLLER_INTEGRATED || !connected || !optedIn || !foreground ||
                !Settings.canDrawOverlays(context) || callId.isBlank() || (mode != "AUDIO" && mode != "VIDEO") ||
                !elapsedMs.isFinite() || elapsedMs < 0 || !ttlMs.isFinite() || ttlMs <= 0 || ttlMs > MAX_LEASE_MS) {
                result.resolve(false); return@post
            }
            activeLease = callId
            activeMode = mode
            activeKind = "ACTIVE"
            callDurationAtArm = elapsedMs.toLong()
            armedAt = SystemClock.elapsedRealtime()
            callMuted = muted
            deadline = armedAt + ttlMs.toLong()
            result.resolve(true)
        }
    }
    @ReactMethod
    fun revokeLease(leaseId: String, result: Promise) {
        main.post { if (leaseId == activeLease) clear(); result.resolve(null) }
    }
    @ReactMethod
    fun stop(result: Promise) { main.post { clear(); result.resolve(null) } }
    @ReactMethod fun addListener(eventName: String) {}
    @ReactMethod fun removeListeners(count: Int) {}

    private fun eligible() = ((activeKind == "WAITING" && BACKGROUND_LEASE_INTEGRATED) ||
        (activeKind == "ACTIVE" && ACTIVE_CALL_CONTROLLER_INTEGRATED)) && !foreground && activeLease != null &&
        SystemClock.elapsedRealtime() < deadline && Settings.canDrawOverlays(context) &&
        context.getSystemService(PowerManager::class.java)?.isInteractive == true &&
        context.getSystemService(KeyguardManager::class.java)?.isKeyguardLocked == false

    private val expiryTick = object : Runnable {
        override fun run() {
            if (!eligible()) clear()
            else { statusText?.text = label(); main.postDelayed(this, 250) }
        }
    }

    private fun clear() {
        activeLease = null
        activeMode = null
        activeKind = null; statusText = null; callDurationAtArm = 0; armedAt = 0; callMuted = false
        pulse?.cancel(); pulse = null
        deadline = 0
        main.removeCallbacks(expiryTick)
        val old = bubble
        bubble = null
        if (old != null) try { windowManager?.removeViewImmediate(old) } catch (_: Exception) {}
    }

    private fun label(): String {
        if (activeKind != "ACTIVE") return "Waiting"
        val seconds = (callDurationAtArm + (SystemClock.elapsedRealtime() - armedAt).coerceAtLeast(0L)) / 1000
        val duration = String.format(java.util.Locale.US, "%02d:%02d", seconds / 60, seconds % 60)
        return if (callMuted) "Muted $duration" else "Call $duration"
    }
    private fun dismiss(returnToApp: Boolean) {
        val id = activeLease
        val kind = activeKind
        clear()
        try {
            context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("UOkayFloatingIndicatorAction", Arguments.createMap().apply {
                    putString("id", id); putString("kind", kind)
                    putString("action", if (returnToApp) "OPEN" else "DISMISS")
                })
        } catch (_: RuntimeException) {}
        if (returnToApp) try {
            context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { intent ->
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                context.startActivity(intent)
            }
        } catch (_: Exception) {}
    }

    private fun display() {
        if (!eligible() || bubble != null) return
        val manager = windowManager ?: return
        val width = dp(142)
        val height = dp(56)
        val layout = WindowManager.LayoutParams(width, height, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT).apply { gravity = Gravity.TOP or Gravity.LEFT; x = dp(12); y = dp(120) }
        val row = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            background = GradientDrawable().apply { setColor(Color.rgb(16, 24, 40)); cornerRadius = dp(28).toFloat() }
        }
        val body = TextView(context).apply {
            text = label()
            setTextColor(Color.WHITE)
            textSize = 13f
            val icon = context.getDrawable(if (activeMode == "VIDEO") android.R.drawable.presence_video_online else android.R.drawable.sym_action_call)?.mutate()
            icon?.setTint(Color.WHITE)
            icon?.setBounds(0, 0, dp(18), dp(18))
            setCompoundDrawables(icon, null, null, null)
            compoundDrawablePadding = dp(3)
            setPadding(dp(9), 0, 0, 0)
            gravity = Gravity.CENTER
            contentDescription = if (activeKind == "ACTIVE") "Open UOkay active call; drag to move" else "Open UOkay waiting room; drag to move"
            isClickable = true
            setOnClickListener { if (eligible()) dismiss(true) else clear() }
        }
        val close = TextView(context).apply {
            text = "×"; textSize = 24f; setTextColor(Color.WHITE); gravity = Gravity.CENTER
            contentDescription = if (activeKind == "ACTIVE") "Dismiss active call bubble without ending call" else "Dismiss waiting bubble"
            setOnClickListener { dismiss(false) }
        }
        row.addView(body, LinearLayout.LayoutParams(0, height, 1f))
        row.addView(close, LinearLayout.LayoutParams(dp(48), height))
        var startX = 0f; var startY = 0f; var originX = 0; var originY = 0; var moved = false
        body.setOnTouchListener { view, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = event.rawX; startY = event.rawY; originX = layout.x; originY = layout.y; moved = false; true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (!eligible()) { clear(); return@setOnTouchListener true }
                    val dx = (event.rawX - startX).toInt(); val dy = (event.rawY - startY).toInt()
                    if (kotlin.math.abs(dx) > dp(8) || kotlin.math.abs(dy) > dp(8)) moved = true
                    if (moved) {
                        val bounds = Rect()
                        row.getWindowVisibleDisplayFrame(bounds)
                        val metrics = context.resources.displayMetrics
                        val safeWidth = if (bounds.width() > 0) bounds.width() else metrics.widthPixels
                        val safeHeight = if (bounds.height() > 0) bounds.height() else metrics.heightPixels
                        layout.x = (originX + dx).coerceIn(0, (safeWidth - width).coerceAtLeast(0))
                        layout.y = (originY + dy).coerceIn(0, (safeHeight - height).coerceAtLeast(0))
                        try { manager.updateViewLayout(row, layout) } catch (_: Exception) { clear() }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> { if (!moved) view.performClick(); true }
                MotionEvent.ACTION_CANCEL -> true
                else -> false
            }
        }
        try {
            manager.addView(row, layout)
            bubble = row
            statusText = body
            if (activeKind == "WAITING" && eligible() && ValueAnimator.areAnimatorsEnabled()) {
                pulse = ValueAnimator.ofFloat(0.92f, 1f).apply {
                    duration = 1_250L; repeatCount = ValueAnimator.INFINITE; repeatMode = ValueAnimator.REVERSE
                    addUpdateListener { value -> if (eligible()) body.alpha = value.animatedValue as Float else clear() }
                    start()
                }
            }
            main.post(expiryTick)
        } catch (_: Exception) { clear() }
    }
    override fun onHostResume() { main.post { foreground = true; clear() } }
    override fun onHostPause() { main.post { foreground = false; display() } }
    override fun onHostDestroy() { main.post { foreground = false; clear() } }
    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        main.post { foreground = false; clear() }
        super.invalidate()
    }
}
