package com.veader.reader

import android.net.Uri
import com.facebook.react.bridge.*
import com.facebook.react.module.annotations.ReactModule
import com.hierynomus.msdtyp.AccessMask
import com.hierynomus.msfscc.FileAttributes
import com.hierynomus.mssmb2.SMB2CreateDisposition
import com.hierynomus.mssmb2.SMB2CreateOptions
import com.hierynomus.mssmb2.SMB2ShareAccess
import com.hierynomus.smbj.SMBClient
import com.hierynomus.smbj.SmbConfig
import java.util.concurrent.TimeUnit
import com.hierynomus.smbj.share.File as SmbFile
import com.hierynomus.smbj.auth.AuthenticationContext
import com.hierynomus.smbj.share.DiskShare
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.apache.commons.net.ftp.FTPClient
import java.io.File
import java.io.FileOutputStream
import java.net.URI
import java.util.EnumSet
import java.security.KeyStore
import android.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties

/** FTP and SMB2/3 are implemented here; JavaScript only receives plain entries. */
@ReactModule(name = "RemoteSource")
class RemoteSourceModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "RemoteSource"

  @ReactMethod
  fun saveCredentials(key: String, username: String, password: String, promise: Promise) = ioWorker.submit(promise) {
    try {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE, secretKey())
      val payload = cipher.iv + cipher.doFinal("$username\u0000$password".toByteArray(Charsets.UTF_8))
      context.getSharedPreferences("remote_credentials", 0).edit().putString(digest(key), Base64.encodeToString(payload, Base64.NO_WRAP)).apply()
      promise.resolve(true)
    } catch (error: Exception) { promise.reject("REMOTE_CREDENTIALS_FAILED", error.message, error) }
  }

  @ReactMethod
  fun deleteCredentials(key: String, promise: Promise) = ioWorker.submit(promise) {
    context.getSharedPreferences("remote_credentials", 0).edit().remove(digest(key)).apply(); promise.resolve(true)
  }

  @ReactMethod
  fun migrateCredentials(oldKey: String, newKey: String, promise: Promise) = ioWorker.submit(promise) {
    if (oldKey != newKey) {
      val prefs = context.getSharedPreferences("remote_credentials", 0)
      val oldDigest = digest(oldKey)
      val saved = prefs.getString(oldDigest, null)
      if (saved != null) {
        prefs.edit().putString(digest(newKey), saved).remove(oldDigest).apply()
      }
    }
    promise.resolve(true)
  }

  @ReactMethod
  fun scan(type: String, endpoint: String, username: String?, password: String?, promise: Promise) = ioWorker.submit(promise) {
    try {
      val credentials = resolveCredentials(endpoint, username.orEmpty(), password.orEmpty())
      val entries = when {
        type.equals("ftp", true) -> scanFtp(endpoint, credentials.first, credentials.second)
        type.equals("webdav", true) -> scanWebDav(endpoint, credentials.first, credentials.second)
        else -> scanSmb(endpoint, credentials.first, credentials.second)
      }
      val result = Arguments.createArray()
      entries.forEach { entry ->
        val map = Arguments.createMap(); map.putString("name", entry.name); map.putString("path", entry.path); map.putDouble("size", entry.size.toDouble()); map.putBoolean("directory", entry.directory); entry.modifiedAt?.let { map.putDouble("modifiedAt", it.toDouble()) }; result.pushMap(map)
      }
      promise.resolve(result)
    } catch (error: Exception) { promise.reject("REMOTE_SCAN_FAILED", error.message, error) }
  }

  @ReactMethod
  fun download(type: String, endpoint: String, remotePath: String, username: String?, password: String?, targetUri: String, promise: Promise) = ioWorker.submit(promise) {
    try {
      val credentials = resolveCredentials(endpoint, username.orEmpty(), password.orEmpty())
      val target = File(Uri.parse(targetUri).path ?: throw IllegalArgumentException("无效的缓存路径"))
      target.parentFile?.mkdirs()
      when {
        type.equals("ftp", true) -> downloadFtp(endpoint, remotePath, credentials.first, credentials.second, target)
        type.equals("webdav", true) -> downloadWebDav(endpoint, remotePath, credentials.first, credentials.second, target)
        else -> downloadSmb(endpoint, remotePath, credentials.first, credentials.second, target)
      }
      promise.resolve(target.toURI().toString())
    } catch (error: Exception) { promise.reject("REMOTE_DOWNLOAD_FAILED", error.message, error) }
  }

  private val offlineWorker = NativeWorker()
  private val transfers = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.atomic.AtomicBoolean>()

  @ReactMethod
  fun cancelOffline(job: String) { transfers[job]?.set(true) }

  @ReactMethod
  fun saveOffline(job: String, type: String, endpoint: String, path: String, filename: String, size: Double, promise: Promise) {
    val stopped = java.util.concurrent.atomic.AtomicBoolean()
    transfers[job] = stopped
    offlineWorker.submit(promise) {
      try {
        require(filename.matches(Regex("[0-9_-]+[.](pdf|epub|mobi)")))
        val directory = File(context.filesDir, "offline-books").apply { mkdirs() }
        val final = File(directory, filename)
        val part = File(directory, "$filename.part")
        val expected = size.toLong()
        val (user, pass) = resolveCredentials(endpoint, "", "")
        fun checkActive() {
          if (stopped.get()) throw java.io.InterruptedIOException("已暂停下载")
        }
        checkActive()
        if (part.exists() && (expected <= 0 || part.length() >= expected)) check(part.delete())
        val buffer = ByteArray(128 * 1024)
        when (type) {
          "smb" -> withSmbShare(endpoint, user, pass) { share, _ ->
            openFile(share, path).use { file ->
              var position = part.length()
              FileOutputStream(part, true).use { out ->
                while (true) {
                  checkActive()
                  val n = file.read(buffer, position, 0, buffer.size)
                  if (n <= 0) break
                  out.write(buffer, 0, n)
                  position += n
                }
              }
            }
          }
          "ftp" -> withFtp(endpoint, user, pass) { client, _ ->
            val offset = part.length()
            client.restartOffset = offset
            var append = offset > 0
            var input = client.retrieveFileStream(path)
            if (input == null && offset > 0) {
              // Some servers reject REST. Only truncate once a fresh stream is available.
              append = false
              client.restartOffset = 0L
              input = client.retrieveFileStream(path)
            }
            (input ?: error("FTP 文件读取失败")).use { stream ->
              FileOutputStream(part, append).use { out ->
                while (true) {
                  checkActive()
                  val n = stream.read(buffer)
                  if (n < 0) break
                  out.write(buffer, 0, n)
                }
              }
            }
            check(client.completePendingCommand()) { "FTP 传输未完成" }
          }
          "webdav" -> {
            val url = resolveWebDavUrl(endpoint, path)
            val offset = part.length()
            val reqBuilder = Request.Builder().url(url).get()
            basicAuthHeader(user, pass)?.let { reqBuilder.header("Authorization", it) }
            if (offset > 0L) reqBuilder.header("Range", "bytes=$offset-")
            httpClient.newCall(reqBuilder.build()).execute().use { response ->
              if (response.code == 401 || response.code == 403) throw IllegalArgumentException("WebDAV 登录失败")
              if (response.code == 404) throw IllegalArgumentException("WebDAV 找不到远程文件")
              if (!response.isSuccessful) throw IllegalStateException("WebDAV 下载失败：HTTP ${response.code}")
              val append = offset > 0L && response.code == 206
              val body = response.body ?: throw IllegalStateException("WebDAV 响应为空")
              body.byteStream().use { stream ->
                FileOutputStream(part, append).use { out ->
                  while (true) {
                    checkActive()
                    val n = stream.read(buffer)
                    if (n < 0) break
                    out.write(buffer, 0, n)
                  }
                }
              }
            }
          }
          else -> error("不支持的来源")
        }
        checkActive()
        check(part.length() > 0 && (expected <= 0 || part.length() == expected)) { "下载不完整，请重试" }
        check(part.renameTo(final)) { "无法保存离线副本" }
        promise.resolve(final.length().toDouble())
      } catch (error: Exception) {
        val reason = when {
          stopped.get() -> "已暂停下载"
          error is com.hierynomus.mssmb2.SMBApiException -> "SMB 读取失败：" + error.status.name
          error is java.net.SocketTimeoutException -> "服务器响应超时，请重试"
          error is java.net.SocketException || error is java.net.UnknownHostException -> "无法连接漫画源，请检查服务器和网络"
          error is java.io.IOException && error.message?.contains("ENOSPC") == true -> "本机存储空间不足"
          error.message?.startsWith("无法读取已保存") == true -> "请在漫画源中重新保存登录信息"
          error.message == "FTP 登录失败" -> "FTP 登录失败，请检查登录信息"
          error.message == "WebDAV 登录失败" -> "WebDAV 登录失败，请检查用户名和密码"
          error.message?.startsWith("WebDAV ") == true -> error.message!!
          else -> "下载未完成，请重试（" + error.javaClass.simpleName + "）"
        }
        android.util.Log.w("VeaderOffline", generateSequence<Throwable>(error) { it.cause }.take(5).joinToString("/") { it.javaClass.name })
        promise.reject("OFFLINE_DOWNLOAD", reason)
      } finally { transfers.remove(job) }
    }
  }

  private data class Entry(val name: String, val path: String, val size: Long, val directory: Boolean, val modifiedAt: Long? = null)

  private fun resolveCredentials(endpoint: String, username: String, password: String): Pair<String, String> {
    if (username.isNotBlank() || password.isNotBlank()) return username to password
    val stored = context.getSharedPreferences("remote_credentials", 0).getString(digest(endpoint), null) ?: return "" to ""
    return try {
      val payload = Base64.decode(stored, Base64.DEFAULT); val iv = payload.copyOfRange(0, 12); val encrypted = payload.copyOfRange(12, payload.size)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
      val values = String(cipher.doFinal(encrypted), Charsets.UTF_8).split('\u0000', limit = 2)
      require(values.size == 2)
      values[0] to values[1]
    } catch (error: Exception) {
      throw IllegalStateException("无法读取已保存的远程凭据，请重新保存账号和密码。", error)
    }
  }

  @Synchronized
  private fun secretKey(): SecretKey {
    val alias = "veader_remote_credentials"
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    if (!store.containsAlias(alias)) {
      val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
      generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
      generator.generateKey()
    }
    return (store.getEntry(alias, null) as KeyStore.SecretKeyEntry).secretKey
  }

  private fun digest(value: String): String = java.security.MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }

  private fun <T> withFtp(endpoint: String, username: String, password: String, action: (FTPClient, URI) -> T): T {
    val uri = URI(endpoint)
    val client = FTPClient()
    val timeoutMs = 20_000
    client.connectTimeout = timeoutMs
    client.defaultTimeout = timeoutMs
    @Suppress("DEPRECATION") // The Duration overload requires Android API 26.
    client.setDataTimeout(timeoutMs)
    try {
      client.connect(uri.host, if (uri.port > 0) uri.port else 21)
      if (!client.login(username.ifBlank { "anonymous" }, password.ifBlank { "anonymous@" })) throw IllegalArgumentException("FTP 登录失败")
      client.enterLocalPassiveMode()
      client.setFileType(org.apache.commons.net.ftp.FTP.BINARY_FILE_TYPE)
      val result = action(client, uri)
      if (client.isConnected) runCatching { client.logout() }
      return result
    } finally {
      runCatching { client.disconnect() }
    }
  }

  private fun scanFtp(endpoint: String, username: String, password: String): List<Entry> =
    withFtp(endpoint, username, password) { client, uri ->
      val result = mutableListOf<Entry>()
      scanFtpDirectory(client, normalize(uri.path), result, 0)
      result
    }

  private fun scanFtpDirectory(client: FTPClient, path: String, result: MutableList<Entry>, depth: Int) {
    if (depth > 12) return
    client.listFiles(path).forEach { file ->
      if (file.name == "." || file.name == "..") return@forEach
      val child = join(path, file.name)
      if (file.isDirectory) scanFtpDirectory(client, child, result, depth + 1)
      else if (isBook(file.name)) result.add(Entry(file.name, child, file.size, false, file.timestamp?.timeInMillis))
    }
  }

  private val httpClient: OkHttpClient by lazy {
    OkHttpClient.Builder()
      .connectTimeout(15, TimeUnit.SECONDS)
      .readTimeout(30, TimeUnit.SECONDS)
      .followRedirects(true)
      .followSslRedirects(true)
      .build()
  }

  private fun basicAuthHeader(username: String, password: String): String? {
    if (username.isBlank() && password.isEmpty()) return null
    val raw = "$username:$password".toByteArray(Charsets.UTF_8)
    return "Basic " + Base64.encodeToString(raw, Base64.NO_WRAP)
  }

  private fun scanWebDav(endpoint: String, username: String, password: String): List<Entry> {
    val base = normalizeWebDavEndpoint(endpoint)
    val result = mutableListOf<Entry>()
    val visited = mutableSetOf<String>()
    scanWebDavDirectory(base, "/", username, password, result, visited, 0)
    return result
  }

  private fun scanWebDavDirectory(
    endpoint: String,
    dirPath: String,
    username: String,
    password: String,
    result: MutableList<Entry>,
    visited: MutableSet<String>,
    depth: Int,
  ) {
    if (depth > 12 || !visited.add(dirPath)) return
    val url = resolveWebDavUrl(endpoint, dirPath, trailingSlash = true)
    val bodyXml = """<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>"""
    val reqBuilder = Request.Builder()
      .url(url)
      .method("PROPFIND", bodyXml.toRequestBody("application/xml; charset=utf-8".toMediaType()))
      .header("Depth", "1")
    basicAuthHeader(username, password)?.let { reqBuilder.header("Authorization", it) }

    val bytes = httpClient.newCall(reqBuilder.build()).execute().use { response ->
      when (response.code) {
        401, 403 -> throw IllegalArgumentException("WebDAV 登录失败")
        404 -> throw IllegalArgumentException("WebDAV 找不到目录")
        405 -> throw IllegalArgumentException("WebDAV 服务器不支持 PROPFIND")
      }
      if (!response.isSuccessful && response.code != 207) {
        throw IllegalStateException("WebDAV 扫描失败：HTTP ${response.code}")
      }
      response.body?.bytes() ?: throw IllegalStateException("WebDAV 目录响应为空")
    }
    val items = parseWebDavPropfind(bytes, endpoint, dirPath)
    for (item in items) {
      if (item.directory) {
        scanWebDavDirectory(endpoint, item.path, username, password, result, visited, depth + 1)
      } else if (isBook(item.name)) {
        result.add(Entry(item.name, item.path, item.size, false, item.modifiedAt))
      }
    }
  }

  private fun downloadWebDav(endpoint: String, remotePath: String, username: String, password: String, target: File) {
    val url = resolveWebDavUrl(endpoint, remotePath)
    val reqBuilder = Request.Builder().url(url).get()
    basicAuthHeader(username, password)?.let { reqBuilder.header("Authorization", it) }
    httpClient.newCall(reqBuilder.build()).execute().use { response ->
      when (response.code) {
        401, 403 -> throw IllegalArgumentException("WebDAV 登录失败")
        404 -> throw IllegalArgumentException("WebDAV 找不到远程文件")
      }
      if (!response.isSuccessful) throw IllegalStateException("WebDAV 下载失败：HTTP ${response.code}")
      val body = response.body ?: throw IllegalStateException("WebDAV 响应为空")
      val buffer = ByteArray(128 * 1024)
      body.byteStream().use { input ->
        FileOutputStream(target).use { output ->
          while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            output.write(buffer, 0, n)
          }
        }
      }
    }
  }

  private fun downloadFtp(endpoint: String, remotePath: String, username: String, password: String, target: File) {
    withFtp(endpoint, username, password) { client, _ ->
      target.outputStream().use { output ->
        if (!client.retrieveFile(remotePath, output)) throw IllegalArgumentException("FTP 文件下载失败")
      }
    }
  }

  private class SmbConnection(val client: SMBClient, val share: DiskShare) : AutoCloseable {
    override fun close() {
      try { share.close() } finally { client.close() }
    }
  }

  private fun connectSmb(endpoint: String, username: String, password: String): SmbConnection {
    val target = parseSmb(endpoint)
    val credentials = if (username.isBlank() && password.isEmpty()) AuthenticationContext.guest()
      else AuthenticationContext(username, password.toCharArray(), "")
    val client = SMBClient(SmbConfig.builder().withReadBufferSize(1024 * 1024).withTimeout(20, TimeUnit.SECONDS).build())
    try {
      val session = client.connect(target.host).authenticate(credentials)
      return SmbConnection(client, session.connectShare(target.share) as DiskShare)
    } catch (error: Exception) {
      client.close()
      throw error
    }
  }

  private fun <T> withSmbShare(
    endpoint: String, username: String, password: String, work: (DiskShare, String) -> T
  ): T = connectSmb(endpoint, username, password).use { work(it.share, parseSmb(endpoint).path) }

  private fun openFile(share: DiskShare, remotePath: String): SmbFile = share.openFile(
    remotePath.trimStart('/').replace('/', '\\'), EnumSet.of(AccessMask.GENERIC_READ),
    EnumSet.of(FileAttributes.FILE_ATTRIBUTE_NORMAL), SMB2ShareAccess.ALL,
    SMB2CreateDisposition.FILE_OPEN, EnumSet.of(SMB2CreateOptions.FILE_NON_DIRECTORY_FILE)
  )

  private fun scanSmb(endpoint: String, username: String, password: String): List<Entry> =
    withSmbShare(endpoint, username, password) { share, path ->
      val result = mutableListOf<Entry>()
      scanSmbDirectory(share, path, result, 0)
      result
    }

  private fun scanSmbDirectory(share: DiskShare, path: String, result: MutableList<Entry>, depth: Int) {
    if (depth > 12) return
    share.list(path.trimStart('/').replace('/', '\\')).forEach { item ->
      val name = item.fileName
      if (name == "." || name == "..") return@forEach
      val child = join(path, name)
      val directory = (item.fileAttributes and FileAttributes.FILE_ATTRIBUTE_DIRECTORY.value) != 0L
      if (directory) scanSmbDirectory(share, child, result, depth + 1)
      else if (isBook(name)) result.add(Entry(name, child, item.endOfFile, false, item.lastWriteTime.toEpoch(TimeUnit.MILLISECONDS)))
    }
  }

  private fun downloadSmb(endpoint: String, remotePath: String, username: String, password: String, target: File) {
    withSmbShare(endpoint, username, password) { share, _ ->
      openFile(share, remotePath).use { file ->
        target.outputStream().use { output -> file.read(output) }
      }
    }
  }

  private val ioWorker = NativeWorker()
  private val readerWorker = NativeWorker()
  private val indexPool = java.util.concurrent.Executors.newFixedThreadPool(4) { runnable ->
    Thread(runnable, "Veader-SMB-Index").apply { isDaemon = true }
  }
  private val indexKeyLocks = java.util.concurrent.ConcurrentHashMap<String, Any>()
  private val readers = mutableMapOf<String, SmbEpub>()

  private class PooledSmbConnection(
    val connection: SmbConnection,
    @Volatile var lastUsedMs: Long = System.currentTimeMillis(),
    @Volatile var activeHandles: Int = 0,
  )

  private val sharePoolLock = Any()
  private val sharePool = mutableMapOf<String, PooledSmbConnection>()
  private val poolCleaner = java.util.concurrent.Executors.newSingleThreadScheduledExecutor { runnable ->
    Thread(runnable, "Veader-SMB-PoolCleaner").apply { isDaemon = true }
  }.also { scheduler ->
    scheduler.scheduleAtFixedRate({ evictIdleShares(45_000L) }, 30, 30, TimeUnit.SECONDS)
  }

  private fun acquirePooledShare(endpoint: String, user: String, password: String): PooledSmbConnection {
    synchronized(sharePoolLock) {
      val existing = sharePool[endpoint]
      if (existing != null && existing.connection.share.isConnected) {
        existing.activeHandles += 1
        existing.lastUsedMs = System.currentTimeMillis()
        return existing
      }
      if (existing != null) {
        sharePool.remove(endpoint)
        if (existing.activeHandles <= 0) runCatching { existing.connection.close() }
      }
      val fresh = PooledSmbConnection(connectSmb(endpoint, user, password), System.currentTimeMillis(), 1)
      sharePool[endpoint] = fresh
      return fresh
    }
  }

  private fun releasePooledShare(endpoint: String, pooled: PooledSmbConnection, failed: Boolean) {
    val shouldClose: Boolean
    synchronized(sharePoolLock) {
      pooled.activeHandles = (pooled.activeHandles - 1).coerceAtLeast(0)
      pooled.lastUsedMs = System.currentTimeMillis()
      if (failed && sharePool[endpoint] === pooled) sharePool.remove(endpoint)
      shouldClose = (failed || sharePool[endpoint] !== pooled) && pooled.activeHandles <= 0
    }
    if (shouldClose) runCatching { pooled.connection.close() }
  }

  private fun evictIdleShares(idleMs: Long) {
    val now = System.currentTimeMillis()
    val toClose = mutableListOf<SmbConnection>()
    synchronized(sharePoolLock) {
      val iterator = sharePool.entries.iterator()
      while (iterator.hasNext()) {
        val entry = iterator.next().value
        if (entry.activeHandles <= 0 && (!entry.connection.share.isConnected || now - entry.lastUsedMs >= idleMs)) {
          toClose.add(entry.connection)
          iterator.remove()
        }
      }
    }
    toClose.forEach { runCatching { it.close() } }
  }

  private fun archive(uri: String, indexing: Boolean): SmbEpub {
    return SmbEpub(context.filesDir, digest(uri)) { openChannel(uri, indexing) }
  }

  internal fun openChannel(uri: String, @Suppress("UNUSED_PARAMETER") indexing: Boolean): SmbZipChannel {
    val parsed = Uri.parse(uri)
    val endpoint = requireNotNull(parsed.getQueryParameter("endpoint"))
    val path = requireNotNull(parsed.getQueryParameter("path"))
    val version = requireNotNull(parsed.getQueryParameter("version"))
    val (user, password) = resolveCredentials(endpoint, "", "")
    var pooled = acquirePooledShare(endpoint, user, password)
    val file = try {
      openFile(pooled.connection.share, path)
    } catch (_: Exception) {
      // Retry once on a fresh connection if the pooled SMB session expired remotely
      releasePooledShare(endpoint, pooled, failed = true)
      pooled = acquirePooledShare(endpoint, user, password)
      try {
        openFile(pooled.connection.share, path)
      } catch (retryError: Exception) {
        releasePooledShare(endpoint, pooled, failed = true)
        throw retryError
      }
    }
    try {
      val currentPool = pooled
      val channel = SmbZipChannel(file) {
        try { runCatching { file.close() } } finally { releasePooledShare(endpoint, currentPool, failed = false) }
      }
      check(version == channel.version || version == "${channel.size()}:0") { "远程文件已更新，请刷新漫画源" }
      return channel
    } catch (error: Exception) {
      runCatching { file.close() }
      releasePooledShare(endpoint, pooled, failed = false)
      throw error
    }
  }

  private fun submitIndexTask(uri: String, promise: Promise, block: () -> WritableMap) {
    val key = digest(uri)
    val lock = indexKeyLocks.getOrPut(key) { Any() }
    try {
      indexPool.execute {
        try {
          val result = synchronized(lock) { block() }
          promise.resolve(result)
        } catch (error: Exception) {
          promise.reject("SMB_INDEX_FAILED", error.message, error)
        }
      }
    } catch (error: Exception) {
      promise.reject("SMB_INDEX_FAILED", error.message, error)
    }
  }

  @ReactMethod
  fun indexSmbDocument(uri: String, format: String, cover: Boolean, promise: Promise) {
    submitIndexTask(uri, promise) {
      val reader = requireNotNull(context.getNativeModule(DocumentReaderModule::class.java))
      reader.indexRemote(uri, format, cover)
    }
  }

  @ReactMethod
  fun indexSmbEpub(uri: String, cover: Boolean, promise: Promise) {
    submitIndexTask(uri, promise) {
      archive(uri, true).use { it.metadata(cover, false) }
    }
  }

  @ReactMethod
  fun finishSmbIndex() {
    ioWorker.submit { evictIdleShares(0L) }
  }

  private fun closeAllShares() {
    val toClose = mutableListOf<SmbConnection>()
    synchronized(sharePoolLock) {
      sharePool.values.forEach { toClose.add(it.connection) }
      sharePool.clear()
    }
    toClose.forEach { runCatching { it.close() } }
  }

  @ReactMethod
  fun readSmbEpub(uri: String, promise: Promise) {
    readerWorker.submit(promise) {
      try {
        val book = readers.getOrPut(uri) { archive(uri, false) }
        promise.resolve(book.metadata(false, true))
      } catch (error: Exception) {
        runCatching { readers.remove(uri)?.close() }
        promise.reject("SMB_EPUB_FAILED", error.message, error)
      }
    }
  }

  @ReactMethod
  fun extractSmbPages(uri: String, entries: ReadableArray, directory: String, names: ReadableArray, promise: Promise) {
    readerWorker.submit(promise) {
      try {
        val book = readers.getOrPut(uri) { archive(uri, false) }
        val target = File(requireNotNull(Uri.parse(directory).path))
        require(entries.size() == names.size())
        for (i in 0 until entries.size()) {
          book.extract(requireNotNull(entries.getString(i)), target, requireNotNull(names.getString(i)))
        }
        promise.resolve(null)
      } catch (error: Exception) {
        runCatching { readers.remove(uri)?.close() }
        promise.reject("SMB_PAGE_FAILED", error.message, error)
      }
    }
  }

  @ReactMethod
  fun closeSmbEpub(uri: String) {
    readerWorker.submit {
      runCatching { readers.remove(uri)?.close() }
      if (uri.startsWith("smb-document://")) context.getNativeModule(DocumentReaderModule::class.java)?.closeRemote(uri)
    }
  }

  override fun invalidate() {
    transfers.values.forEach { it.set(true) }
    offlineWorker.shutdown()
    ioWorker.shutdown()
    poolCleaner.shutdownNow()
    indexPool.shutdownNow()
    readerWorker.shutdown {
      readers.values.forEach { runCatching { it.close() } }
      readers.clear()
      closeAllShares()
    }
    super.invalidate()
  }

  private data class SmbTarget(val host: String, val share: String, val path: String)
  private fun parseSmb(endpoint: String): SmbTarget {
    val uri = Uri.parse(endpoint); val segments = uri.pathSegments.filter(String::isNotBlank)
    if (uri.host.isNullOrBlank() || segments.isEmpty()) throw IllegalArgumentException("SMB 地址应为 smb://服务器/共享名/目录")
    return SmbTarget(uri.host!!, segments.first(), segments.drop(1).joinToString("/"))
  }

  private fun normalize(path: String) = path.replace('\\', '/').trim('/').let { if (it.isEmpty()) "/" else "/$it" }
  private fun join(base: String, name: String) = if (base == "/" || base.isEmpty()) "/$name" else "$base/${name.trimStart('/')}"
  private fun isBook(name: String) = name.lowercase().endsWith(".epub") || name.lowercase().endsWith(".mobi") || name.lowercase().endsWith(".pdf")
}
