import axios from "axios";
import prisma from "../lib/prisma";

async function getSetting(key: string) {
  const s = await prisma.setting.findUnique({ where: { key } });
  return s?.value ?? "";
}

async function getToken(consumerKey: string, consumerSecret: string, sandbox: boolean) {
  const base = sandbox ? "https://sandbox.safaricom.co.ke" : "https://api.safaricom.co.ke";
  const res = await axios.get(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
    auth: { username: consumerKey, password: consumerSecret },
  });
  return res.data.access_token as string;
}

function timestamp() {
  return new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
}

export async function initiateSTKPush(phone: string, amount: number, reference: string): Promise<{ checkoutRequestId: string; merchantRequestId: string }> {
  const consumerKey = await getSetting("mpesa_consumer_key");
  const consumerSecret = await getSetting("mpesa_consumer_secret");
  const shortcode = await getSetting("mpesa_shortcode");
  const passphrase = await getSetting("mpesa_passphrase");
  const callbackUrl = await getSetting("mpesa_callback_url");
  const sandboxRaw = await getSetting("mpesa_sandbox");
  const sandbox = sandboxRaw !== "false";
  const txType = await getSetting("mpesa_tx_type") || "CustomerBuyGoodsOnline";

  if (!consumerKey || !shortcode) throw new Error("M-Pesa not configured. Please set credentials in Settings.");

  const ts = timestamp();
  const password = Buffer.from(`${shortcode}${passphrase}${ts}`).toString("base64");
  const token = await getToken(consumerKey, consumerSecret, sandbox);
  const base = sandbox ? "https://sandbox.safaricom.co.ke" : "https://api.safaricom.co.ke";

  const normalizedPhone = phone.replace(/^0/, "254").replace(/^\+/, "");

  const res = await axios.post(
    `${base}/mpesa/stkpush/v1/processrequest`,
    {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: ts,
      TransactionType: txType,
      Amount: Math.ceil(amount),
      PartyA: normalizedPhone,
      PartyB: shortcode,
      PhoneNumber: normalizedPhone,
      CallBackURL: callbackUrl || "https://example.com/api/mpesa/callback",
      AccountReference: reference.slice(0, 12),
      TransactionDesc: "Pharmacy Payment",
    },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  return {
    checkoutRequestId: res.data.CheckoutRequestID,
    merchantRequestId: res.data.MerchantRequestID,
  };
}

export async function querySTKStatus(checkoutRequestId: string): Promise<{ resultCode: number; resultDesc: string; mpesaRef?: string }> {
  const consumerKey = await getSetting("mpesa_consumer_key");
  const consumerSecret = await getSetting("mpesa_consumer_secret");
  const shortcode = await getSetting("mpesa_shortcode");
  const passphrase = await getSetting("mpesa_passphrase");
  const sandboxRaw = await getSetting("mpesa_sandbox");
  const sandbox = sandboxRaw !== "false";

  const ts = timestamp();
  const password = Buffer.from(`${shortcode}${passphrase}${ts}`).toString("base64");
  const token = await getToken(consumerKey, consumerSecret, sandbox);
  const base = sandbox ? "https://sandbox.safaricom.co.ke" : "https://api.safaricom.co.ke";

  const res = await axios.post(
    `${base}/mpesa/stkpushquery/v1/query`,
    { BusinessShortCode: shortcode, Password: password, Timestamp: ts, CheckoutRequestID: checkoutRequestId },
    { headers: { Authorization: `Bearer ${token}` } }
  );

  return {
    resultCode: Number(res.data.ResultCode),
    resultDesc: res.data.ResultDesc,
  };
}
