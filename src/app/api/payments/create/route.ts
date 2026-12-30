import { NextRequest, NextResponse } from "next/server";
import { SabPaisa } from "sabpaisa-sdk";

const sabpaisa = new SabPaisa({
  merchantId: process.env.SABPAISA_MERCHANT_ID!,
  apiKey: process.env.SABPAISA_API_KEY!,
  secretKey: process.env.SABPAISA_SECRET_KEY!,
  isProduction: process.env.SABPAISA_ENVIRONMENT === "production",
});

export async function POST(req: NextRequest) {
  try {
    const {
      amount,
      customerName,
      customerEmail,
      customerPhone,
      description,
      clientReferenceId,
    } = await req.json();

    if (!amount || !customerName || !customerEmail || !customerPhone) {
      return NextResponse.json(
        { success: false, message: "Missing required fields" },
        { status: 400 },
      );
    }

    const orderId = clientReferenceId || `ORD${Date.now()}`;

    // app/api/payments/create/route.ts
    const response = await sabpaisa.createPayment({
      orderId,
      amount: parseFloat(amount), // ✅ just rupees — no * 100, decimals supported
      customerName,
      customerEmail,
      customerPhone,
      returnUrl: `${process.env.NEXT_PUBLIC_APP_URL}/payment-response`,
      description: description || "Order payment",
    });

    if (!response.success) {
      // The SDK reports failures in `error`; API bodies may use `message`.
      const reason =
        response.error || response.message || "No checkout URL returned";
      // The SDK always parses responses as JSON, so an HTML page (e.g. a
      // Cloudflare block) surfaces as a JSON syntax error.
      const isNonJsonResponse = /not valid JSON|Unexpected token/i.test(
        String(reason),
      );

      console.error("SabPaisa create payment rejected:", {
        orderId,
        environment: sabpaisa.getEnvironment(),
        reason,
        hint: isNonJsonResponse
          ? "Gateway returned HTML instead of JSON - likely blocked by SabPaisa's Cloudflare firewall"
          : undefined,
      });

      return NextResponse.json(
        {
          success: false,
          message: isNonJsonResponse
            ? "The payment gateway is temporarily unavailable. You have not been charged. Please try again later."
            : String(reason),
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: sabpaisa.getCheckoutUrl(response),
      merchantTxnId: response.merchantTxnId || orderId, // SDK's internal TXN ID (TXN{orderId}T{timestamp})
      orderId,
    });
  } catch (error: any) {
    console.error("SabPaisa create payment error:", error);
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 },
    );
  }
}
