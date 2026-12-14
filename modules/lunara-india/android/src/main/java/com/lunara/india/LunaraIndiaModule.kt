package com.lunara.india

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.android.billingclient.api.*
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.min

/** Google Play owns purchases. The server verifies tokens and acknowledges new subscriptions. */
class LunaraIndiaModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var pending: Promise? = null
  private var client: BillingClient? = null
  private val product = "lunara_plus"
  private val ok = BillingClient.BillingResponseCode.OK

  override fun definition() = ModuleDefinition {
    Name("LunaraIndia")
    AsyncFunction("store") { operation: String, promise: Promise ->
      main.post { runStore(operation, promise) }
      Unit
    }
    // Only a resized in-memory JPEG is accepted, never a path or a URL.
    AsyncFunction("luminance") { jpeg: String -> thumbnail(jpeg) }
    OnDestroy {
      main.post {
        pending?.let { finish(it, "unavailable") }
        client?.endConnection()
        client = null
      }
    }
  }

  private fun finish(p: Promise, state: String, value: String = "") {
    if (p !== pending) return
    pending = null
    main.removeCallbacksAndMessages(p)
    client?.endConnection()
    client = null
    p.resolve(mapOf("state" to state, "value" to value))
  }

  private fun runStore(operation: String, p: Promise) {
    val context = appContext.reactContext
    if (context == null || pending != null || operation !in listOf("offer", "restore", "buy")) {
      p.resolve(mapOf("state" to "unavailable"))
      return
    }
    pending = p
    main.postAtTime({ finish(p, "unavailable") }, p,
      android.os.SystemClock.uptimeMillis() + (if (operation == "buy") 180000L else 20000L))
    try {
      val billing = BillingClient.newBuilder(context)
        .setListener { result, list ->
          main.post {
            if (operation == "buy" && pending === p) handlePurchases(p, result, list.orEmpty())
          }
        }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .build()
      client = billing
      billing.startConnection(object : BillingClientStateListener {
        override fun onBillingServiceDisconnected() { main.post { finish(p, "unavailable") } }
        override fun onBillingSetupFinished(result: BillingResult) {
          main.post {
            if (pending !== p) return@post
            if (result.responseCode != ok) return@post finish(p, "unavailable")
            if (operation == "restore") {
              val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
              billing.queryPurchasesAsync(params) { response, purchases ->
                main.post { handlePurchases(p, response, purchases) }
              }
            } else {
              billing.getBillingConfigAsync(GetBillingConfigParams.newBuilder().build()) { response, config ->
                main.post {
                  if (pending === p) {
                    if (response.responseCode != ok || config?.countryCode != "IN") finish(p, "unavailable")
                    else queryPlan(billing, p, operation == "buy")
                  }
                }
              }
            }
          }
        }
      })
    } catch (_: Exception) {
      finish(p, "unavailable")
    }
  }

  private fun handlePurchases(p: Promise, response: BillingResult, purchases: List<Purchase>) {
    if (response.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) return finish(p, "cancelled")
    if (response.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) return finish(p, "owned")
    if (response.responseCode != ok) return finish(p, "unavailable")
    val matching = purchases.filter { product in it.products }
    val paid = matching.firstOrNull { it.purchaseState == Purchase.PurchaseState.PURCHASED }
    when {
      paid != null -> finish(p, "verify", paid.purchaseToken)
      matching.any { it.purchaseState == Purchase.PurchaseState.PENDING } -> finish(p, "pending")
      else -> finish(p, "none")
    }
  }

  private fun queryPlan(billing: BillingClient, p: Promise, launch: Boolean) {
    val sku = QueryProductDetailsParams.Product.newBuilder().setProductId(product)
      .setProductType(BillingClient.ProductType.SUBS).build()
    val query = QueryProductDetailsParams.newBuilder().setProductList(listOf(sku)).build()
    billing.queryProductDetailsAsync(query) { result, response ->
      main.post {
        if (pending !== p) return@post
        val detail = response.productDetailsList.firstOrNull { it.productId == product }
        val offer = detail?.subscriptionOfferDetails?.singleOrNull { it.basePlanId == "india-monthly" && it.offerId == null }
        val phase = offer?.pricingPhases?.pricingPhaseList?.singleOrNull()
        if (result.responseCode != ok || detail == null || offer == null || phase == null ||
          phase.priceCurrencyCode != "INR" || phase.priceAmountMicros != 4_000_000L ||
          phase.billingPeriod != "P1M" || phase.recurrenceMode != ProductDetails.RecurrenceMode.INFINITE_RECURRING) {
          return@post finish(p, "unavailable")
        }
        if (!launch) return@post finish(p, "offer", phase.formattedPrice)
        val activity = appContext.currentActivity ?: return@post finish(p, "unavailable")
        val params = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(detail)
          .setOfferToken(offer.offerToken).build()
        val flow = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(params)).build()
        val launched = billing.launchBillingFlow(activity, flow)
        if (launched.responseCode != ok) handlePurchases(p, launched, emptyList())
      }
    }
  }

  // Match the 3:4 centre crop in the JS preview. No storage, logs or network.
  private fun thumbnail(jpeg: String): List<Int> {
    require(jpeg.length in 1..500000)
    val bytes = Base64.decode(jpeg, Base64.DEFAULT)
    val opt = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opt)
    require(opt.outMimeType == "image/jpeg" && opt.outWidth in 96..512 && opt.outHeight in 96..1024)
    val bitmap = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
    val unit = min(bitmap.width / 3, bitmap.height / 4)
    val crop = Bitmap.createBitmap(bitmap, (bitmap.width - unit * 3) / 2, (bitmap.height - unit * 4) / 2, unit * 3, unit * 4)
    val scaled = Bitmap.createScaledBitmap(crop, 180, 240, true)
    val pixels = IntArray(180 * 240)
    scaled.getPixels(pixels, 0, 180, 0, 0, 180, 240)
    scaled.recycle()
    if (crop !== scaled) crop.recycle()
    if (bitmap !== crop && bitmap !== scaled) bitmap.recycle()
    return pixels.map { c -> (77 * ((c shr 16) and 255) + 150 * ((c shr 8) and 255) + 29 * (c and 255)) shr 8 }
  }
}
