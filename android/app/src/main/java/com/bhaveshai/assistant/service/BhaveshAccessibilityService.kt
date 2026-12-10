package com.bhaveshai.assistant.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

class BhaveshAccessibilityService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Active inspection is triggered on demand by BhaveshPhoneBridge
    }

    override fun onInterrupt() {
        // No persistent state to tear down
    }

    override fun onDestroy() {
        if (instance === this) {
            instance = null
        }
        super.onDestroy()
    }

    fun readVisibleScreenText(): String {
        val root = rootInActiveWindow ?: return ""
        val lines = mutableListOf<String>()
        collectTextNodes(root, lines, 0)
        return lines.distinct().take(120).joinToString("\n")
    }

    fun inspectVisibleElementsJson(): String {
        val root = rootInActiveWindow ?: return "[]"
        val result = JSONArray()
        collectInteractiveNodes(root, result, 0)
        return result.toString()
    }

    fun clickByLabel(targetLabel: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val needle = targetLabel.trim().lowercase()
        if (needle.isEmpty()) return false
        val match = findNodeByLabel(root, needle, requireClickable = true, 0)
            ?: findNodeByLabel(root, needle, requireClickable = false, 0)
            ?: return false

        var current: AccessibilityNodeInfo? = match
        while (current != null) {
            if (current.isClickable) {
                return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            current = current.parent
        }
        return false
    }

    fun inputTextByLabel(text: String, targetLabel: String?): Boolean {
        val root = rootInActiveWindow ?: return false
        val targetNode = if (!targetLabel.isNullOrBlank()) {
            findEditableNode(root, targetLabel.trim().lowercase(), 0)
        } else {
            root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                ?: findEditableNode(root, null, 0)
        } ?: return false

        if (targetNode.isPassword) {
            return false
        }

        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return targetNode.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }

    fun scrollScreen(direction: String): Boolean {
        val root = rootInActiveWindow
        if (root != null) {
            val action = when (direction.lowercase()) {
                "up", "left" -> AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
                else -> AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
            }
            if (performScrollableAction(root, action, 0)) {
                return true
            }
        }

        val metrics = resources.displayMetrics
        val cx = metrics.widthPixels / 2f
        val cy = metrics.heightPixels / 2f
        val path = Path()
        when (direction.lowercase()) {
            "up" -> {
                path.moveTo(cx, cy * 0.6f)
                path.lineTo(cx, cy * 1.4f)
            }
            "left" -> {
                path.moveTo(cx * 0.4f, cy)
                path.lineTo(cx * 1.6f, cy)
            }
            "right" -> {
                path.moveTo(cx * 1.6f, cy)
                path.lineTo(cx * 0.4f, cy)
            }
            else -> {
                path.moveTo(cx, cy * 1.4f)
                path.lineTo(cx, cy * 0.6f)
            }
        }
        val gesture = GestureDescription.Builder()
            .addStroke(GestureDescription.StrokeDescription(path, 0L, 280L))
            .build()
        return dispatchGesture(gesture, null, null)
    }

    fun triggerGlobalAction(actionName: String): Boolean {
        val code = when (actionName.trim().lowercase()) {
            "back" -> GLOBAL_ACTION_BACK
            "home" -> GLOBAL_ACTION_HOME
            "recents" -> GLOBAL_ACTION_RECENTS
            "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
            else -> return false
        }
        return performGlobalAction(code)
    }

    private fun collectTextNodes(node: AccessibilityNodeInfo, out: MutableList<String>, depth: Int) {
        if (depth > 24 || out.size >= 160) return
        if (node.isPassword) {
            out.add("[PROTECTED PASSWORD FIELD]")
        } else {
            val label = sequenceOf(node.text, node.contentDescription, node.hintText)
                .mapNotNull { it?.toString()?.trim() }
                .firstOrNull { it.isNotEmpty() }
            if (!label.isNullOrEmpty()) {
                out.add(label)
            }
        }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { collectTextNodes(it, out, depth + 1) }
        }
    }

    private fun collectInteractiveNodes(node: AccessibilityNodeInfo, out: JSONArray, depth: Int) {
        if (depth > 24 || out.length() >= 80) return
        val sensitive = node.isPassword
        val rawLabel = if (sensitive) {
            "Protected Password Field"
        } else {
            sequenceOf(node.text, node.contentDescription, node.hintText)
                .mapNotNull { it?.toString()?.trim() }
                .firstOrNull { it.isNotEmpty() }
        }

        if (!rawLabel.isNullOrEmpty() && (node.isClickable || node.isEditable || node.isCheckable)) {
            val role = when {
                node.isEditable -> "input"
                node.isCheckable -> "toggle"
                node.isClickable -> "button"
                else -> "text"
            }
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            val obj = JSONObject().apply {
                put("id", node.viewIdResourceName ?: "node_${out.length()}")
                put("label", rawLabel.take(120))
                put("role", role)
                put("clickable", node.isClickable)
                put("editable", node.isEditable)
                put("sensitive", sensitive)
                put("bounds", "${bounds.left},${bounds.top},${bounds.right},${bounds.bottom}")
            }
            out.put(obj)
        }

        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { collectInteractiveNodes(it, out, depth + 1) }
        }
    }

    private fun findNodeByLabel(
        node: AccessibilityNodeInfo,
        needle: String,
        requireClickable: Boolean,
        depth: Int
    ): AccessibilityNodeInfo? {
        if (depth > 24) return null
        val text = listOfNotNull(
            node.text?.toString(),
            node.contentDescription?.toString(),
            node.hintText?.toString()
        ).joinToString(" ").lowercase()

        if (text.contains(needle) && (!requireClickable || node.isClickable)) {
            return node
        }

        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findNodeByLabel(child, needle, requireClickable, depth + 1)
            if (found != null) return found
        }
        return null
    }

    private fun findEditableNode(
        node: AccessibilityNodeInfo,
        needle: String?,
        depth: Int
    ): AccessibilityNodeInfo? {
        if (depth > 24) return null
        if (node.isEditable && !node.isPassword) {
            if (needle.isNullOrEmpty()) return node
            val meta = listOfNotNull(
                node.hintText?.toString(),
                node.contentDescription?.toString(),
                node.text?.toString()
            ).joinToString(" ").lowercase()
            if (meta.contains(needle)) return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findEditableNode(child, needle, depth + 1)
            if (found != null) return found
        }
        return null
    }

    private fun performScrollableAction(
        node: AccessibilityNodeInfo,
        action: Int,
        depth: Int
    ): Boolean {
        if (depth > 20) return false
        if (node.isScrollable && node.performAction(action)) {
            return true
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            if (performScrollableAction(child, action, depth + 1)) {
                return true
            }
        }
        return false
    }

    companion object {
        @Volatile
        var instance: BhaveshAccessibilityService? = null
            private set
    }
}
