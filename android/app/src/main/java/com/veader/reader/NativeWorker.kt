package com.veader.reader

import com.facebook.react.bridge.Promise
import java.util.concurrent.Executors

/** Serialize handle access and enqueue cleanup after the last accepted operation. */
internal class NativeWorker {
  private val executor = Executors.newSingleThreadExecutor()

  @Synchronized
  fun submit(promise: Promise? = null, work: () -> Unit) {
    if (executor.isShutdown) {
      promise?.reject("MODULE_CLOSED", "阅读模块已关闭")
      return
    }
    executor.execute(work)
  }

  @Synchronized
  fun shutdown(cleanup: () -> Unit = {}) {
    if (executor.isShutdown) return
    executor.execute(cleanup)
    executor.shutdown()
  }
}
