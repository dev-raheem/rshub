import { BRAND, formatINR, type OrderDetail, type PlaceOrderResponse } from '@rshub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { AuthGate } from '@/components/auth-gate';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { api, ApiError, errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { haptic } from '@/lib/haptics';
import { pendingPayments } from '@/lib/pending-payments';
import { colors, spacing } from '@/lib/theme';

type RazorpayPayment = NonNullable<PlaceOrderResponse['payment']>;
type Phase = 'loading' | 'checkout' | 'verifying' | 'failed' | 'error' | 'refund';

interface VerifyResponse {
  status: 'CONFIRMED' | 'REFUND_INITIATED';
  message: string;
  order: OrderDetail;
}

type BridgeMessage =
  | { type: 'success'; razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
  | { type: 'failed'; description?: string; code?: string }
  | { type: 'dismiss' }
  | { type: 'load_error' };

function checkoutHtml(p: RazorpayPayment): string {
  const options = {
    key: p.keyId,
    amount: p.amountPaise,
    currency: p.currency,
    name: p.name || BRAND.name,
    description: p.description,
    order_id: p.razorpayOrderId,
    prefill: { name: p.prefill.name, email: p.prefill.email ?? undefined, contact: p.prefill.contact ?? undefined },
    theme: { color: BRAND.colors.royalBlue },
  };
  const json = JSON.stringify(options).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#F7F8FB;font-family:-apple-system,Roboto,sans-serif;color:#667085}
.c{display:flex;height:100%;align-items:center;justify-content:center;font-size:14px}</style></head>
<body><div class="c">Opening secure payment…</div>
<script>
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
var s=document.createElement('script');
s.src='https://checkout.razorpay.com/v1/checkout.js';
s.onerror=function(){send({type:'load_error'});};
s.onload=function(){
  var o=${json};
  o.handler=function(r){send({type:'success',razorpay_payment_id:r.razorpay_payment_id,razorpay_order_id:r.razorpay_order_id,razorpay_signature:r.razorpay_signature});};
  o.modal={ondismiss:function(){send({type:'dismiss'});},confirm_close:true};
  var rzp=new Razorpay(o);
  rzp.on('payment.failed',function(r){send({type:'failed',description:r&&r.error&&r.error.description,code:r&&r.error&&r.error.code});});
  rzp.open();
};
document.head.appendChild(s);
</script></body></html>`;
}

export default function PaymentScreen() {
  return (
    <AuthGate>
      <Payment />
    </AuthGate>
  );
}

function Payment() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const qc = useQueryClient();
  const [payment, setPayment] = useState<RazorpayPayment | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const verifying = useRef(false);
  /** the last Razorpay handler result, kept so an inconclusive verify (network/5xx) can be re-checked instead of paying again */
  const [pendingVerify, setPendingVerify] = useState<{ razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string } | null>(null);
  /** false when the server says the order can no longer be paid (already paid, cancelled or expired) */
  const [payable, setPayable] = useState(true);

  const fetchPayment = useCallback(
    async (fresh: boolean): Promise<RazorpayPayment> => {
      const cached = fresh ? undefined : pendingPayments.take(orderId);
      const p = cached ?? (await api.post<PlaceOrderResponse>(`/orders/${encodeURIComponent(orderId)}/pay`)).payment;
      if (!p) throw new Error('This order does not need an online payment.');
      return p;
    },
    [orderId],
  );
  const apply = useCallback((p: RazorpayPayment) => {
    setPayment(p);
    setAttempt((a) => a + 1);
    setPhase('checkout');
  }, []);
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && (e.code === 'ORDER_NOT_PAYABLE' || e.code === 'ORDER_EXPIRED')) setPayable(false);
    setMessage(errorMessage(e));
    setPhase('error');
  }, []);

  useEffect(() => {
    fetchPayment(false).then(apply, fail);
  }, [fetchPayment, apply, fail]);

  const retry = () => {
    setPendingVerify(null);
    setPhase('loading');
    setMessage(null);
    fetchPayment(true).then(apply, fail);
  };

  // Android back: never silently abandon a payment in progress.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'verifying') return true;
      if (phase === 'checkout') {
        Alert.alert('Cancel payment?', 'Your order is saved. You can complete the payment from My Orders before it expires.', [
          { text: 'Continue paying', style: 'cancel' },
          { text: 'Leave', style: 'destructive', onPress: () => router.replace(`/account/orders/${orderId}`) },
        ]);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [phase, orderId]);

  const verify = async (body: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) => {
    if (verifying.current) return;
    verifying.current = true;
    setPendingVerify(null);
    setPhase('verifying');
    try {
      // Payment is only successful once OUR server has verified the signature and captured amount.
      const res = await api.post<VerifyResponse>('/payments/razorpay/verify', body, { timeoutMs: 45_000 });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['order', orderId] });
      if (res.status === 'CONFIRMED') {
        haptic.success();
        router.replace(`/orders/${orderId}/success`);
      } else {
        setMessage(res.message);
        setPhase('refund');
      }
    } catch (err) {
      haptic.error();
      // Network error / 5xx: the outcome is unknown. Offer to re-check this same payment rather than pay again.
      const inconclusive = err instanceof ApiError && (err.isNetwork || err.status >= 500);
      if (inconclusive) setPendingVerify(body);
      setMessage(
        inconclusive
          ? "We couldn't confirm your payment yet. Don't pay again — tap “Check payment status”. If money was debited, the order is confirmed automatically or the amount is refunded."
          : `${errorMessage(err)} If money was debited, it will be confirmed automatically or refunded. Check the order status in My Orders.`,
      );
      setPhase('failed');
    } finally {
      verifying.current = false;
    }
  };

  const onMessage = async (e: WebViewMessageEvent) => {
    let msg: BridgeMessage;
    try {
      msg = JSON.parse(e.nativeEvent.data) as BridgeMessage;
    } catch {
      return;
    }
    // a verification is already in flight: late dismiss/failed events must not override its result
    if (verifying.current) return;
    if (msg.type === 'success') {
      await verify({
        razorpayOrderId: msg.razorpay_order_id,
        razorpayPaymentId: msg.razorpay_payment_id,
        razorpaySignature: msg.razorpay_signature,
      });
    } else if (msg.type === 'failed') {
      haptic.error();
      setMessage(msg.description ?? 'The payment did not go through.');
      setPhase('failed');
    } else if (msg.type === 'dismiss') {
      setMessage('You closed the payment window before paying.');
      setPhase('failed');
    } else if (msg.type === 'load_error') {
      setMessage("Couldn't load the secure payment page. Check your internet connection.");
      setPhase('failed');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Secure payment', headerBackVisible: phase !== 'verifying' && phase !== 'checkout' }} />
      {phase === 'checkout' && payment ? (
        <WebView
          key={attempt}
          originWhitelist={['*']}
          source={{ html: checkoutHtml(payment), baseUrl: WEB_URL }}
          onMessage={onMessage}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(req) => {
            // UPI intents and other app links (upi://, intent://, tez://, phonepe://) open outside the WebView
            if (/^(https?|about|data|blob):/i.test(req.url)) return true;
            Linking.openURL(req.url).catch(() => undefined);
            return false;
          }}
          startInLoadingState
          renderLoading={() => <Centered label="Opening secure payment…" />}
          style={{ flex: 1 }}
        />
      ) : phase === 'loading' ? (
        <Centered label="Preparing your payment…" />
      ) : phase === 'verifying' ? (
        <Centered label="Confirming your payment with the bank. Please don't close the app…" />
      ) : (
        <Screen edges={['bottom']}>
          <View style={styles.result}>
            <View style={[styles.circle, { backgroundColor: phase === 'refund' ? colors.warningLight : colors.dangerLight }]}>
              <Icon name={phase === 'refund' ? 'info' : 'alert'} size={36} color={phase === 'refund' ? '#B7791F' : colors.danger} />
            </View>
            <Text variant="h1" center>
              {phase === 'refund' ? 'Payment will be refunded' : phase === 'error' ? 'Payment unavailable' : 'Payment not completed'}
            </Text>
            <Text variant="body" color={colors.textMuted} center style={{ marginTop: spacing.sm }}>
              {message}
            </Text>
            {payment && phase === 'failed' && !pendingVerify ? (
              <Text variant="bodyStrong" center style={{ marginTop: spacing.md }}>
                Amount due: {formatINR(payment.amountPaise)}
              </Text>
            ) : null}
          </View>
          <View style={{ gap: spacing.md }}>
            {pendingVerify ? (
              <Button title="Check payment status" variant="accent" size="lg" icon="refresh" onPress={() => void verify(pendingVerify)} />
            ) : (phase === 'failed' || phase === 'error') && payable ? (
              <Button title="Retry payment" variant="accent" size="lg" icon="refresh" onPress={retry} />
            ) : null}
            <Button title="View order" variant="outline" size="lg" onPress={() => router.replace(`/account/orders/${orderId}`)} />
            <Button title="Continue shopping" variant="ghost" onPress={() => router.replace('/')} />
          </View>
        </Screen>
      )}
    </View>
  );
}

function Centered({ label }: { label: string }) {
  return (
    <View style={styles.centered} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.primary} />
      <Text variant="body" color={colors.textMuted} center style={{ marginTop: spacing.lg, maxWidth: 280 }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  result: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  circle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
});
