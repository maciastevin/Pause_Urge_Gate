package app.pause.urgegate

import android.app.Activity
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams

/**
 * The one-time "Unlock Pause" purchase through Google Play.
 * Product id in Play Console: pause_unlock (one-time, non-consumable, $4.99).
 */
class PauseBilling(
    private val activity: Activity,
    private val onOwned: () -> Unit,
    private val onMessage: (String) -> Unit,
) : PurchasesUpdatedListener {
    companion object {
        const val PRODUCT_ID = "pause_unlock"
    }

    private val client: BillingClient = BillingClient.newBuilder(activity)
        .setListener(this)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .build()

    private fun withConnection(then: () -> Unit) {
        if (client.isReady) return then()
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) then()
                else onMessage("Google Play isn't available right now. If you installed Pause from a file, get it from Google Play to unlock.")
            }

            override fun onBillingServiceDisconnected() {
                // reconnects on the next call
            }
        })
    }

    /** Checks for an earlier purchase (new phone, reinstall). Quiet unless something is found. */
    fun restore(quiet: Boolean) {
        withConnection {
            val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()
            client.queryPurchasesAsync(params) { result, purchases ->
                val owned = purchases.filter { PRODUCT_ID in it.products && it.purchaseState == Purchase.PurchaseState.PURCHASED }
                owned.forEach { acknowledge(it) }
                if (owned.isNotEmpty()) onOwned()
                else if (!quiet) onMessage(if (result.responseCode == BillingClient.BillingResponseCode.OK) "No earlier purchase found on this Google account." else "Couldn't check purchases. Try again in a moment.")
            }
        }
    }

    fun buy() {
        withConnection {
            val product = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(PRODUCT_ID)
                .setProductType(BillingClient.ProductType.INAPP)
                .build()
            val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()
            client.queryProductDetailsAsync(params) { result, details ->
                val d = details.productDetailsList.firstOrNull()
                if (result.responseCode != BillingClient.BillingResponseCode.OK || d == null) {
                    onMessage("The unlock isn't available in your store yet. Try again later.")
                    return@queryProductDetailsAsync
                }
                val flow = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build()))
                    .build()
                activity.runOnUiThread { client.launchBillingFlow(activity, flow) }
            }
        }
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> purchases.orEmpty().forEach { p ->
                when (p.purchaseState) {
                    Purchase.PurchaseState.PURCHASED -> { acknowledge(p); onOwned() }
                    Purchase.PurchaseState.PENDING -> onMessage("Your payment is pending. Pause unlocks as soon as it goes through.")
                    else -> {}
                }
            }
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> restore(quiet = true)
            BillingClient.BillingResponseCode.USER_CANCELED -> {}
            else -> onMessage("The purchase didn't go through. Nothing was charged.")
        }
    }

    private fun acknowledge(p: Purchase) {
        if (p.isAcknowledged) return
        client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.purchaseToken).build()) { }
    }

    fun end() {
        if (client.isReady) client.endConnection()
    }
}
